"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const unblocked_agent_1 = require("@stag-org/unblocked-agent");
async function run() {
    const agent = new unblocked_agent_1.Agent();
    try {
        const page = await agent.newPage();
        await page.goto('https://example.org/');
        await page.waitForLoad('PaintingStable');
        console.log('\n-- PRINTING location.href ---------');
        console.log(page.mainFrame.url);
        const outerHTML = await page.mainFrame.outerHTML();
        console.log('-- PRINTING outerHTML ---------------');
        console.log(outerHTML);
        const title = await page.evaluate('document.title', {
            isolateFromWebPageEnvironment: true,
        });
        const intro = await page.evaluate(`document.querySelector('p').textContent`, {
            isolateFromWebPageEnvironment: true,
        });
        console.log('-------------------------------------');
        console.log('Title + intro from https://example.org', { title, intro });
    }
    finally {
        await agent.close();
    }
}
run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
//# sourceMappingURL=example.org.js.map