import * as Path from 'path';
import { Worker } from 'worker_threads';

const trackPath = Path.resolve(__dirname, '../plugins/tcp/lib/trackRemoteTcpVars.js');
const serverPort = 4430;

// pcap is a native module that does not build on Windows, where the TCP plugin cannot capture. Anywhere else a
// missing pcap is a broken install, so the tests still run and fail.
const pcapTest = (() => {
  if (process.platform !== 'win32') return test;
  try {
    require.resolve('pcap', { paths: [Path.dirname(trackPath)] });
    return test;
  } catch {
    return test.skip;
  }
})();

// Runs the TCP plugin's pcap capture in a worker, with a stand-in for the pcap session that emits the given frames,
// so a frame that never finishes decoding can be stopped.
const workerCode = `
const { parentPort, workerData } = require('worker_threads');
const { EventEmitter } = require('events');
const childProcess = require('child_process');
// no tcpdump: the plugin uses pcap
childProcess.spawnSync = () => ({ error: new Error('tcpdump is not used here') });

const sessions = [];
class PcapSession extends EventEmitter {
  constructor() { super(); sessions.push(this); }
  close() {}
}
class TCPTracker extends EventEmitter {
  track_packet() {}
}
const paths = { paths: [workerData.libDir] };
const pcapPath = require.resolve('pcap', paths);
const { decode } = require(require.resolve('pcap/decode', paths));
require.cache[pcapPath] = { id: pcapPath, filename: pcapPath, loaded: true, exports: { decode, PcapSession, TCPTracker } };

const tracker = require(workerData.trackPath).default(workerData.serverPort);
const errors = [];
for (const frame of workerData.frames) {
  const header = Buffer.alloc(16);
  header.writeUInt32LE(frame.length, 8);
  header.writeUInt32LE(frame.length, 12);
  try {
    sessions[0].emit('packet', { buf: Buffer.from(frame), header, link_type: 'LINKTYPE_ETHERNET' });
  } catch (error) {
    errors.push(error.message);
  }
}
Promise.all(workerData.sources.map(x => tracker.getPacket(x))).then(packets => {
  tracker.stop();
  parentPort.postMessage({ errors, packets });
});
`;

// The same, with a clock the test moves and timers cut to 20ms, to check what the capture keeps.
const tableWorkerCode = `
const { parentPort, workerData } = require('worker_threads');
const { EventEmitter } = require('events');
const childProcess = require('child_process');
childProcess.spawnSync = () => ({ error: new Error('tcpdump is not used here') });
let now = Date.now();
Date.now = () => now;
const realSetTimeout = setTimeout;
global.setTimeout = (fn, ms, ...args) => realSetTimeout(fn, Math.min(ms, 20), ...args);
// the emitters the capture waits on
const waitEmitters = new Set();
const once = EventEmitter.prototype.once;
EventEmitter.prototype.once = function (...args) {
  waitEmitters.add(this);
  return once.apply(this, args);
};

const sessions = [];
class PcapSession extends EventEmitter {
  constructor() { super(); sessions.push(this); }
  close() {}
}
const paths = { paths: [workerData.libDir] };
const pcapPath = require.resolve('pcap', paths);
const { decode } = require(require.resolve('pcap/decode', paths));
require.cache[pcapPath] = { id: pcapPath, filename: pcapPath, loaded: true, exports: { decode, PcapSession, TCPTracker: EventEmitter } };
const tracker = require(workerData.trackPath).default(workerData.serverPort);

// a SYN from 10.<a>.<b>.<c>:<port>
function send(a, b, c, port) {
  const frame = Buffer.from(workerData.template);
  frame.set([10, a, b, c], 14 + 12);
  frame.writeUInt16BE(port, 14 + 20);
  const header = Buffer.alloc(16);
  header.writeUInt32LE(frame.length, 8);
  sessions[0].emit('packet', { buf: frame, header, link_type: 'LINKTYPE_ETHERNET' });
}

(async () => {
  const result = {};
  result.missing = await tracker.getPacket('10.9.9.9:1');
  result.listenersLeft = [...waitEmitters].reduce((sum, x) => sum + x.listenerCount('10.9.9.9:1'), 0);

  send(1, 2, 3, 1000);
  now += 61e3;
  send(1, 2, 3, 1001);
  result.expired = await tracker.getPacket('10.1.2.3:1000');
  result.fresh = await tracker.getPacket('10.1.2.3:1001');

  for (let i = 0; i < 25000; i += 1) send(2, i >> 8, i & 255, 2000);
  result.oldest = await tracker.getPacket('10.2.0.0:2000');
  result.newest = await tracker.getPacket('10.2.97.167:2000');
  tracker.stop();
  parentPort.postMessage(result);
})();
`;

