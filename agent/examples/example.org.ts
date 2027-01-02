import { Agent } from '@stag-org/unblocked-agent';

async function run() {
  const agent = new Agent();
  try {
    const page = await agent.newPage();
    await page.goto('https://example.org/');
    await page.waitForLoad('PaintingStable');

    console.log('\n-- PRINTING location.href ---------');
    console.log(page.mainFrame.url);

    const outerHTML = await page.mainFrame.outerHTML();
    console.log('-- PRINTING outerHTML ---------------');
    console.log(outerHTML);
    const title = await page.evaluate<string>('document.title', {
      isolateFromWebPageEnvironment: true,
    });

    const intro = await page.evaluate<string>(`document.querySelector('p').textContent`, {
      isolateFromWebPageEnvironment: true,
    });

    console.log('-------------------------------------');

    console.log('Title + intro from https://example.org', { title, intro });
  } finally {
    await agent.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
