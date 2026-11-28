const fs = require('fs');
const path = require('path');
const { lidToMention, buildComparableIds } = require('./jidHelper');

const DATA_PATH = path.join(__dirname, '..', 'data', 'operativo.json');

function emptyData() {
    return { groups: {} };
}

function numericId(jid) {
    return String(jid || '').split('@')[0].split(':')[0];
}

// Guarda siempre el número de teléfono cuando se puede resolver el LID.
function canonicalJid(jid) {
    if (!jid) return null;
    try {
        const mention = lidToMention([jid]);
        return mention.jid || String(jid);
    } catch {
        return String(jid);
    }
}

function loadData() {
    try {
        if (!fs.existsSync(DATA_PATH)) return emptyData();
        const data = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
        if (!data || typeof data !== 'object') return emptyData();
        if (!data.groups) data.groups = {};
        return data;
    } catch (err) {
        console.error('[operativo] no se pudo leer data/operativo.json:', err.message);
        return emptyData();
    }
}

function saveData(data) {
    try {
        fs.mkdirSync(path.dirname(DATA_PATH), { recursive: true });
        fs.writeFileSync(DATA_PATH, JSON.stringify(data, null, 2));
        return true;
    } catch (err) {
        console.error('[operativo] no se pudo guardar data/operativo.json:', err.message);
        return false;
    }
}

function getGroup(data, groupId) {
    if (!data.groups[groupId]) {
        data.groups[groupId] = { members: {}, lastVictim: null, updatedAt: 0 };
    }
    const group = data.groups[groupId];
    if (!group.members) group.members = {};
    return group;
}

function findMemberKey(groupData, jid) {
    if (!jid || !groupData || !groupData.members) return null;
    if (groupData.members[jid]) return jid;

    const canonical = canonicalJid(jid);
    if (canonical && groupData.members[canonical]) return canonical;

    const targets = new Set([numericId(jid), numericId(canonical)]);
    for (const variant of buildComparableIds(jid)) targets.add(numericId(variant));

    for (const key of Object.keys(groupData.members)) {
        if (targets.has(numericId(key))) return key;
    }
    return null;
}

function getMember(groupData, jid) {
    const key = findMemberKey(groupData, jid) || canonicalJid(jid) || String(jid);
    if (!groupData.members[key]) {
        groupData.members[key] = {
            kicks: 0,
            kicked: 0,
            shieldUntil: 0,
            shieldUsedAt: 0,
            firstSeen: Date.now(),
            lastKickedAt: 0,
        };
    }
    return { key, member: groupData.members[key] };
}

function recordKick(groupId, actorJid, victimJids) {
    const victims = (Array.isArray(victimJids) ? victimJids : [victimJids]).filter(Boolean);
    if (!victims.length) return;

    const data = loadData();
    const group = getGroup(data, groupId);
    const now = Date.now();

    if (actorJid) {
        const { member } = getMember(group, actorJid);
        member.kicks += victims.length;
    }

    for (const jid of victims) {
        const { key, member } = getMember(group, jid);
        member.kicked += 1;
        member.lastKickedAt = now;
        group.lastVictim = { jid: key, at: now };
    }

    group.updatedAt = now;
    saveData(data);
}

function setShield(groupId, jid, durationMs) {
    const data = loadData();
    const group = getGroup(data, groupId);
    const { key, member } = getMember(group, jid);
    const now = Date.now();

    member.shieldUntil = now + durationMs;
    member.shieldUsedAt = now;
    group.updatedAt = now;
    saveData(data);

    return { key, member };
}

function getStats(groupId, jid) {
    const data = loadData();
    const group = data.groups[groupId];
    const empty = {
        kicks: 0,
        kicked: 0,
        shieldUntil: 0,
        shieldUsedAt: 0,
        firstSeen: 0,
        lastKickedAt: 0,
    };

    if (!group || !group.members) return empty;

    const key = findMemberKey(group, jid);
    if (!key) return empty;
    return { ...empty, ...group.members[key] };
}

function isShielded(groupId, jid) {
    return getStats(groupId, jid).shieldUntil > Date.now();
}

function getShieldedJids(groupId) {
    const data = loadData();
    const group = data.groups[groupId];
    if (!group || !group.members) return [];

    const now = Date.now();
    return Object.entries(group.members)
        .filter(([, member]) => member.shieldUntil > now)
        .map(([jid]) => jid);
}

// Números (y variantes LID/PN) que hoy tienen escudo activo.
function getShieldedNumerics(groupId) {
    const numerics = new Set();
    for (const jid of getShieldedJids(groupId)) {
        numerics.add(numericId(jid));
        for (const variant of buildComparableIds(jid)) numerics.add(numericId(variant));
    }
    return numerics;
}

function topKicked(groupId, limit = 10) {
    const data = loadData();
    const group = data.groups[groupId];
    if (!group || !group.members) return [];

    return Object.entries(group.members)
        .filter(([, member]) => member.kicked > 0)
        .sort(([, a], [, b]) => b.kicked - a.kicked)
        .slice(0, limit)
        .map(([jid, member]) => ({
            jid,
            kicked: member.kicked,
            lastKickedAt: member.lastKickedAt || 0,
        }));
}

module.exports = {
    numericId,
    canonicalJid,
    recordKick,
    setShield,
    getStats,
    isShielded,
    getShieldedJids,
    getShieldedNumerics,
    topKicked,
};
