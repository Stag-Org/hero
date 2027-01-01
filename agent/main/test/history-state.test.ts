import Frame from '../lib/Frame';
import { EventEmitter } from 'node:events';

test.each(['goBack', 'goForward'])(
  '%s completes on a state-only traversal without creating a new loader',
  reason => {
    const view = Object.assign(new EventEmitter(), {
      url: 'https://example.org/app',
      activeLoaderId: 'doc',
      navigations: { initiatedUserAction: { reason, startCommandId: 3 } },
    });
    const seen = vi.fn();
    view.on('frame-navigated', seen);
    Frame.prototype.onNavigatedWithinDocument.call(view, view.url);
    expect(seen).toHaveBeenCalledWith(
      expect.objectContaining({ navigatedInDocument: true, loaderId: 'doc' }),
    );
    expect(view.navigations.initiatedUserAction).toBeUndefined();
    Frame.prototype.onNavigatedWithinDocument.call(view, view.url);
    expect(seen).toHaveBeenCalledTimes(1);
  },
);
test('an unrelated same-URL notification leaves a pending reload untouched', () => {
  const view = Object.assign(new EventEmitter(), {
    url: 'https://example.org/app',
    navigations: { initiatedUserAction: { reason: 'reload', startCommandId: 3 } },
  });
  const seen = vi.fn();
  view.on('frame-navigated', seen);
  Frame.prototype.onNavigatedWithinDocument.call(view, view.url);
  expect(seen).not.toHaveBeenCalled();
  expect(view.navigations.initiatedUserAction.reason).toBe('reload');
});
