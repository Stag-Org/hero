"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = configureSessionDns;
function configureSessionDns(emulationProfile, settings) {
    const provider = emulationProfile.dnsOverTlsProvider;
    if (!provider)
        return;
    const { host, servername, port } = provider;
    settings.dnsOverTlsConnection = { host, servername, port: port ?? 853 };
}
//# sourceMappingURL=configureSessionDns.js.map