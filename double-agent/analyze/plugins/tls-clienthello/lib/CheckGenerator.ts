import StringCheck from '@double-agent/analyze/lib/checks/StringCheck';
import ITlsClienthelloProfile from '@double-agent/collect-tls-clienthello/interfaces/IProfile';
import IClientHello from '@double-agent/tls-server/interfaces/IClientHello';
import NumberCheck from '@double-agent/analyze/lib/checks/NumberCheck';
import BooleanCheck from '@double-agent/analyze/lib/checks/BooleanCheck';
import ArrayOrderIndexCheck from '@double-agent/analyze/lib/checks/ArrayOrderIndexCheck';
import * as extensionNames from '@double-agent/tls-server/spec/extensions.json';

export const extensionTypes: Set<string> = new Set();
export const usedExtensionTypes: Set<string> = new Set();

export default class CheckGenerator {
  public readonly checks = [];

  private readonly userAgentId: string;
  private readonly clientHello: IClientHello;
  private readonly connections: { extensions: number[] }[];
  private hasGrease = false;

  constructor(profile: ITlsClienthelloProfile) {
    this.userAgentId = profile.userAgentId;
    this.clientHello = profile.data.clientHello;
    this.connections = profile.data.connections ?? [];
    this.createVersionCheck();
    this.createCipherChecks();
    this.createExtensionChecks();
    this.createExtensionShuffleCheck();
    this.createCurveChecks();
    this.createPointFormatChecks();
    this.createSupportedVersionChecks();
    this.createSignatureAlgos();
    this.createAlpnChecks();
    this.createGreaseCheck();
  }

  private createVersionCheck() {
    const { userAgentId, clientHello } = this;
    const matches = clientHello.version.match(/^([^\s]+)\s\((.+)\)$/);
    const valueInt = Number(matches[1]);
    const valueStr = matches[2];
    this.checks.push(
      new NumberCheck({ userAgentId }, { path: 'clientHello.version' }, valueInt, valueStr),
    );
  }

  private createCipherChecks() {
    const { userAgentId, clientHello } = this;

    const path = 'clientHello.ciphers';
    const ciphers = clientHello.ciphers.map(cipher => {
      const matches = cipher.match(/^\{(.+)\}\s(.+)$/);
      const valueInt = parseInt(matches[1].replace(/0x/g, '').replace(', ', ''), 16);
      const valueStr = matches[2];
      return { valueInt, valueStr };
    });

    for (let i = 0; i < ciphers.length; i += 1) {
      const { valueInt, valueStr } = ciphers[i];
      if (this.isGreased(valueInt)) continue;
      this.checks.push(
        new NumberCheck({ userAgentId }, { path: 'clientHello.ciphers' }, valueInt, valueStr),
      );
      const preOrder = ciphers.slice(0, i).map(x => x.valueStr);
      const postOrder = ciphers.slice(i + 1).map(x => x.valueStr);
      this.checks.push(
        new ArrayOrderIndexCheck(
          { userAgentId },
          { path: `${path}.order:${ciphers[i].valueStr}` },
          [preOrder, postOrder],
        ),
      );
    }
  }

  // Chrome sends its extensions in a new random order on every connection (since Chrome 110), keeping only the GREASE
  // extensions in place (first and last). So the order of the rest isn't checked: which extensions are sent is.
  private createExtensionChecks() {
    const { userAgentId, clientHello } = this;
    if (!clientHello.extensions) return;

    const path = 'clientHello.extensions';
    const values = clientHello.extensions;
    const sentDecimals: number[] = [];
    const greasePositions: string[] = [];

    for (let i = 0; i < values.length; i += 1) {
      const value = values[i];
      if (this.isGreased(value.decimal)) {
        greasePositions.push(i === 0 ? 'first' : i === values.length - 1 ? 'last' : 'middle');
        continue;
      }
      const name = getExtensionName(value.decimal, value.type);
      extensionTypes.add(name);
      sentDecimals.push(value.decimal);
      this.checks.push(
        new NumberCheck({ userAgentId }, { path: `${path}.decimal` }, value.decimal, name),
      );
    }

    // one probe for the whole set, so an extension the reference doesn't send is flagged too
    const set = sentDecimals.sort((a, b) => a - b).join(',');
    this.checks.push(new StringCheck({ userAgentId }, { path: `${path}.set` }, set));
    this.checks.push(
      new StringCheck(
        { userAgentId },
        { path: `${path}.greasePositions` },
        greasePositions.join(',') || 'none',
      ),
    );
  }

