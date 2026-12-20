"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.expectedOptionOrders = void 0;
const real_user_agents_1 = require("@stag-org/real-user-agents");
const ExpectedValueCheck_1 = require("@double-agent/analyze/lib/checks/ExpectedValueCheck");
const ExpectedValuesCheck_1 = require("@double-agent/analyze/lib/checks/ExpectedValuesCheck");
class CheckGenerator {
    constructor(profile) {
        this.ttlChecks = [];
        this.winChecks = [];
        this.optionChecks = [];
        this.profile = profile;
        this.extractTtlChecks();
        this.extractWindowSizeChecks();
        this.extractOptionChecks();
    }
    // The SYN's options and their order are the operating system's (p0f and JA4T read them). Only profiles read
    // with tcpdump have them.
    extractOptionChecks() {
        const { options } = this.profile.data;
        if (!options)
            return;
        const { userAgentId } = this.profile;
        const { operatingSystemName } = real_user_agents_1.default.extractMetaFromUserAgentId(userAgentId);
        const expected = exports.expectedOptionOrders[operatingSystemName];
        if (!expected)
            return;
        this.optionChecks.push(new ExpectedValueCheck_1.default({ userAgentId }, { path: 'syn-options' }, expected, options.join(',')));
    }
    extractTtlChecks() {
        const { userAgentId } = this.profile;
        const { operatingSystemName } = real_user_agents_1.default.extractMetaFromUserAgentId(userAgentId);
        const expectedValue = expectedTtlValues[operatingSystemName];
        const check = new ExpectedValueCheck_1.default({ userAgentId }, { path: 'time-to-live' }, expectedValue, this.profile.data.ttl);
        this.ttlChecks.push(check);
    }
    extractWindowSizeChecks() {
        const { userAgentId } = this.profile;
        const { operatingSystemName, operatingSystemVersion } = real_user_agents_1.default.extractMetaFromUserAgentId(userAgentId);
        let expectedValues = expectedWindowSizes[operatingSystemName];
        if (operatingSystemName === 'windows') {
            const windowsVersion = Number(operatingSystemVersion.split('-', 1)) >= 10 ? '10' : '7';
            expectedValues = expectedWindowSizes[operatingSystemName][windowsVersion];
        }
        if (!expectedValues) {
            console.log('WARN: No expected window sizes found', userAgentId);
        }
        const check = new ExpectedValuesCheck_1.default({ userAgentId }, { path: 'window-sizes' }, expectedValues, this.profile.data.windowSize);
        this.winChecks.push(check);
    }
}
exports.default = CheckGenerator;
const expectedTtlValues = {
    'mac-os': 64,
    linux: 64,
    windows: 128,
};
const expectedWindowSizes = {
    'mac-os': [65535],
    linux: [5840, 29200, 5720],
    windows: {
        7: [8192],
        10: [64240, 65535],
    },
};
// a SYN's TCP options in order, as tcpdump names them. Window scale and MSS vary with the machine and the network.
exports.expectedOptionOrders = {
    'mac-os': 'mss,nop,wscale,nop,nop,TS,sackOK,eol',
    linux: 'mss,sackOK,TS,nop,wscale',
    windows: 'mss,nop,wscale,nop,nop,sackOK',
};
//# sourceMappingURL=CheckGenerator.js.map