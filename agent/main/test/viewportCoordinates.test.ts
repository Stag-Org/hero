import Interactor from '../lib/Interactor';
import { InteractionCommand } from '@stag-org/unblocked-specification/agent/interact/IInteractions';

test('an on-screen viewport point does not request a document scroll', async () => {
  const step = { command: InteractionCommand.click, mousePosition: [20, 30] };
  const groups = await (Interactor.prototype as any).injectScrollToPositions.call(
    { viewportSize: { width: 100, height: 100 } },
    [[step]],
  );
  expect(groups).toEqual([[step]]);
});
