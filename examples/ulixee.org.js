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
async function getDatasetCost(name, href) {
    const hero = new hero_1.default();
    try {
        await hero.goto(new URL(href, 'https://ulixee.org').href);
        await hero.waitForPaintingStable();
        const cost = (await hero.document.querySelector('.cost .large-text').textContent) ?? '';
        return { name, href, cost };
    }
    finally {
        await hero.close();
    }
}
async function run() {
    const hero = new hero_1.default();
    const datasets = [];
    try {
        await hero.goto('https://ulixee.org');
        const links = await hero.document.querySelectorAll('a.DatasetSummary');
        for (const link of links) {
            const name = await link.querySelector('.title').textContent;
            const href = await link.getAttribute('href');
            if (href && name)
                datasets.push({ name, href });
        }
    }
    finally {
        await hero.close();
    }
    const queue = new p_queue_1.default({ concurrency: 2 });
    const results = await Promise.allSettled(datasets.map(({ name, href }) => queue.add(() => getDatasetCost(name, href))));
    results.forEach((result, index) => {
        if (result.status === 'fulfilled')
            console.log(result.value);
        else {
            console.error(datasets[index].name, result.reason);
            process.exitCode = 1;
        }
    });
}
run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
//# sourceMappingURL=ulixee.org.js.map