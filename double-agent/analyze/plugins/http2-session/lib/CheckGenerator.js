"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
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
            const remoteSettings = session.activity.find(x => x.type === 'remoteSettings');
            if (remoteSettings) {
                for (const [key, value] of Object.entries(remoteSettings.data)) {
                    const path = `remoteSettings.${key}`;
                    if (typeof value === 'number') {
                        this.checks.push(new NumberCheck_1.default({ userAgentId }, { path }, value));
                    }
                    else if (typeof value === 'boolean') {
                        this.checks.push(new BooleanCheck_1.default({ userAgentId }, { path }, value));
                    }
                }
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
            const openingFrames = session.activity.find(x => x.type === 'openingFrames');
            if (openingFrames) {
                this.checks.push(new StringCheck_1.default({ userAgentId }, { path: 'openingFrames' }, openingFrames.data.join(',')));
            }
        }
    }
}
exports.default = CheckGenerator;
//# sourceMappingURL=CheckGenerator.js.map