"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const hero_1 = __importDefault(require("@stag-org/hero"));
// NOTE: start a Hero Core on this machine first (`pnpm exec hero-core start`, from
// @stag-org/hero-core): new Hero() then finds it with no options. Or import Hero from
// @stag-org/hero-playground to run Core in this process.
async function run() {
    const hero = new hero_1.default();
    try {
        await hero.goto('https://news.ycombinator.com/');
        await hero.waitForPaintingStable();
        console.log('\n-- PRINTING location.href ---------');
        console.log(await hero.url);
        const stories = await hero.document.querySelectorAll('.athing');
        const records = [];
        let lastStory;
        for (const story of stories) {
            await hero.waitForMillis(200);
            const extraElem = await story.nextElementSibling;
            await hero.interact({
                move: story,
            });
            const titleElem = await story.querySelector('.titleline > a, a.storylink, a.titlelink');
            if (!titleElem || !extraElem)
                continue;
            const record = {};
            records.push(record);
            record.score = parseInt((await extraElem.querySelector('.score').textContent.catch(() => '0')) ?? '0', 10);
            record.id = await story.getAttribute('id');
            record.age = await extraElem.querySelector('.age a').textContent;
            record.title = await titleElem.textContent;
            const contributor = await extraElem.querySelector('.hnuser').textContent.catch(() => '');
            record.contributor = { id: contributor, username: contributor };
            const links = [...(await extraElem.querySelectorAll('.subtext > a'))];
            const commentsLink = links[links.length - 1];
            const commentText = (await commentsLink?.textContent) ?? '';
            const commentCount = commentText.trim().match(/(\d+)\s/);
            record.commentCount =
                commentText.includes('comment') && commentCount ? parseInt(commentCount[0], 10) : 0;
            lastStory = commentsLink;
            record.url = await titleElem.getAttribute('href');
        }
        if (lastStory) {
            await hero.click(lastStory);
            await hero.waitForLocation('change');
            await hero.waitForElement(hero.document.querySelector('textarea'));
            await hero.click(hero.document.querySelector('textarea'));
            await hero.type('Hackernews!');
            const comments = [...(await hero.document.querySelectorAll('.commtext'))];
            await hero.interact({
                move: comments[comments.length - 1],
            });
        }
        console.log('-- PRINTING extracted results ---------------');
        console.log(records);
        console.log('-------------------------------------');
        console.log('DONE');
    }
    finally {
        await hero.close();
    }
}
run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
//# sourceMappingURL=news.ycombinator.com.js.map