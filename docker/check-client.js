"use strict";
/** biome-ignore-all lint/correctness/noUndeclaredDependencies: runs in the Docker image, which installs the Hero packages it loads */
/** biome-ignore-all lint/suspicious/noConsole: a command-line script: the console is its output */
// The client docker/check-service.sh runs against a Hero Core service: it finds Core through HERO_CORE_HOST and
// HERO_CORE_AUTH_TOKEN, opens a page it serves itself (so the check needs no internet), and reads it.
//
//   CHECK_PAGE_HOST  this machine's name, as Core's Chrome reaches it
//   CHECK_HOLD=1     keep the session open after reading the page, until the server goes away
const http = require('node:http');
const { default: Hero } = require('@stag-org/hero');
const title = 'Hero Core service check';
async function main() {
    const page = http.createServer((_, res) => {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end(`<!doctype html><title>${title}</title><h1>It works</h1>`);
    });
    await new Promise(resolve => page.listen(8080, '0.0.0.0', resolve));
    const hero = new Hero({ displayMode: 'virtual' });
    await hero.goto(`http://${process.env.CHECK_PAGE_HOST}:8080/`);
    const read = {
        title: await hero.document.title,
        heading: await hero.document.querySelector('h1').textContent,
    };
    if (read.title !== title || read.heading !== 'It works') {
        throw new Error(`Read the wrong page: ${JSON.stringify(read)}`);
    }
    console.log('page-read');
    if (process.env.CHECK_HOLD === '1') {
        setInterval(() => { }, 60e3);
        return;
    }
    await hero.close();
    process.exit(0);
}
main().catch(error => {
    console.error(error);
    process.exit(1);
});
//# sourceMappingURL=check-client.js.map