import TimetravelPlayer from '../player/TimetravelPlayer';
import TimetravelTicks from '../player/TimetravelTicks';

test('a rejected mirror does not strand the next load', async () => {
  const player = new TimetravelPlayer(
    {} as any,
    {
      getMirrorPage: async () => {
        throw new Error('missing mirror');
      },
      loadTimelineTicks: () => [],
    } as any,
  );
  await expect(player.setTabState([{ tabId: 4 } as any])).rejects.toThrow('missing mirror');
  await expect(player.loadTab()).resolves.toBeUndefined();
});
test('interaction indices are local to the receiving tab, including tabs with no DOM', () => {
  const events = [
    { tabId: 1, timestamp: 1 },
    { tabId: 2, timestamp: 2 },
    { tabId: 1, timestamp: 3 },
  ];
  const ticks = new TimetravelTicks({
    mouseEvents: { all: () => [] },
    scrollEvents: { all: () => events },
    focusEvents: { all: () => [] },
  } as any);
  (ticks as any).createInteractionTicks();
  expect(ticks.tabs.map(t => t.ticks.map(x => x.eventTypeIndex))).toEqual([[0, 1], [0]]);
});
