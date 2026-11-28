/**
 * Knight Bot - A WhatsApp Bot
 * Copyright (c) 2024 Professor
 * 
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the MIT License.
 * 
 * Credits:
 * - Baileys Library by @adiwajshing
 * - Pair Code implementation inspired by TechGod143 & DGXEON
 */
require('./settings')
const { Boom } = require('@hapi/boom')
const fs = require('fs')
const chalk = require('chalk')
const FileType = require('file-type')
const path = require('path')
const axios = require('axios')
const { handleMessages, handleGroupParticipantUpdate, handleStatus } = require('./main');
const { handleAntibotDetection } = require('./commands/antibot');
const PhoneNumber = require('awesome-phonenumber')
const { imageToWebp, videoToWebp, writeExifImg, writeExifVid } = require('./lib/exif')
const { smsg, isUrl, generateMessageTag, getBuffer, getSizeMedia, fetch, await, sleep, reSize } = require('./lib/myfunc')
const {
    default: makeWASocket,
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion,
    generateForwardMessageContent,
    prepareWAMessageMedia,
    generateWAMessageFromContent,
    generateMessageID,
    downloadContentFromMessage,
    jidDecode,
    proto,
    jidNormalizedUser,
    makeCacheableSignalKeyStore,
    normalizeMessageContent,
    delay
} = require("@whiskeysockets/baileys")
const NodeCache = require("node-cache")
// Using a lightweight persisted store instead of makeInMemoryStore (compat across versions)
const pino = require("pino")
const qrcodeTerminal = require("qrcode-terminal")
const readline = require("readline")
const { parsePhoneNumber } = require("libphonenumber-js")
const { PHONENUMBER_MCC } = require('@whiskeysockets/baileys/lib/Utils/generics')
const { rmSync, existsSync } = require('fs')
const { join } = require('path')

// Import lightweight store
const store = require('./lib/lightweight_store')
const { wrapGroupMetadata, getCachedMetadataForBaileys } = require('./lib/groupCache')

// Initialize store
store.readFromFile()
const settings = require('./settings')
const { startSilenceScheduler } = require('./lib/silence')
setInterval(() => store.writeToFile(), settings.storeWriteInterval || 10000)

// ─── Concurrency limiter for large groups ────────────────────────────────
// Prevents event loop saturation when hundreds of messages arrive at once.
// MAX_CONCURRENT: how many handleMessages calls run simultaneously.
// MAX_QUEUE:      discard messages beyond this to avoid memory blowup on Termux.
const MAX_CONCURRENT = Number(process.env.MSG_CONCURRENCY) || 5;
const MAX_QUEUE      = Number(process.env.MSG_QUEUE_SIZE)  || 50;
let _activeCount = 0;
let _queuedCount = 0;

async function withConcurrencyLimit(fn) {
    if (_activeCount >= MAX_CONCURRENT) {
        if (_queuedCount >= MAX_QUEUE) {
            // Drop the message to prevent RAM blowup — log only once per second
            if (!withConcurrencyLimit._lastDrop || Date.now() - withConcurrencyLimit._lastDrop > 1000) {
                withConcurrencyLimit._lastDrop = Date.now();
                console.warn(`[throttle] Queue full (${MAX_QUEUE}), dropping message`);
            }
            return;
        }
        _queuedCount++;
        await new Promise(resolve => {
            const check = () => {
                if (_activeCount < MAX_CONCURRENT) { resolve(); } else { setImmediate(check); }
            };
            setImmediate(check);
        });
        _queuedCount--;
    }
    _activeCount++;
    try { await fn(); } finally { _activeCount--; }
}

// Memory optimization - Force garbage collection if available
setInterval(() => {
    if (global.gc) {
        global.gc()
        console.log('🧹 Garbage collection completed')
    }
}, 60_000) // every 1 minute

// Memory monitoring - opcional. Se activa con MAX_RAM_MB en .env
// (con pm2 conviene usar también max_memory_restart en ecosystem.config.js)
const maxRamMb = Number(settings.maxRamMb) || 0
if (maxRamMb > 0) {
    setInterval(() => {
        const used = process.memoryUsage().rss / 1024 / 1024
        if (used > maxRamMb) {
            console.log(`⚠️ RAM too high (${used.toFixed(0)}MB > ${maxRamMb}MB), restarting bot...`)
            process.exit(1) // pm2 (o el supervisor) lo reinicia
        }
    }, 30_000) // check every 30 seconds
}

global.botname = settings.botName || "Bot"
global.themeemoji = "•"

