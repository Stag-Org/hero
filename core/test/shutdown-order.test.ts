import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import ShutdownHandler from '@stag-org/commons/lib/ShutdownHandler';
import Core from '../index';

test('each restart applies the signal option without duplicate callbacks', async () => {
  const initial = ShutdownHandler.disableSignals;
  try {
    const values: boolean[] = [];
    for (const shouldShutdownOnSignals of [false, true, false]) {
      await Core.start({ shouldShutdownOnSignals });
      values.push(ShutdownHandler.disableSignals);
      expect(
        (ShutdownHandler as any).onShutdownFns.filter((entry: any) => entry.fn === Core.shutdown),
      ).toHaveLength(1);
      await Core.shutdown();
    }
    expect(values).toEqual([true, false, true]);
  } finally {
    await Core.shutdown();
    ShutdownHandler.disableSignals = initial;
  }
});
test('CLI removes its registration and closes its listener before Core shutdown', () => {
  const probe = `
 const {default:Core,CoreServer}=require('./index.js');
 const Shutdown=require('@stag-org/commons/lib/ShutdownHandler').default;
 const Hosts=require('@stag-org/commons/config/hosts').default;
 const steps=[];
 let current;
 Object.defineProperty(Hosts,'global',{get:()=>({
 setVersionHost:(_version,host,authToken)=>{
 if(!host)steps.push('unregister');
 current={authToken};
 },
 getVersionHostConfig:()=>current
 })});
 Core.start=async()=>{
 Core.registerSignals(true);
 return {};
 };
 Core.onShutdown=()=>steps.push('core');
 CoreServer.prototype.listen=async()=> '127.0.0.1:0';
 CoreServer.prototype.close=async()=>{steps.push('server')};
 process.argv=[process.execPath,'hero-core','start'];
 require('./bin/hero-core.js');
 setImmediate(async()=>{
 await Shutdown.run();
 console.log(JSON.stringify(steps));
 });
 `;
  const log = execFileSync(process.execPath, ['-e', probe], {
    cwd: resolve(__dirname, '..'),
    encoding: 'utf8',
    timeout: 10000,
  });
  expect(log.trim().split('\n').at(-1)).toEqual(JSON.stringify(['unregister', 'server', 'core']));
});
