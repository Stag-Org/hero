import { main } from '../injected-scripts/JSON.stringify';

test('legacy JSON configuration leaves serialization and redaction alone', () => {
  const original = JSON.stringify;
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  try {
    main({} as never);
    expect(JSON.stringify).toBe(original);
    expect(JSON.stringify({ keep: 1, omit: 2 }, ['keep'], 4)).toBe('{\n    "keep": 1\n}');
    expect(log).not.toHaveBeenCalled();
  } finally {
    log.mockRestore();
  }
});
