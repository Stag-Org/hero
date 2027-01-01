import INodeVisibility from '@stag-org/js-path/interfaces/INodeVisibility';
import { Page } from '../index';
import Frame from '../lib/Frame';
import ConsoleMessage from '../lib/ConsoleMessage';

export async function attachFrame(
  pageOrFrame: Page | Frame,
  frameId: string,
  url: string,
): Promise<Frame> {
  const frameCreatedPromise =
    pageOrFrame instanceof Page
      ? pageOrFrame.waitOn('frame-created')
      : pageOrFrame.page.waitOn('frame-created');

  await pageOrFrame.evaluate(`
        (async () => {
          const frame = document.createElement('iframe');
          frame.src = '${url}';
          frame.id = '${frameId}';
          document.body.appendChild(frame);
          await new Promise(x => (frame.onload = x));
        })()`);
  const { frame } = await frameCreatedPromise;
  const frames = pageOrFrame instanceof Page ? pageOrFrame.frames : pageOrFrame.childFrames;
  const attached = frames.find(x => x.id === frame.id);
  if (!attached) throw new Error(`Frame ${frame.id} was created but is not in the frame list.`);
  return attached;
}

export async function setContent(page: Page, content: string) {
  await page.devtoolsSession.send('Page.setDocumentContent', {
    html: content,
    frameId: page.mainFrame.id,
  });
}

export async function detachFrame(pageOrFrame: Page | Frame, frameId: string): Promise<void> {
  await pageOrFrame.evaluate(`document.getElementById('${frameId}').remove()`);
}

export async function navigateFrame(
  pageOrFrame: Page | Frame,
  frameId: string,
  url: string,
): Promise<void> {
  const result = await pageOrFrame.devtoolsSession.send('Runtime.evaluate', {
    expression: `(() => {
      const frame = document.getElementById('${frameId}')
      frame.src = '${url}';
      return new Promise(x => {
        return (frame.onload = x);
      });
    })()`,
    awaitPromise: true,
  });
  if (result.exceptionDetails) {
    throw ConsoleMessage.exceptionToError(result.exceptionDetails);
  }
}

export async function waitForVisible(
  frame: Frame,
  selector: string,
  timeoutMs = 10e3,
): Promise<INodeVisibility> {
  return waitForNode(frame, selector, timeoutMs, 'isVisible');
}

export async function waitForExists(
  frame: Frame,
  selector: string,
  timeoutMs = 10e3,
): Promise<void> {
  await waitForNode(frame, selector, timeoutMs, 'nodeExists');
}

async function waitForNode(
  frame: Frame,
  selector: string,
  timeoutMs: number,
  condition: 'isVisible' | 'nodeExists',
): Promise<INodeVisibility> {
  const end = Date.now() + timeoutMs;
  do {
    const visibility = await frame.jsPath.getNodeVisibility([
      'document',
      ['querySelector', selector],
    ]);
    if (visibility[condition]) return visibility;
    const remaining = end - Date.now();
    if (remaining <= 0) break;
    await delay(Math.min(100, remaining));
  } while (Date.now() <= end);
  const expected = condition === 'isVisible' ? 'be visible' : 'exist';
  throw new Error(
    'Timed out after ' + timeoutMs + 'ms waiting for ' + selector + ' to ' + expected,
  );
}

function delay(millis: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, millis));
}