// The tcpdump capture, on a machine and with a clock the test sets; `lines` are what tcpdump prints.
const tcpdumpWorkerCode = `
const { parentPort, workerData } = require('worker_threads');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const os = require('os');
const childProcess = require('child_process');
os.platform = () => workerData.platform;
os.networkInterfaces = () => ({
  lo: [{ family: 'IPv4', internal: true }],
  eth0: [{ family: 'IPv4', internal: false }],
});
process.env.TCP_NETWORK_DEVICE = workerData.device;
let now = Date.now();
Date.now = () => now;
const realSetTimeout = setTimeout;
global.setTimeout = (fn, ms, ...args) => realSetTimeout(fn, Math.min(ms, 20), ...args);
const child = Object.assign(new EventEmitter(), {
  stdout: new PassThrough(),
  stderr: new PassThrough(),
  kill() {},
});
let args;
childProcess.spawnSync = () => ({});
childProcess.spawn = (_command, spawnArgs) => {
  args = spawnArgs;
  return child;
};
const tracker = require(workerData.trackPath).default(workerData.serverPort);

(async () => {
  const packets = [];
  for (const { lines, afterMs, source } of workerData.steps ?? []) {
    now += afterMs;
    for (const line of lines) child.stdout.write(line + String.fromCharCode(10));
    await new Promise(resolve => realSetTimeout(resolve, 20));
    packets.push(await tracker.getPacket(source));
  }
  parentPort.postMessage({ device: args[args.indexOf('-i') + 1], packets });
})();
`;

test('captures on every interface on Linux unless a device is set', async () => {
  const deviceFor = async (platform: string, device: string): Promise<string> =>
    (await runInWorker(tcpdumpWorkerCode, { platform, device })).device;
  // .env.defaults has lo0
  expect(await deviceFor('linux', 'lo0')).toBe('any');
  expect(await deviceFor('linux', 'ens5')).toBe('ens5');
  expect(await deviceFor('darwin', 'lo0')).toBe('lo0');
});

test('a reused address and port gets the new connection, not the expired one', async () => {
  const source = '203.0.113.5:40000';
  const syn = (ttl: number, windowSize: number): string[] => [
    `01:21:04.244561 IP (tos 0x0, ttl ${ttl}, id 1, offset 0, flags [DF], proto TCP (6), length 60)`,
    `    203.0.113.5.40000 > 10.0.0.5.4430: Flags [S], cksum 0x1, seq 1, win ${windowSize}, options [mss 1460], length 0`,
  ];
  const { packets } = await runInWorker(tcpdumpWorkerCode, {
    platform: 'darwin',
    device: 'lo0',
    steps: [
      { afterMs: 0, lines: syn(64, 65535), source },
      // a SYN sent again doesn't replace the first
      { afterMs: 1e3, lines: syn(64, 1024), source },
      { afterMs: 61e3, lines: [], source },
      { afterMs: 1e3, lines: syn(128, 64240), source },
    ],
  });
  expect(packets.map((x: any) => x && [x.ttl, x.windowSize])).toEqual([
    [64, 65535],
    [64, 65535],
    null,
    [128, 64240],
  ]);
});

