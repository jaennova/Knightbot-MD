const NodeCache = require('node-cache');

// Cache group metadata for 5 minutes to avoid hitting WhatsApp IQ limits
// in large groups (>1,000 members) on every incoming message or reply.
const groupMetadataCache = new NodeCache({
    stdTTL: 300,
    checkperiod: 60,
    useClones: false,
});

const inFlightFetches = new Map();

function invalidateGroupCache(jid) {
    if (!jid) return;
    groupMetadataCache.del(jid);
}

/**
 * Wrap `sock.groupMetadata` with TTL caching + in-flight request deduplication,
 * and invalidate/patch cache entries on group update events.
 */
function wrapGroupMetadata(sock) {
    if (!sock || sock.__groupMetadataWrapped) return sock;

    const rawGroupMetadata = sock.groupMetadata.bind(sock);
    sock.rawGroupMetadata = rawGroupMetadata;

    sock.groupMetadata = async (jid, forceRefresh = false) => {
        if (!jid) return rawGroupMetadata(jid);

        if (!forceRefresh) {
            const cached = groupMetadataCache.get(jid);
            if (cached) return cached;
        }

        if (inFlightFetches.has(jid)) {
            return inFlightFetches.get(jid);
        }

        const promise = (async () => {
            try {
                const metadata = await rawGroupMetadata(jid);
                if (metadata && Array.isArray(metadata.participants)) {
                    groupMetadataCache.set(jid, metadata);
                }
                return metadata;
            } finally {
                inFlightFetches.delete(jid);
            }
        })();

        inFlightFetches.set(jid, promise);
        return promise;
    };

    if (sock.ev && typeof sock.ev.on === 'function') {
        sock.ev.on('groups.update', (updates) => {
            if (!Array.isArray(updates)) return;
            for (const update of updates) {
                if (!update?.id) continue;
                const existing = groupMetadataCache.get(update.id);
                if (existing) {
                    groupMetadataCache.set(update.id, { ...existing, ...update });
                }
            }
        });

        sock.ev.on('group-participants.update', (update) => {
            if (update?.id) {
                invalidateGroupCache(update.id);
            }
        });
    }

    sock.__groupMetadataWrapped = true;
    return sock;
}

/**
 * Callback for Baileys `makeWASocket({ cachedGroupMetadata })`.
 * Returns cached metadata synchronously when available, or `undefined` so
 * Baileys fetches once via the wrapped `sock.groupMetadata`.
 */
async function getCachedMetadataForBaileys(jid) {
    return groupMetadataCache.get(jid);
}

module.exports = {
    groupMetadataCache,
    wrapGroupMetadata,
    getCachedMetadataForBaileys,
    invalidateGroupCache,
};