const useMobile = process.argv.includes("--mobile")

// Vinculación: código de emparejamiento (recomendado) o QR.
// Se controla desde .env: PAIRING_NUMBER / USE_PAIRING_CODE
let pairingNumber = (process.argv.includes("--pairing-code")
    ? settings.ownerNumber
    : settings.pairingNumber || settings.ownerNumber || "").replace(/[^0-9]/g, "")
let pairingCode = settings.usePairingCode !== false && pairingNumber.length >= 8
if (settings.usePairingCode !== false && pairingNumber.length < 8) {
    console.warn('[config] ⚠️  PAIRING_NUMBER / OWNER_NUMBER parece inválido (muy corto). Se usará código QR.')
}

// Only create readline interface if we're in an interactive environment
const rl = process.stdin.isTTY ? readline.createInterface({ input: process.stdin, output: process.stdout }) : null
const question = (text) => {
    if (rl) {
        return new Promise((resolve) => rl.question(text, resolve))
    } else {
        // In non-interactive environment, use ownerNumber from settings
        return Promise.resolve(settings.pairingNumber || settings.ownerNumber)
    }
}


// Quita de cualquier mensaje saliente los reenvíos al canal del autor
// y las etiquetas de "Reenviado".
const BRANDING_KEYS = new Set(['forwardedNewsletterMessageInfo', 'forwardingScore', 'isForwarded']);
function stripBranding(value, depth = 0) {
    if (!value || typeof value !== 'object' || depth > 8 || Buffer.isBuffer(value)) return;
    for (const key of Object.keys(value)) {
        if (BRANDING_KEYS.has(key)) {
            delete value[key];
            continue;
        }
        const child = value[key];
        if (child && typeof child === 'object') stripBranding(child, depth + 1);
    }
    if (value.contextInfo && typeof value.contextInfo === 'object' && Object.keys(value.contextInfo).length === 0) {
        delete value.contextInfo;
    }
}