  // Needs a profile with three or more connections (DoubleAgent loads the TLS page three times since Chrome 158).
  private createExtensionShuffleCheck() {
    const { userAgentId, connections } = this;
    if (connections.length < 3) return;

    const orders = connections.map(x => x.extensions.filter(decimal => !isGreaseValue(decimal)));
    // A resumed connection adds extensions (eg pre_shared_key): compare the ones every connection sent.
    const common = orders[0].filter(decimal => orders.every(order => order.includes(decimal)));
    const distinctOrders = new Set(
      orders.map(order => order.filter(decimal => common.includes(decimal)).join(',')),
    );
    const isShuffled = distinctOrders.size === orders.length;
    this.checks.push(
      new BooleanCheck({ userAgentId }, { path: 'clientHello.extensions.isShuffled' }, isShuffled),
    );
  }

  private createCurveChecks() {
    const { userAgentId, clientHello } = this;
    if (!clientHello.extensions) return;

    usedExtensionTypes.add('supported_groups');
    const path = 'clientHello.extensions.supported_groups';
    const extension = clientHello.extensions.find(x => x.type === 'supported_groups');
    const values: string[] = extension?.values || [];
    const valueNames = values.map(getListValueName);

    for (let i = 0; i < values.length; i += 1) {
      const value = values[i];
      const matches = value.match(/^([^\s]+).*\((\d+)\)/);
      const valueStr = matches[1];
      const valueInt = Number(matches[2]);
      if (this.isGreased(valueInt)) continue;
      this.checks.push(new NumberCheck({ userAgentId }, { path }, valueInt, valueStr));
      const preOrder = valueNames.slice(0, i);
      const postOrder = valueNames.slice(i + 1);
      this.checks.push(
        new ArrayOrderIndexCheck({ userAgentId }, { path: `${path}.order:${valueNames[i]}` }, [
          preOrder,
          postOrder,
        ]),
      );
    }
  }

  private createPointFormatChecks() {
    const { userAgentId, clientHello } = this;
    if (!clientHello.extensions) return;

    usedExtensionTypes.add('ec_point_formats');
    const path = 'clientHello.extensions.ec_point_formats';
    const extension = clientHello.extensions.find(x => x.type === 'ec_point_formats');
    const values: string[] = extension?.values || [];
    const valueNames = values.map(getListValueName);

    for (let i = 0; i < values.length; i += 1) {
      const value = values[i];
      const valueInt = Number(value.match(/\((\d+)\)/)[1]);
      if (this.isGreased(valueInt)) continue;
      this.checks.push(new StringCheck({ userAgentId }, { path }, value));
      const preOrder = valueNames.slice(0, i);
      const postOrder = valueNames.slice(i + 1);
      this.checks.push(
        new ArrayOrderIndexCheck({ userAgentId }, { path: `${path}.order:${valueNames[i]}` }, [
          preOrder,
          postOrder,
        ]),
      );
    }
  }

  private createSupportedVersionChecks() {
    const { userAgentId, clientHello } = this;
    if (!clientHello.extensions) return;

    usedExtensionTypes.add('supported_versions');
    const path = 'clientHello.extensions.supported_versions';
    const extension = clientHello.extensions.find(x => x.type === 'supported_versions');
    const values: string[] = extension?.values || [];
    const valueNames = values.map(getListValueName);

    for (let i = 0; i < values.length; i += 1) {
      const value = values[i];
      const valueInt = Number(value.match(/\((\d+)\)/)[1]);
      if (this.isGreased(valueInt)) continue;
      this.checks.push(new StringCheck({ userAgentId }, { path }, value));
      const preOrder = valueNames.slice(0, i);
      const postOrder = valueNames.slice(i + 1);
      this.checks.push(
        new ArrayOrderIndexCheck({ userAgentId }, { path: `${path}.order:${valueNames[i]}` }, [
          preOrder,
          postOrder,
        ]),
      );
    }
  }

