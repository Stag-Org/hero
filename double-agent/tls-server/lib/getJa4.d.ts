import { IClientHelloFields } from '../interfaces/IClientHello';
/**
 * JA4, the ClientHello fingerprint most bot-detection vendors log (FoxIO, https://github.com/FoxIO-LLC/ja4, see
 * technical_details/JA4.md), for a ClientHello sent over TCP. Unlike JA3 it sorts ciphers and extensions, so Chrome's
 * shuffled extension order gives the same value on every connection. GREASE values are left out everywhere.
 */
export default function getJa4(fields: IClientHelloFields): string;
