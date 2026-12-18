"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.usedExtensionTypes = exports.extensionTypes = void 0;
exports.getClientHelloFields = getClientHelloFields;
const StringCheck_1 = require("@double-agent/analyze/lib/checks/StringCheck");
const NumberCheck_1 = require("@double-agent/analyze/lib/checks/NumberCheck");
const BooleanCheck_1 = require("@double-agent/analyze/lib/checks/BooleanCheck");
const ArrayOrderIndexCheck_1 = require("@double-agent/analyze/lib/checks/ArrayOrderIndexCheck");
const grease_1 = require("@double-agent/tls-server/lib/grease");
const parseClientHello_1 = require("@double-agent/tls-server/lib/parseClientHello");
exports.extensionTypes = new Set();
exports.usedExtensionTypes = new Set();
/**
 * Checks of a ClientHello. Values are compared as numbers and named from DoubleAgent's own tables, so profiles read
 * from the raw ClientHello bytes compare the same as older ones, which were parsed from OpenSSL's trace (see
 * getClientHelloFields). Checks of what only the raw bytes show (JA4, key shares, ALPS, ECH, certificate compression)
 * are made only for profiles that have them.
 */
class CheckGenerator {
    constructor(profile) {
        this.checks = [];
        this.hasGrease = false;
        this.userAgentId = profile.userAgentId;
        this.clientHello = profile.data.clientHello;
        this.fields = getClientHelloFields(this.clientHello);
        this.isFromRawBytes = !!this.clientHello.fields;
        this.connections = profile.data.connections ?? [];
        this.createVersionCheck();
        this.createCipherChecks();
        this.createExtensionChecks();
        this.createExtensionShuffleCheck();
        this.createListChecks('supported_groups', this.fields.supportedGroups, parseClientHello_1.groupName);
        this.createListChecks('ec_point_formats', this.fields.ecPointFormats, parseClientHello_1.pointFormatName);
        this.createListChecks('supported_versions', this.fields.supportedVersions, parseClientHello_1.versionName);
        this.createListChecks('signature_algorithms', this.fields.signatureAlgorithms, parseClientHello_1.signatureSchemeName);
        this.createAlpnChecks();
        this.createGreaseCheck();
        if (this.isFromRawBytes) {
            this.createJa4Check();
            this.createExtensionContentChecks();
        }
    }
    createVersionCheck() {
        const { userAgentId, fields } = this;
        const version = fields.legacyVersion;
        this.checks.push(new NumberCheck_1.default({ userAgentId }, { path: 'clientHello.version' }, version, (0, parseClientHello_1.versionName)(version)));
    }
    createCipherChecks() {
        const { userAgentId, fields } = this;
        const path = 'clientHello.ciphers';
        const names = fields.ciphers.map(parseClientHello_1.cipherName);
        for (let i = 0; i < fields.ciphers.length; i += 1) {
            if (this.isGreased(fields.ciphers[i]))
                continue;
            this.checks.push(new NumberCheck_1.default({ userAgentId }, { path }, fields.ciphers[i], names[i]));
            this.checks.push(new ArrayOrderIndexCheck_1.default({ userAgentId }, { path: `${path}.order:${names[i]}` }, [
                names.slice(0, i),
                names.slice(i + 1),
            ]));
        }
    }
    // Chrome sends its extensions in a new random order on every connection (since Chrome 110), keeping only the GREASE
    // extensions in place (first and last). So the order of the rest isn't checked: which extensions are sent is.
    createExtensionChecks() {
        const { userAgentId, fields } = this;
        if (!fields.extensions.length)
            return;
        const path = 'clientHello.extensions';
        const values = fields.extensions.map(x => x.decimal);
        const sentDecimals = [];
        const greasePositions = [];
        for (let i = 0; i < values.length; i += 1) {
            const decimal = values[i];
            if (this.isGreased(decimal)) {
                greasePositions.push(i === 0 ? 'first' : i === values.length - 1 ? 'last' : 'middle');
                continue;
            }
            const name = (0, parseClientHello_1.extensionName)(decimal);
            exports.extensionTypes.add(name);
            sentDecimals.push(decimal);
            this.checks.push(new NumberCheck_1.default({ userAgentId }, { path: `${path}.decimal` }, decimal, name));
        }
        // one probe for the whole set, so an extension the reference doesn't send is flagged too
        const set = sentDecimals.sort((a, b) => a - b).join(',');
        this.checks.push(new StringCheck_1.default({ userAgentId }, { path: `${path}.set` }, set));
        this.checks.push(new StringCheck_1.default({ userAgentId }, { path: `${path}.greasePositions` }, greasePositions.join(',') || 'none'));
    }
    // Needs a profile with three or more connections (DoubleAgent loads the TLS page three times since Chrome 158).
    createExtensionShuffleCheck() {
        const { userAgentId, connections } = this;
        if (connections.length < 3)
            return;
        const orders = connections.map(x => x.extensions.filter(decimal => !(0, grease_1.isGreaseValue)(decimal)));
        // A resumed connection adds extensions (eg pre_shared_key): compare the ones every connection sent.
        const common = orders[0].filter(decimal => orders.every(order => order.includes(decimal)));
        const distinctOrders = new Set(orders.map(order => order.filter(decimal => common.includes(decimal)).join(',')));
        const isShuffled = distinctOrders.size === orders.length;
        this.checks.push(new BooleanCheck_1.default({ userAgentId }, { path: 'clientHello.extensions.isShuffled' }, isShuffled));
    }
    // a check of each value, and of its place in the list
    createListChecks(extension, values, nameOf) {
        const { userAgentId } = this;
        if (!this.fields.extensions.length)
            return;
        exports.usedExtensionTypes.add(extension);
        const path = `clientHello.extensions.${extension}`;
        const names = values.map(nameOf);
        for (let i = 0; i < values.length; i += 1) {
            if (this.isGreased(values[i]))
                continue;
            this.checks.push(new NumberCheck_1.default({ userAgentId }, { path }, values[i], names[i]));
            this.checks.push(new ArrayOrderIndexCheck_1.default({ userAgentId }, { path: `${path}.order:${names[i]}` }, [
                names.slice(0, i),
                names.slice(i + 1),
            ]));
        }
    }
    createAlpnChecks() {
        const { userAgentId, fields } = this;
        if (!fields.extensions.length)
            return;
        exports.usedExtensionTypes.add('application_layer_protocol_negotiation');
        const path = 'clientHello.extensions.application_layer_protocol_negotiation';
        const values = fields.alpn;
        for (let i = 0; i < values.length; i += 1) {
            const value = values[i];
            this.checks.push(new StringCheck_1.default({ userAgentId }, { path }, value));
            this.checks.push(new ArrayOrderIndexCheck_1.default({ userAgentId }, { path: `${path}.order:${value}` }, [
                values.slice(0, i),
                values.slice(i + 1),
            ]));
        }
    }
    createGreaseCheck() {
        const { userAgentId, hasGrease } = this;
        const path = 'clientHello.isGreased';
        this.checks.push(new BooleanCheck_1.default({ userAgentId }, { path }, hasGrease));
    }
    // JA4 sorts ciphers and extensions, so it's the same on every fresh connection. A resumed one (with pre_shared_key)
    // has its own, so only the first connection's is checked.
    createJa4Check() {
        const { userAgentId, clientHello } = this;
        if (!clientHello.ja4)
            return;
        this.checks.push(new StringCheck_1.default({ userAgentId }, { path: 'clientHello.ja4' }, clientHello.ja4));
    }
    createExtensionContentChecks() {
        const { userAgentId, fields } = this;
        const path = 'clientHello.extensions';
        if (fields.extensions.some(x => x.decimal === 51)) {
            // the group of each key share and the size of its key, eg "GREASE:1,X25519MLKEM768:1216,ecdh_x25519:32"
            const keyShares = fields.keyShares.map(x => `${(0, parseClientHello_1.groupName)(x.group)}:${x.length}`).join(',');
            this.checks.push(new StringCheck_1.default({ userAgentId }, { path: `${path}.key_share` }, keyShares || 'none'));
        }
        for (const { decimal, protocols } of fields.applicationSettings) {
            this.checks.push(new StringCheck_1.default({ userAgentId }, { path: `${path}.${(0, parseClientHello_1.extensionName)(decimal)}.protocols` }, protocols.join(',')));
        }
        if (fields.extensions.some(x => x.decimal === 27)) {
            this.checks.push(new StringCheck_1.default({ userAgentId }, { path: `${path}.compress_certificate` }, fields.certificateCompression.join(',')));
        }
        if (fields.extensions.some(x => x.decimal === 45)) {
            this.checks.push(new StringCheck_1.default({ userAgentId }, { path: `${path}.psk_key_exchange_modes` }, fields.pskKeyExchangeModes.join(',')));
        }
        const ech = fields.encryptedClientHello;
        if (ech) {
            // Chrome sends an outer ECH extension with a random payload to servers that have no ECH config
            this.checks.push(new StringCheck_1.default({ userAgentId }, { path: `${path}.encrypted_client_hello` }, `type=${ech.type} kdf=${ech.kdf} aead=${ech.aead} enc=${ech.encLength}`));
            // The payload length is random, but always a multiple of 32 plus the AEAD tag (16 bytes for AES-GCM and
            // ChaCha20-Poly1305), so the remainder is the same on every connection.
            if (ech.payloadLength !== undefined) {
                this.checks.push(new NumberCheck_1.default({ userAgentId }, { path: `${path}.encrypted_client_hello.payloadLengthMod32` }, ech.payloadLength % 32));
            }
        }
    }
    isGreased(num) {
        const hasGrease = (0, grease_1.isGreaseValue)(num);
        if (hasGrease)
            this.hasGrease = true;
        return hasGrease;
    }
}
exports.default = CheckGenerator;
/**
 * A ClientHello's values as numbers. Profiles read from the raw bytes have them; older ones, parsed from OpenSSL's
 * trace, have only OpenSSL's text, such as "{0x13, 0x01} TLS_AES_128_GCM_SHA256" or "secp256r1 (P-256) (23)", which
 * carries the number too.
 */