  private createSignatureAlgos() {
    const { userAgentId, clientHello } = this;
    if (!clientHello.extensions) return;

    usedExtensionTypes.add('signature_algorithms');
    const path = 'clientHello.extensions.signature_algorithms';
    const extension = clientHello.extensions.find(x => x.type === 'signature_algorithms');
    const values: string[] = extension?.values || [];
    const valueNames = values.map(getListValueName);

    for (let i = 0; i < values.length; i += 1) {
      const value = values[i];
      const valueInt = Number(value.split('(').pop().replace(')', ''));
      if (this.isGreased(valueInt)) continue;
      this.checks.push(new StringCheck({ userAgentId }, { path }, value));
      const preOrder = valueNames.slice(0, i);
      const postOrder = valueNames.slice(i + 1);
      this.checks.push(
        new ArrayOrderIndexCheck({ userAgentId }, { path: `${path}.order:${valueNames[i]}` }, [
          preOrder,
          postOrder,
        ]),
      );
    }
  }

  private createAlpnChecks() {
    const { userAgentId, clientHello } = this;
    if (!clientHello.extensions) return;

    usedExtensionTypes.add('application_layer_protocol_negotiation');
    const path = 'clientHello.extensions.application_layer_protocol_negotiation';
    const extension = clientHello.extensions.find(
      x => x.type === 'application_layer_protocol_negotiation',
    );
    const values: string[] = extension?.values || [];

    for (let i = 0; i < values.length; i += 1) {
      const value = values[i];
      this.checks.push(new StringCheck({ userAgentId }, { path }, value));
      const preOrder = values.slice(0, i);
      const postOrder = values.slice(i + 1);
      this.checks.push(
        new ArrayOrderIndexCheck({ userAgentId }, { path: `${path}.order:${values[i]}` }, [
          preOrder,
          postOrder,
        ]),
      );
    }
  }

  private createGreaseCheck() {
    const { userAgentId, hasGrease } = this;

    const path = 'clientHello.isGreased';
    this.checks.push(new BooleanCheck({ userAgentId }, { path }, hasGrease));
  }

  private isGreased(num: number) {
    const hasGrease = isGreaseValue(num);
    if (hasGrease) this.hasGrease = true;
    return hasGrease;
  }
}

const greaseCiphers = [
  0x0a0a, 0x1a1a, 0x2a2a, 0x3a3a, 0x4a4a, 0x5a5a, 0x6a6a, 0x7a7a, 0x8a8a, 0x9a9a, 0xaaaa, 0xbaba,
  0xcaca, 0xdada, 0xeaea, 0xfafa,
];

function isGreaseValue(num: number): boolean {
  return greaseCiphers.includes(num);
}

/**
 * The extension's name. Profiles store the name OpenSSL printed, or UNKNOWN for code points it doesn't know (ECH,
 * ALPS and trust_anchors in profiles collected before they were added to the table).
 */
export function getExtensionName(decimal: number, storedType: string): string {
  if (storedType && storedType !== 'UNKNOWN') return storedType;
  return (extensionNames as Record<string, string>)[String(decimal)] ?? 'UNKNOWN';
}

/**
 * The name of a value in a list such as "secp256r1 (P-256) (23)" or "UNKNOWN (0xaaaa)". GREASE values are all named
 * GREASE: OpenSSL prints the ones in signature_algorithms as UNKNOWN, and profiles collected before the parser named
 * them say so.
 */
function getListValueName(value: string): string {
  const code = Number(value.split('(').pop().replace(')', ''));
  if (isGreaseValue(code)) return 'GREASE';
  return value.split('(').shift().trim();
}
