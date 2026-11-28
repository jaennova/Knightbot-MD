const fs = require('fs');
const path = require('path');

const targetFile = path.join(
    __dirname,
    '..',
    'node_modules',
    '@whiskeysockets',
    'baileys',
    'lib',
    'Socket',
    'messages-send.js'
);

if (!fs.existsSync(targetFile)) {
    console.log('[patch-baileys] Baileys messages-send.js not found, skipping.');
    process.exit(0);
}

let content = fs.readFileSync(targetFile, 'utf8');
let changed = false;

const usyncMarker = 'const USYNC_BATCH_SIZE = 150;';
const usyncOld = `        const query = new USyncQuery().withContext('message').withDeviceProtocol().withLIDProtocol();
        for (const jid of toFetch) {
            query.withUser(new USyncUser().withId(jid)); // todo: investigate - the idea here is that <user> should have an inline lid field with the lid being the pn equivalent
        }
        const result = await sock.executeUSyncQuery(query);`;

const usyncNew = `        const USYNC_BATCH_SIZE = 150;
        let result;
        if (toFetch.length <= USYNC_BATCH_SIZE) {
            const query = new USyncQuery().withContext('message').withDeviceProtocol().withLIDProtocol();
            for (const jid of toFetch) {
                query.withUser(new USyncUser().withId(jid)); // todo: investigate - the idea here is that <user> should have an inline lid field with the lid being the pn equivalent
            }
            result = await sock.executeUSyncQuery(query);
        }
        else {
            const mergedList = [];
            const mergedSideList = [];
            for (let i = 0; i < toFetch.length; i += USYNC_BATCH_SIZE) {
                const batch = toFetch.slice(i, i + USYNC_BATCH_SIZE);
                const batchQuery = new USyncQuery().withContext('message').withDeviceProtocol().withLIDProtocol();
                for (const jid of batch) {
                    batchQuery.withUser(new USyncUser().withId(jid));
                }
                try {
                    const batchResult = await sock.executeUSyncQuery(batchQuery);
                    if (batchResult?.list?.length) {
                        mergedList.push(...batchResult.list);
                    }
                    if (batchResult?.sideList?.length) {
                        mergedSideList.push(...batchResult.sideList);
                    }
                }
                catch (err) {
                    logger.warn({ err, batchStart: i, batchSize: batch.length }, 'USync device batch failed');
                }
            }
            result = mergedList.length || mergedSideList.length ? { list: mergedList, sideList: mergedSideList } : undefined;
        }`;

if (!content.includes(usyncMarker)) {
    if (!content.includes(usyncOld)) {
        console.warn('[patch-baileys] Warning: USync target block not found; Baileys version may have changed.');
    } else {
        content = content.replace(usyncOld, usyncNew);
        changed = true;
    }
}

const sessionMarker = 'const SESSION_BATCH_SIZE = 150;';
const sessionOld = `            logger.debug({ jidsRequiringFetch, wireJids }, 'fetching sessions');
            const result = await query({
                tag: 'iq',
                attrs: {
                    xmlns: 'encrypt',
                    type: 'get',
                    to: S_WHATSAPP_NET
                },
                content: [
                    {
                        tag: 'key',
                        attrs: {},
                        content: wireJids.map(jid => {
                            const attrs = { jid };
                            if (force)
                                attrs.reason = 'identity';
                            return { tag: 'user', attrs };
                        })
                    }
                ]
            });
            await parseAndInjectE2ESessions(result, signalRepository);
            didFetchNewSession = true;`;

const sessionNew = `            logger.debug({ jidsRequiringFetch, wireJids }, 'fetching sessions');
            const SESSION_BATCH_SIZE = 150;
            for (let i = 0; i < wireJids.length; i += SESSION_BATCH_SIZE) {
                const batchJids = wireJids.slice(i, i + SESSION_BATCH_SIZE);
                if (!batchJids.length) {
                    continue;
                }
                try {
                    const result = await query({
                        tag: 'iq',
                        attrs: {
                            xmlns: 'encrypt',
                            type: 'get',
                            to: S_WHATSAPP_NET
                        },
                        content: [
                            {
                                tag: 'key',
                                attrs: {},
                                content: batchJids.map(jid => {
                                    const attrs = { jid };
                                    if (force)
                                        attrs.reason = 'identity';
                                    return { tag: 'user', attrs };
                                })
                            }
                        ]
                    });
                    await parseAndInjectE2ESessions(result, signalRepository);
                    didFetchNewSession = true;
                }
                catch (err) {
                    if (wireJids.length <= SESSION_BATCH_SIZE) {
                        throw err;
                    }
                    logger.warn({ err, batchStart: i, batchSize: batchJids.length }, 'assertSessions batch failed');
                }
            }`;

if (!content.includes(sessionMarker)) {
    if (!content.includes(sessionOld)) {
        console.warn('[patch-baileys] Warning: assertSessions target block not found; Baileys version may have changed.');
    } else {
        content = content.replace(sessionOld, sessionNew);
        changed = true;
    }
}

if (changed) {
    fs.writeFileSync(targetFile, content, 'utf8');
    console.log('[patch-baileys] Applied large-group batching patch to Baileys messages-send.js');
} else {
    console.log('[patch-baileys] Baileys messages-send.js already patched.');
}
