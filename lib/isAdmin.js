const { buildComparableIds } = require('./jidHelper');

function extractNumericId(jid) {
    if (!jid) return '';
    return String(jid).split('@')[0].split(':')[0];
}

function buildTargetSet(candidates) {
    const set = new Set();
    for (const raw of candidates) {
        if (!raw) continue;
        set.add(String(raw));
        const numeric = extractNumericId(raw);
        if (numeric) set.add(numeric);
        for (const variant of buildComparableIds(raw)) {
            set.add(variant);
            const varNum = extractNumericId(variant);
            if (varNum) set.add(varNum);
        }
    }
    return set;
}

function participantMatches(participant, targetSet) {
    if (!participant) return false;
    const participantCandidates = [
        participant.id,
        participant.lid,
        participant.phoneNumber,
        participant.userJid,
    ].filter(Boolean);

    for (const cand of participantCandidates) {
        if (targetSet.has(cand)) return true;
        const numeric = extractNumericId(cand);
        if (numeric && targetSet.has(numeric)) return true;
        for (const variant of buildComparableIds(cand)) {
            if (targetSet.has(variant)) return true;
            const varNum = extractNumericId(variant);
            if (varNum && targetSet.has(varNum)) return true;
        }
    }
    return false;
}

async function isAdmin(sock, chatId, senderId) {
    try {
        const metadata = await sock.groupMetadata(chatId);
        const participants = metadata?.participants || [];

        const botTargets = buildTargetSet([sock.user?.id, sock.user?.lid]);
        const senderTargets = buildTargetSet([senderId]);

        const isBotAdmin = participants.some(
            (p) => (p.admin === 'admin' || p.admin === 'superadmin') && participantMatches(p, botTargets)
        );

        const isSenderAdmin = participants.some(
            (p) => (p.admin === 'admin' || p.admin === 'superadmin') && participantMatches(p, senderTargets)
        );

        return { isSenderAdmin, isBotAdmin };
    } catch (err) {
        console.error('❌ Error in isAdmin:', err);
        return { isSenderAdmin: false, isBotAdmin: false };
    }
}

module.exports = isAdmin;
