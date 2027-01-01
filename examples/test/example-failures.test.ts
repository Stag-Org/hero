import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

// Run the actual compiled example with a local stand-in. No Core or website is required.
function invoke(file: string, failure: string) {
  const script = `
   const path = require.resolve('@stag-org/hero');
   class Hero {
     constructor(){if(process.argv[1]==='startup')throw new Error('startup failed')}
     async goto(){throw new Error('navigation failed')}
     async close(){console.log('closed')}
   }
   require.cache[path]={exports:Hero,loaded:true};
   require(process.argv[2]);
 `;
  return spawnSync(process.execPath, ['-e', script, failure, join(__dirname, '..', file)], {
    cwd: __dirname,
    encoding: 'utf8',
    timeout: 5000,
  });
}
describe.each(['example.org.js', 'news.ycombinator.com.js'])('%s', file => {
  test('startup failure exits unsuccessfully', () => {
    const child = invoke(file, 'startup');
    expect(child.status).toBe(1);
    expect(child.stderr).toContain('startup failed');
  });
  test('navigation failure closes the browser and exits unsuccessfully', () => {
    const child = invoke(file, 'navigation');
    expect(child.status).toBe(1);
    expect(child.stderr).toContain('navigation failed');
    expect(child.stdout.trim()).toBe('closed');
  });
});
