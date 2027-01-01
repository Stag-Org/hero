import { LoadStatus } from '@stag-org/unblocked-specification/agent/browser/Location';
import CommandTimeline from '../lib/CommandTimeline';
import TimetravelTicks from '../player/TimetravelTicks';

function command(time: number, name = 'getUrl', result?: any) {
  return { id: time, runStartDate: time, endDate: time, tabId: 1, name, result } as any;
}
function recording() {
  return [
    {
      tabId: 1,
      domRecording: {
        documents: [{ isMainframe: true, paintEventIndex: 0, url: 'local' }],
        paintEvents: [{ timestamp: 500, commandId: 500 }],
        mainFrameIds: new Set([1]),
      },
    },
  ] as any;
}
const empty = { all: () => [] };
const db = { focusEvents: empty, mouseEvents: empty, scrollEvents: empty } as any;
test('a single instant has a finite offset for both command and paint', () => {
  const timeline = new CommandTimeline([command(500)], []);
  const [tab] = new TimetravelTicks(db).load(recording(), timeline);
  expect(tab.ticks.map(t => t.timelineOffsetPercent)).toEqual([0, 0]);
  expect(timeline.getTimelineOffsetForTimestamp(499)).toBe(-1);
});
test('a keep-alive close allows later commands up to the actual terminal close', () => {
  const timeline = new CommandTimeline(
    [
      command(500, 'close', { didKeepAlive: true }),
      command(510),
      command(520, 'close'),
      command(530),
    ],
    [],
  );
  expect(timeline.commands.map(x => x.id)).toEqual([500, 510, 520]);
});
test('sort interaction and command ticks even on a tab without a document', () => {
  const timeline = new CommandTimeline([command(500), command(700)], []);
  const focusEvents = { all: () => [{ timestamp: 600, tabId: 1, event: 0 }] };
  const [tab] = new TimetravelTicks({ ...db, focusEvents }).load([], timeline);
  expect(tab.ticks.map(t => [t.timestamp, t.timelineOffsetPercent])).toEqual([
    [500, 0],
    [600, 50],
    [700, 100],
  ]);
});
test('requested ranges rebase offsets without losing prior document state', () => {
  const timeline = new CommandTimeline(
    [500, 600, 650, 700, 800].map(t => command(t)),
    [],
  );
  const [tab] = new TimetravelTicks(db, [600, 700]).load(recording(), timeline);
  expect(tab.ticks.map(t => [t.timestamp, t.timelineOffsetPercent])).toEqual([
    [600, 0],
    [650, 50],
    [700, 100],
  ]);
  expect(tab.ticks[0].documentUrl).toBe('local');
});

test('a command ending at navigation start contributes no earlier time', () => {
  const timeline = new CommandTimeline(
    [{ ...command(100), endDate: 200 }],
    [
      {
        id: 1,
        statusChanges: new Map([
          [LoadStatus.HttpRequested, 200],
          [LoadStatus.DomContentLoaded, 220],
        ]),
      } as any,
    ],
  );
  expect(timeline.commands[0].runtimeMs).toBe(0);
});