pcapTest('records a SYN with TCP options the pcap decoder does not know', async () => {
  const frame = synFrame({
    // MSS, then kinds 30 (multipath TCP) and 34 (TCP Fast Open)
    options: [2, 4, 0x05, 0xb4, 30, 4, 0x00, 0x81, 34, 2],
  });
  const result = await capture([frame], ['10.1.2.3:51000']);
  expect(result.errors).toEqual([]);
  expect(result.packets).toEqual([{ ttl: 64, windowSize: 64240 }]);
});

pcapTest('records a SYN with an option of length 0', async () => {
  const result = await capture([synFrame({ options: [254, 0, 0, 0] })], ['10.1.2.3:51000']);
  expect(result.errors).toEqual([]);
  expect(result.packets).toEqual([{ ttl: 64, windowSize: 64240 }]);
});

pcapTest('skips cut-off and malformed frames', async () => {
  const frame = synFrame({ options: [2, 4, 0x05, 0xb4, 8, 10, 0, 0, 0, 1, 0, 0, 0, 0] });
  const frames: Buffer[] = [];
  for (let length = 0; length < frame.length; length += 1) frames.push(frame.subarray(0, length));
  // a timestamp option cut off by the header length
  const cut = Buffer.from(frame);
  cut[14 + 20 + 12] = 6 << 4;
  frames.push(cut);
  let seed = 7;
  for (let i = 0; i < 300; i += 1) {
    const noise = Buffer.from(frame);
    for (let j = 0; j < 6; j += 1) {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      noise[14 + (seed % (noise.length - 14))] = seed >> 8;
    }
    frames.push(noise);
  }
  const result = await capture(frames, []);
  expect(result.errors).toEqual([]);
});

pcapTest('keeps a bounded number of recent SYNs, and no listener for a SYN that never came', async () => {
  const result = await runInWorker(tableWorkerCode, {
    template: synFrame({ options: [2, 4, 0x05, 0xb4] }),
  });
  expect(result).toEqual({
    missing: null,
    listenersLeft: 0,
    expired: null,
    fresh: { ttl: 64, windowSize: 64240 },
    oldest: null,
    newest: { ttl: 64, windowSize: 64240 },
  });
});

function capture(
  frames: Buffer[],
  sources: string[],
): Promise<{ errors: string[]; packets: { ttl: number; windowSize: number }[] }> {
  return runInWorker(workerCode, { frames, sources });
}

function runInWorker(code: string, data: object): Promise<any> {
  const worker = new Worker(code, {
    eval: true,
    workerData: { ...data, trackPath, libDir: Path.dirname(trackPath), serverPort },
  });
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      void worker.terminate();
      reject(new Error('The capture did not finish reading the frames'));
    }, 15e3);
    worker.once('message', result => {
      clearTimeout(timeout);
      void worker.terminate();
      resolve(result);
    });
    worker.once('error', error => {
      clearTimeout(timeout);
      reject(error);
    });
  });
}

// An Ethernet frame with an IPv4 TCP SYN from 10.1.2.3:51000
function synFrame({ options }: { options: number[] }): Buffer {
  const padded = [...options];
  while (padded.length % 4) padded.push(0);
  const tcp = Buffer.alloc(20 + padded.length);
  tcp.writeUInt16BE(51000, 0);
  tcp.writeUInt16BE(serverPort, 2);
  tcp.writeUInt32BE(1, 4);
  tcp[12] = (tcp.length / 4) << 4;
  tcp[13] = 0x02;
  tcp.writeUInt16BE(64240, 14);
  Buffer.from(padded).copy(tcp, 20);

  const ip = Buffer.alloc(20);
  ip[0] = 0x45;
  ip.writeUInt16BE(20 + tcp.length, 2);
  ip[8] = 64;
  ip[9] = 6;
  Buffer.from([10, 1, 2, 3]).copy(ip, 12);
  Buffer.from([127, 0, 0, 1]).copy(ip, 16);

  const ethernet = Buffer.alloc(14);
  ethernet.writeUInt16BE(0x0800, 12);
  return Buffer.concat([ethernet, ip, tcp]);
}
