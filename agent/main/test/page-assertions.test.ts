import { waitForVisible, waitForExists } from './_pageTestUtils';
import Frame from '../lib/Frame';

test('a missing button must fail the visibility wait even if a visibility record exists', async () => {
  const frame = {
    jsPath: { getNodeVisibility: async () => ({ isVisible: false, nodeExists: false }) },
  } as unknown as Frame;
  await expect(waitForVisible(frame, '#clicked', 1)).rejects.toThrow(/#clicked.*visible/);
});
test('an existence timeout rejects instead of returning normally', async () => {
  const frame = {
    jsPath: { getNodeVisibility: async () => ({ nodeExists: false }) },
  } as unknown as Frame;
  await expect(waitForExists(frame, '#missing', 1)).rejects.toThrow(/#missing.*exist/);
});
test('a hidden node exists, and visibility waits return the matching record', async () => {
  const hidden = { isVisible: false, nodeExists: true };
  const visible = { isVisible: true, nodeExists: true };
  const query = vi
    .fn()
    .mockResolvedValueOnce(hidden)
    .mockResolvedValueOnce(hidden)
    .mockResolvedValue(visible);
  const frame = { jsPath: { getNodeVisibility: query } } as unknown as Frame;
  await waitForExists(frame, '#clicked');
  await expect(waitForVisible(frame, '#clicked')).resolves.toBe(visible);
  expect(query).toHaveBeenCalledTimes(3);
});
test('a failed query propagates the original error once', async () => {
  const failure = new Error('evaluation failed');
  const query = vi.fn().mockRejectedValue(failure);
  const frame = { jsPath: { getNodeVisibility: query } } as unknown as Frame;
  await expect(waitForExists(frame, '#missing', 1)).rejects.toBe(failure);
  expect(query).toHaveBeenCalledTimes(1);
});