function getClientHelloFields(clientHello) {
    if (clientHello.fields)
        return clientHello.fields;
    const extensions = clientHello.extensions ?? [];
    const valuesOf = (type) => extensions.find(x => x.type === type)?.values ?? [];
    const lastNumber = (value) => {
        const code = value.split('(').pop().replace(')', '').trim();
        return code.startsWith('0x') ? parseInt(code, 16) : Number(code);
    };
    return {
        legacyVersion: parseInt(clientHello.version.split(' ')[0], 16),
        sessionIdLength: 0,
        ciphers: clientHello.ciphers.map(cipher => parseInt(cipher
            .match(/^\{(.+)\}/)[1]
            .replace(/0x/g, '')
            .replace(', ', ''), 16)),
        compressionMethods: [],
        extensions: extensions.map(x => ({ decimal: x.decimal, length: undefined })),
        hasServerName: extensions.some(x => x.decimal === 0),
        supportedGroups: valuesOf('supported_groups').map(lastNumber),
        ecPointFormats: valuesOf('ec_point_formats').map(lastNumber),
        signatureAlgorithms: valuesOf('signature_algorithms').map(lastNumber),
        supportedVersions: valuesOf('supported_versions').map(lastNumber),
        alpn: valuesOf('application_layer_protocol_negotiation'),
        keyShares: [],
        pskKeyExchangeModes: [],
        certificateCompression: [],
        applicationSettings: [],
    };
}
//# sourceMappingURL=CheckGenerator.js.map