"use strict";
// NOTE: start a Hero Core on this machine first (`pnpm exec hero-core start`, from
// @stag-org/hero-core): new Hero() then finds it with no options. Or import Hero from
// @stag-org/hero-playground to run Core in this process.
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const p_queue_1 = __importDefault(require("p-queue"));
const hero_1 = __importDefault(require("@stag-org/hero"));
(async () => {
    let cost = '0';
    async function getDatasetCost({ name, href }) {
        if (!href.startsWith('http'))
            href = `https://ulixee.org${href}`;
        const hero = new hero_1.default();
        console.log(href);
        await hero.goto(href);
        await hero.waitForPaintingStable();
        console.log('Page Loaded', href);
        cost = (await hero.document.querySelector('.cost .large-text').textContent) ?? '';
        console.log('Cost of %s is %s', name, cost);
        await hero.close();
    }
    const queue = new p_queue_1.default({ concurrency: 2 });
    const hero = new hero_1.default();
    await hero.goto('https://ulixee.org');
    const datasetLinks = await hero.document.querySelectorAll('a.DatasetSummary');
    for (const link of datasetLinks) {
        const name = await link.querySelector('.title').textContent;
        const href = await link.getAttribute('href');
        queue.add(() => getDatasetCost({ name, href }));
    }
    await hero.close();
    await queue.onIdle();
    console.log({ cost });
})();
//# sourceMappingURL=ulixee.org.js.map