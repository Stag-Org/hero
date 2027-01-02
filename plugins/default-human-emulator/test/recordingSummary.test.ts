import { summarize } from '../recorder/analyze';

test('the press completes the path and unrelated double clicks do not end the task', () => {
  const events: any[] = [0, 20, 40].map(x => ({
    type: 'pointermove',
    t: x,
    clientX: x,
    clientY: 0,
  }));
  events.push(
    { type: 'mousedown', target: 'target-0', clientX: 60, clientY: 0, t: 60 },
    { type: 'dblclick', target: 'target-0', t: 65 },
  );
  for (const detail of [1, 2]) {
    events.push(
      { type: 'mousedown', target: 'dbl', detail, t: detail * 100 },
      { type: 'mouseup', target: 'dbl', detail, t: detail * 100 + 25 },
    );
  }
  events.push({ type: 'dblclick', target: 'dbl', t: 230 });
  const features = summarize({ events, environment: { window: {} } } as any);
  expect(features['path / straight distance']).toMatch(/^1\.00 /);
  expect(features['double-click gap ms']).toBe('75');
  expect(features['double-click detail sequence']).toBe('1,2');
});

test('movement duration begins after release of the previous button', () => {
  const events: any[] = [
    { type: 'mousedown', target: 'target-0', t: 0, clientX: 0, clientY: 0 },
    { type: 'pointermove', t: 50, clientX: 1, clientY: 0 },
    { type: 'mouseup', t: 100 },
    ...[0, 20, 40].map(x => ({ type: 'pointermove', t: 1000 + x, clientX: x, clientY: 0 })),
    { type: 'mousedown', target: 'target-1', t: 1060, clientX: 60, clientY: 0 },
  ];
  const features = summarize({ events, environment: { window: {} } } as any);
  expect(features['move duration ms']).toBe('60 (60 to 60), n=1');
});