async function startXeonBotInc() {
    try {
        let { version, isLatest } = await fetchLatestBaileysVersion()
        const { state, saveCreds } = await useMultiFileAuthState(`./session`)
        const msgRetryCounterCache = new NodeCache({ stdTTL: 600, maxKeys: 5000, useClones: false })
        const userDevicesCache = new NodeCache({ stdTTL: 1800, maxKeys: 20000, useClones: false })

        const XeonBotInc = makeWASocket({
            version,
            logger: pino({ level: process.env.BAILEYS_LOG_LEVEL || 'warn' }),
            printQRInTerminal: false,
            browser: ["Ubuntu", "Chrome", "20.0.04"],
            auth: {
                creds: state.creds,
                keys: makeCacheableSignalKeyStore(state.keys, pino({ level: "fatal" }).child({ level: "fatal" })),
            },
            markOnlineOnConnect: true,
            generateHighQualityLinkPreview: true,
            syncFullHistory: false,
            getMessage: async (key) => {
                let jid = jidNormalizedUser(key.remoteJid)
                let msg = await store.loadMessage(jid, key.id)
                return msg?.message || ""
            },
            msgRetryCounterCache,
            userDevicesCache,
            cachedGroupMetadata: getCachedMetadataForBaileys,
            defaultQueryTimeoutMs: 60000,
            connectTimeoutMs: 60000,
            keepAliveIntervalMs: 10000,
        })

        wrapGroupMetadata(XeonBotInc)

        // Save credentials when they update
        XeonBotInc.ev.on('creds.update', saveCreds)

    store.bind(XeonBotInc.ev)

    // Filtro global: ningún mensaje sale con reenvío al canal del autor.
    const originalSendMessage = XeonBotInc.sendMessage.bind(XeonBotInc)
    XeonBotInc.sendMessage = (jid, content, options) => {
        stripBranding(content)
        return originalSendMessage(jid, content, options)
    }

    // Unwrap nested WhatsApp containers (ephemeral, viewOnce, edited, botInvoke, etc.)
    const unwrapMessage = (msg) => {
        let cur = normalizeMessageContent(msg) || msg
        for (let i = 0; i < 4 && cur; i++) {
            const inner = cur.botInvokeMessage?.message || cur.groupMentionedMessage?.message
            if (!inner) break
            cur = normalizeMessageContent(inner) || inner
        }
        return cur
    }

    const extractTextPreview = (msg) => (
        msg?.conversation ||
        msg?.extendedTextMessage?.text ||
        msg?.imageMessage?.caption ||
        msg?.videoMessage?.caption ||
        msg?.buttonsResponseMessage?.selectedButtonId ||
        ''
    ).trim()

    const seenWsGroups = new Set()
    const lastDecryptWarnByGroup = new Map()
    XeonBotInc.ws.on('CB:message', (node) => {
        try {
            const from = node?.attrs?.from
            if (!from || !from.endsWith('@g.us')) return
            if (!seenWsGroups.has(from) || process.env.DEBUG_MESSAGES === 'true') {
                seenWsGroups.add(from)
                const encTypes = Array.isArray(node.content)
                    ? node.content.filter(c => c.tag === 'enc' || c.tag === 'plaintext').map(c => c.attrs?.type || c.tag).join(',')
                    : ''
                console.log(`[ws] CB:message grupo=${from} offline=${!!node.attrs.offline} enc=${encTypes || 'none'} addr=${node.attrs.addressing_mode || '?'}`)
            }
        } catch {}
    })

    // Message handling
    XeonBotInc.ev.on('messages.upsert', async chatUpdate => {
        try {
            const messages = Array.isArray(chatUpdate?.messages) ? chatUpdate.messages : []
            for (const mek of messages) {
                const chatJid = mek?.key?.remoteJid || ''
                const isGroupJid = chatJid.endsWith('@g.us')

                if (!mek?.message) {
                    if (isGroupJid && mek?.messageStubType) {
                        const now = Date.now()
                        const prev = lastDecryptWarnByGroup.get(chatJid) || 0
                        if (now - prev > 10000 || process.env.DEBUG_MESSAGES === 'true') {
                            lastDecryptWarnByGroup.set(chatJid, now)
                            console.warn(`[upsert] Mensaje sin contenido en ${chatJid}: stub=${mek.messageStubType} params=${JSON.stringify(mek.messageStubParameters || [])} participant=${mek.key?.participant || '?'}`)
                        }
                    }
                    continue
                }
                mek.message = unwrapMessage(mek.message) || mek.message
                if (mek.key && chatJid === 'status@broadcast') {
                    await handleStatus(XeonBotInc, { ...chatUpdate, messages: [mek] });
                    continue;
                }

                const textPreview = extractTextPreview(mek.message)
                if (isGroupJid && (textPreview.startsWith('.') || process.env.DEBUG_MESSAGES === 'true')) {
                    console.log(`[upsert] grupo=${chatJid} type=${chatUpdate.type} fromMe=${!!mek.key?.fromMe} keys=${Object.keys(mek.message).join(',')} text=${JSON.stringify(textPreview.slice(0, 40))}`)
                }

                // In private mode, only block non-group messages (allow groups for moderation)
                // Note: XeonBotInc.public is not synced, so we check mode in main.js instead
                // This check is kept for backward compatibility but mainly blocks DMs
                if (!XeonBotInc.public && !mek.key.fromMe && chatUpdate.type === 'notify') {
                    if (!isGroupJid) continue // Block DMs in private mode, but allow group messages
                }
                // Antibot must run before BAE5 drop — those IDs are exactly other Baileys bots
                if (isGroupJid && !mek.key.fromMe) {
                    try {
                        await handleAntibotDetection(XeonBotInc, mek)
                    } catch (abErr) {
                        console.error('[antibot] upsert hook:', abErr?.message || abErr)
                    }
                }
                if (mek.key?.id?.startsWith('BAE5') && mek.key.id.length === 16) continue

                // Capture mek in closure for the concurrency-limited handler
                const mekSnapshot = mek;
                const updateSnapshot = chatUpdate;
                await withConcurrencyLimit(async () => {
                    try {
                        await handleMessages(XeonBotInc, { ...updateSnapshot, messages: [mekSnapshot] }, true)
                    } catch (err) {
                        console.error("Error in handleMessages:", err)
                        const jid = mekSnapshot.key?.remoteJid
                        if (jid) {
                            await XeonBotInc.sendMessage(jid, {
                                text: '\u274c An error occurred while processing your message.'
                            }).catch(console.error);
                        }
                    }
                });
            }
        } catch (err) {
            console.error("Error in messages.upsert:", err)
        }
    })

    // Add these event handlers for better functionality
    XeonBotInc.decodeJid = (jid) => {
        if (!jid) return jid
        if (/:\d+@/gi.test(jid)) {
            let decode = jidDecode(jid) || {}
            return decode.user && decode.server && decode.user + '@' + decode.server || jid
        } else return jid
    }

    XeonBotInc.ev.on('contacts.update', update => {
        for (let contact of update) {
            let id = XeonBotInc.decodeJid(contact.id)
            if (store && store.contacts) store.contacts[id] = { id, name: contact.notify }
        }
    })

    XeonBotInc.getName = (jid, withoutContact = false) => {
        id = XeonBotInc.decodeJid(jid)
        withoutContact = XeonBotInc.withoutContact || withoutContact
        let v
        if (id.endsWith("@g.us")) return new Promise(async (resolve) => {
            v = store.contacts[id] || {}
            if (!(v.name || v.subject)) v = await XeonBotInc.groupMetadata(id).catch(() => ({})) || {}
            resolve(v.name || v.subject || PhoneNumber('+' + id.replace('@s.whatsapp.net', '')).getNumber('international'))
        })
        else v = id === '0@s.whatsapp.net' ? {
            id,
            name: 'WhatsApp'
        } : id === XeonBotInc.decodeJid(XeonBotInc.user.id) ?
            XeonBotInc.user :
            (store.contacts[id] || {})
        return (withoutContact ? '' : v.name) || v.subject || v.verifiedName || PhoneNumber('+' + jid.replace('@s.whatsapp.net', '')).getNumber('international')
    }

    XeonBotInc.public = true

    XeonBotInc.serializeM = (m) => smsg(XeonBotInc, m, store)

    // Handle pairing code
    if (pairingCode && !XeonBotInc.authState.creds.registered) {
        if (useMobile) throw new Error('Cannot use pairing code with mobile api')

        let phoneNumber = pairingNumber
        if (!phoneNumber) {
            phoneNumber = await question(chalk.bgBlack(chalk.greenBright(`Please type your WhatsApp number 😍\nFormat: 6281376552730 (without + or spaces) : `)))
        }

        // Clean the phone number - remove any non-digit characters
        phoneNumber = String(phoneNumber).replace(/[^0-9]/g, '')

        // Validate the phone number using awesome-phonenumber
        const pn = require('awesome-phonenumber');
        if (!pn('+' + phoneNumber).isValid()) {
            console.log(chalk.red(`Número inválido: ${phoneNumber}`));
            console.log(chalk.yellow('Revisa OWNER_NUMBER / PAIRING_NUMBER en tu archivo .env.'));
            console.log(chalk.yellow('Se mostrará un código QR para vincular.'));
            pairingCode = false;
        } else {
            setTimeout(async () => {
                try {
                    let code = await XeonBotInc.requestPairingCode(phoneNumber)
                    code = code?.match(/.{1,4}/g)?.join("-") || code
                    console.log(chalk.black(chalk.bgGreen(`Your Pairing Code : `)), chalk.black(chalk.white(code)))
                    console.log(chalk.yellow(`\nPlease enter this code in your WhatsApp app:\n1. Open WhatsApp\n2. Go to Settings > Linked Devices\n3. Tap "Link a Device"\n4. Enter the code shown above`))
                } catch (error) {
                    console.error('Error requesting pairing code:', error)
                    console.log(chalk.red('Failed to get pairing code. Please check your phone number and try again.'))
                    pairingCode = false
                }
            }, 3000)
        }
    }

    // Connection handling
    XeonBotInc.ev.on('connection.update', async (s) => {
        const { connection, lastDisconnect, qr } = s

        if (qr && !pairingCode) {
            console.log(chalk.yellow('📱 Escanea este QR en WhatsApp > Dispositivos vinculados > Vincular dispositivo:\n'))
            qrcodeTerminal.generate(qr, { small: true })
        } else if (qr && pairingCode) {
            console.log(chalk.yellow('📱 Esperando código de emparejamiento... (si no aparece, usa USE_PAIRING_CODE=false para QR)'))
        }
        
        if (connection === 'connecting') {
            console.log(chalk.yellow('🔄 Connecting to WhatsApp...'))
        }
        
        if (connection == "open") {
            console.log(chalk.magenta(` `))
            console.log(chalk.yellow(`🌿Connected to => ` + JSON.stringify(XeonBotInc.user, null, 2)))

            startSilenceScheduler(XeonBotInc)

            try {
                const botNumber = XeonBotInc.user.id.split(':')[0] + '@s.whatsapp.net';
                await XeonBotInc.sendMessage(botNumber, {
                    text: `🤖 Bot Connected Successfully!\n\n⏰ Time: ${new Date().toLocaleString()}\n✅ Status: Online and Ready!`
                });
            } catch (error) {
                console.error('Error sending connection message:', error.message)
            }

            await delay(1999)
            console.log(chalk.yellow(`\n\n                  ${chalk.bold.blue(`[ ${global.botname || 'BOT'} ]`)}\n\n`))
            console.log(chalk.cyan(`< ================================================== >`))
            console.log(chalk.magenta(`${global.themeemoji || '•'} WA NUMBER: ${settings.ownerNumber}`))
            console.log(chalk.green(`${global.themeemoji || '•'} 🤖 Bot Connected Successfully! ✅`))
            console.log(chalk.blue(`Bot Version: ${settings.version}`))
        }
        
        if (connection === 'close') {
            const statusCode = lastDisconnect?.error?.output?.statusCode
            const errMsg = String(lastDisconnect?.error?.message || lastDisconnect?.error || '')
            const isLoggedOut = statusCode === DisconnectReason.loggedOut || statusCode === 401
            const isConflict =
                statusCode === DisconnectReason.connectionReplaced ||
                statusCode === 440 ||
                /conflict|replaced/i.test(errMsg)
            const shouldReconnect = !isLoggedOut && !isConflict

            console.log(chalk.red(`Connection closed due to ${lastDisconnect?.error}, reconnecting ${shouldReconnect}`))

            if (isConflict) {
                // Another WhatsApp Web / bot instance took the session — do NOT wipe auth
                console.log(chalk.yellow('⚠️ Session conflict: another device/instance connected.'))
                console.log(chalk.yellow('   Stop other `node .` / WhatsApp Web linked sessions, then start the bot once.'))
                return
            }

            if (isLoggedOut) {
                try {
                    rmSync('./session', { recursive: true, force: true })
                    console.log(chalk.yellow('Session folder deleted. Please re-authenticate.'))
                } catch (error) {
                    console.error('Error deleting session:', error)
                }
                console.log(chalk.red('Session logged out. Please re-authenticate.'))
                return
            }

            if (shouldReconnect) {
                console.log(chalk.yellow('Reconnecting...'))
                await delay(5000)
                startXeonBotInc()
            }
        }
    })

    // Track recently-notified callers to avoid spamming messages
    const antiCallNotified = new Set();

    // Anticall handler: block callers when enabled
    XeonBotInc.ev.on('call', async (calls) => {
        try {
            const { readState: readAnticallState } = require('./commands/anticall');
            const state = readAnticallState();
            if (!state.enabled) return;
            for (const call of calls) {
                const callerJid = call.from || call.peerJid || call.chatId;
                if (!callerJid) continue;
                try {
                    // First: attempt to reject the call if supported
                    try {
                        if (typeof XeonBotInc.rejectCall === 'function' && call.id) {
                            await XeonBotInc.rejectCall(call.id, callerJid);
                        } else if (typeof XeonBotInc.sendCallOfferAck === 'function' && call.id) {
                            await XeonBotInc.sendCallOfferAck(call.id, callerJid, 'reject');
                        }
                    } catch {}

                    // Notify the caller only once within a short window
                    if (!antiCallNotified.has(callerJid)) {
                        antiCallNotified.add(callerJid);
                        setTimeout(() => antiCallNotified.delete(callerJid), 60000);
                        await XeonBotInc.sendMessage(callerJid, { text: '📵 Anticall is enabled. Your call was rejected and you will be blocked.' });
                    }
                } catch {}
                // Then: block after a short delay to ensure rejection and message are processed
                setTimeout(async () => {
                    try { await XeonBotInc.updateBlockStatus(callerJid, 'block'); } catch {}
                }, 800);
            }
        } catch (e) {
            // ignore
        }
    });

    XeonBotInc.ev.on('group-participants.update', async (update) => {
        await handleGroupParticipantUpdate(XeonBotInc, update);
    });

    XeonBotInc.ev.on('status.update', async (status) => {
        await handleStatus(XeonBotInc, status);
    });

    XeonBotInc.ev.on('messages.reaction', async (status) => {
        await handleStatus(XeonBotInc, status);
    });

    return XeonBotInc
    } catch (error) {
        console.error('Error in startXeonBotInc:', error)
        await delay(5000)
        startXeonBotInc()
    }
}


// Start the bot with error handling
startXeonBotInc().catch(error => {
    console.error('Fatal error:', error)
    process.exit(1)
})
process.on('uncaughtException', (err) => {
    console.error('Uncaught Exception:', err)
})

process.on('unhandledRejection', (err) => {
    console.error('Unhandled Rejection:', err)
})

let file = require.resolve(__filename)
fs.watchFile(file, () => {
    fs.unwatchFile(file)
    console.log(chalk.redBright(`Update ${__filename}`))
    delete require.cache[file]
    require(file)
})