import { execFileSync } from 'node:child_process';
import { BrowserUtils } from '@stag-org/unblocked-agent-testing/index';
import Browser from '../lib/Browser';
import VirtualDisplay from '../lib/VirtualDisplay';

test('process exit reaches the display even behind a pending shutdown callback', () => {
  // Isolate exit listeners in a child Node process. No display server is launched.
  const script = `
  const {EventEmitter}=require('node:events');
  const child=new EventEmitter();
  child.stderr=new EventEmitter();
  child.stdio=[null,null,child.stderr,new EventEmitter()];
  child.pid=123;
  child.exitCode=null;
  child.signalCode=null;
  child.kill=signal=>{require('node:fs').writeSync(1,'stop:'+signal+'\\n');child.signalCode=signal;};
  require('node:child_process').spawn=()=>{
   queueMicrotask(()=>child.stdio[3].emit('data','777\\n'));
   return child;
  };
  const Shutdown=require('@stag-org/commons/lib/ShutdownHandler').default;
  Shutdown.register(()=>new Promise(()=>{}));
  const Display=require('../lib/VirtualDisplay').default;
  Display.assertSupported=async()=>{};
  Display.findXvfb=async()=>'fixture';
  Display.acquire().then(()=>process.exit(0));
 `;
  const output = execFileSync(process.execPath, ['-e', script], {
    cwd: __dirname,
    encoding: 'utf8',
    timeout: 10000,
  });
  expect(output.match(/stop:SIGKILL/g)).toEqual(['stop:SIGKILL']);
});

test('only virtual mode drops inherited Wayland settings', async () => {
  const acquire = vi
    .spyOn(VirtualDisplay, 'acquire')
    .mockResolvedValue({ display: ':777' } as VirtualDisplay);
  const env = {
    WAYLAND_DISPLAY: 'wayland-1',
    WAYLAND_SOCKET: '42',
    XDG_SESSION_TYPE: 'wayland',
    DISPLAY: ':0',
    LANG: 'en',
  };
  try {
    const engine = { ...BrowserUtils.defaultBrowserEngine, launchArguments: [], env };
    const virtual = new Browser(engine, undefined, { displayMode: 'virtual' });
    const display = await (virtual as any).getProcessEnv();
    expect(display.DISPLAY).toBe(':777');
    expect(display.WAYLAND_DISPLAY).toBeUndefined();
    expect(display.WAYLAND_SOCKET).toBeUndefined();
    expect(display.XDG_SESSION_TYPE).toBe('x11');
    expect(display.LANG).toBe('en');
    const headed = new Browser({ ...engine, launchArguments: [] }, undefined, {
      displayMode: 'headed',
    });
    expect(await (headed as any).getProcessEnv()).toMatchObject(env);
    expect(env.WAYLAND_DISPLAY).toBe('wayland-1');
  } finally {
    acquire.mockRestore();
  }
});
