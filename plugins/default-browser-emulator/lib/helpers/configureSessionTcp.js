"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = configureSessionTcp;
const getTcpSettingsForOs_1 = __importDefault(require("../utils/getTcpSettingsForOs"));
function configureSessionTcp(emulationProfile, settings) {
    const { operatingSystemCleanName, operatingSystemVersion } = emulationProfile.userAgentOption;
    const tcpSettings = (0, getTcpSettingsForOs_1.default)(operatingSystemCleanName, operatingSystemVersion);
    if (tcpSettings) {
        settings.tcpTtl = tcpSettings.ttl;
        settings.tcpWindowSize = tcpSettings.windowSize;
    }
}
//# sourceMappingURL=configureSessionTcp.js.map