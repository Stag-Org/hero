// NOTE: start a Hero Core on this machine first (`pnpm exec hero-core start`, from
// @stag-org/hero-core): new Hero() then finds it with no options. Or import Hero from
// @stag-org/hero-playground to run Core in this process.

import Queue from 'p-queue';
import Hero from '@stag-org/hero';

async function getDatasetCost(name: string, href: string) {
  const hero = new Hero();
  try {
    await hero.goto(new URL(href, 'https://ulixee.org').href);
    await hero.waitForPaintingStable();
    const cost = (await hero.document.querySelector('.cost .large-text').textContent) ?? '';
    return { name, href, cost };
  } finally {
    await hero.close();
  }
}

async function run() {
  const hero = new Hero();
  const datasets: { name: string; href: string }[] = [];
  try {
    await hero.goto('https://ulixee.org');
    const links = await hero.document.querySelectorAll('a.DatasetSummary');
    for (const link of links) {
      const name = await link.querySelector('.title').textContent;
      const href = await link.getAttribute('href');
      if (href && name) datasets.push({ name, href });
    }
  } finally {
    await hero.close();
  }

  const queue = new Queue({ concurrency: 2 });
  const results = await Promise.allSettled(
    datasets.map(({ name, href }) => queue.add(() => getDatasetCost(name, href))),
  );
  results.forEach((result, index) => {
    if (result.status === 'fulfilled') console.log(result.value);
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
