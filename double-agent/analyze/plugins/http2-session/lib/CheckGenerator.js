"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getAkamaiFingerprint = getAkamaiFingerprint;
const NumberCheck_1 = require("@double-agent/analyze/lib/checks/NumberCheck");
const BooleanCheck_1 = require("@double-agent/analyze/lib/checks/BooleanCheck");
const StringCheck_1 = require("@double-agent/analyze/lib/checks/StringCheck");
class CheckGenerator {
    constructor(profile) {
        this.checks = [];
        this.profile = profile;
        const { userAgentId, data } = profile;
        this.userAgentId = userAgentId;
        const sessionCount = new NumberCheck_1.default({ userAgentId }, { path: 'sessions' }, data.sessions.length);
        this.checks.push(sessionCount);
        if (data.sessions.length) {
            const [session] = data.sessions;
            // The settings Node read from the client's SETTINGS frame, keeping only the values that differ from Node's
            // own defaults. (remoteWindowSize is read before the client's WINDOW_UPDATE, so it is always 65535.)
            const remoteSettings = session.activity.find(x => x.type === 'remoteSettings');
            const settings = remoteSettings?.data?.settings;
            if (settings) {
                for (const [key, value] of Object.entries(settings)) {
                    const path = `remoteSettings.${key}`;
                    if (typeof value === 'number') {
                        this.checks.push(new NumberCheck_1.default({ userAgentId }, { path }, value));
                    }
                    else if (typeof value === 'boolean') {
                        this.checks.push(new BooleanCheck_1.default({ userAgentId }, { path }, value));
                    }
                }
                // a setting the reference doesn't send has no probe of its own
                this.checks.push(new StringCheck_1.default({ userAgentId }, { path: 'remoteSettings.keys' }, Object.keys(settings).sort().join(',')));
            }
            // The SETTINGS frame as sent: every identifier and value, in order (profiles collected with the frame tap)
            const settingsFrame = session.activity.find(x => x.type === 'settingsFrame');
            if (settingsFrame) {
                const value = settingsFrame.data
                    .map(([id, settingValue]) => `${id}:${settingValue}`)
                    .join(';');
                this.checks.push(new StringCheck_1.default({ userAgentId }, { path: 'settingsFrame' }, value));
            }
            const windowIncrement = getConnectionWindowIncrement(session.activity);
            if (windowIncrement !== undefined) {
                this.checks.push(new NumberCheck_1.default({ userAgentId }, { path: 'connectionWindowUpdate' }, windowIncrement));
            }
            const firstStream = session.activity.find(x => x.type === 'stream' && x.data.path !== '/favicon.ico');
            if (firstStream) {
                const { weight, flags, priority } = firstStream.data;
                this.checks.push(new NumberCheck_1.default({ userAgentId }, { path: `frame.weight` }, weight));
                // Read from the HEADERS frame itself (profiles collected since the frame tap was added)
                if (priority) {
                    this.checks.push(new NumberCheck_1.default({ userAgentId }, { path: `frame.priority.weight` }, priority.weight), new NumberCheck_1.default({ userAgentId }, { path: `frame.priority.dependency` }, priority.dependency), new BooleanCheck_1.default({ userAgentId }, { path: `frame.priority.exclusive` }, priority.exclusive));
                }
                // flag bits, lowest first (RFC 9113 section 6.2)
                const flagOrder = [
                    'END_STREAM',
                    'RESERVED2',
                    'END_HEADERS',
                    'PADDED',
                    'RESERVED5',
                    'PRIORITY',
                ];
                for (let bit = 0; bit < flagOrder.length; bit += 1) {
                    const isSet = (flags & (1 << bit)) !== 0;
                    this.checks.push(new BooleanCheck_1.default({ userAgentId }, { path: `frame.flags.${flagOrder[bit]}` }, isSet));
                }
            }
            const pseudoHeaderOrder = firstStream?.data.pseudoHeaderOrder;
            if (pseudoHeaderOrder) {
                this.checks.push(new StringCheck_1.default({ userAgentId }, { path: 'frame.pseudoHeaderOrder' }, pseudoHeaderOrder.join(',')));
            }
            const fingerprint = getAkamaiFingerprint(session.activity);
            if (fingerprint) {
                this.checks.push(new StringCheck_1.default({ userAgentId }, { path: 'akamaiFingerprint' }, fingerprint));
            }
            const openingFrames = session.activity.find(x => x.type === 'openingFrames');
            if (openingFrames) {
                this.checks.push(new StringCheck_1.default({ userAgentId }, { path: 'openingFrames' }, openingFrames.data.join(',')));
            }
        }
    }
}
exports.default = CheckGenerator;
/**
 * The HTTP/2 fingerprint in the format Akamai published (Shuster and Segal, "Passive Fingerprinting of HTTP/2
 * Clients", Black Hat EU 2017), which many bot-detection vendors log: SETTINGS|WINDOW_UPDATE|PRIORITY|pseudo-headers.
 * Chrome 158: "1:65536;2:0;4:6291456;6:262144|15663105|0|m,a,s,p". Only for profiles collected with the frame tap
 * and the pseudo-header order.
 */
function getAkamaiFingerprint(activity) {
    const settingsFrame = activity.find(x => x.type === 'settingsFrame');
    const priorityFrames = activity.find(x => x.type === 'priorityFrames');
    const firstStream = activity.find(x => x.type === 'stream' && x.data.path !== '/favicon.ico');
    const pseudoHeaderOrder = firstStream?.data?.pseudoHeaderOrder;
    if (!settingsFrame || !pseudoHeaderOrder)
        return undefined;
    const settings = settingsFrame.data.map(([id, value]) => `${id}:${value}`);
    const windowIncrement = getConnectionWindowIncrement(activity) ?? 0;
    const priorities = (priorityFrames?.data ?? []).map(x => `${x.streamId}:${x.exclusive ? 1 : 0}:${x.dependency}:${x.weight}`);
    const pseudoHeaders = pseudoHeaderOrder.map(x => x.charAt(1));
    return [
        settings.join(';'),
        windowIncrement,
        priorities.join(',') || '0',
        pseudoHeaders.join(','),
    ].join('|');
}
// HTTP/2 starts every connection with a 65,535-byte window
const defaultWindowSize = 65535;
/**
 * The increment of the client's first connection-level WINDOW_UPDATE. The frame tap records it; older profiles only
 * have the server's view of the window when the first request arrived, which is the default plus that increment
 * (the server has sent no data yet).
 */
function getConnectionWindowIncrement(activity) {
    const windowUpdate = activity.find(x => x.type === 'connectionWindowUpdate');
    if (windowUpdate)
        return windowUpdate.data;
    if (activity.some(x => x.type === 'settingsFrame'))
        return 0;
    const firstStream = activity.find(x => x.type === 'stream');
    const remoteWindowSize = firstStream?.data?.remoteWindowSize;
    if (typeof remoteWindowSize !== 'number')
        return undefined;
    return remoteWindowSize - defaultWindowSize;
}
//# sourceMappingURL=CheckGenerator.js.map