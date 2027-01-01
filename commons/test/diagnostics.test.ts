import { Log, LogEvents, ILogEntry } from '../lib/Logger';
import SourceLoader from '../lib/SourceLoader';
import { SourceMapSupport } from '../lib/SourceMapSupport';

test('a truncated map preserves the generated frame instead of masking the exception', () => {
  const filename = '/test/truncated.js';
  SourceLoader.setFileContents(
    filename,
    'throw new Error("original");\n//# sourceMappingURL=truncated.js.map',
  );
  SourceLoader.setFileContents(filename + '.map', '{"version":3,');
  const position = { filename, line: 1, column: 1 };
  expect(SourceMapSupport.getOriginalSourcePosition(position)).toEqual(position);
  expect(SourceMapSupport.retrieveSourceMap(filename).map).toBeNull();
});

test('timing history is bounded and an evicted parent never produces NaN', () => {
  vi.useFakeTimers();
  const logger = new Log(module);
  let entry: ILogEntry | undefined;
  const sub = LogEvents.subscribe(value => {
    entry = value;
  });
  try {
    const first = logger.stats('first');
    for (let i = 0; i < 5000; i += 1) logger.stats('progress');
    const times = logger['logtimeById'];
    const size = times instanceof Map ? times.size : Object.keys(times).length;
    expect(size).toBeLessThanOrEqual(4096);
    const recent = logger.stats('parent');
    vi.advanceTimersByTime(25);
    logger.stats('child', { sessionId: 'test', parentLogId: recent });
    expect(entry?.millis).toBe(25);
    logger.stats('late', { sessionId: 'test', parentLogId: first });
    expect(entry?.millis).toBe(0);
  } finally {
    LogEvents.unsubscribe(sub);
    vi.useRealTimers();
  }
});
