import { ILogEntry, Log, LogEvents, registerNamespaceMapping } from '../lib/Logger';

describe('DEBUG namespaces', () => {
  const originalDebug = process.env.DEBUG;
  afterEach(() => {
    if (originalDebug === undefined) delete process.env.DEBUG;
    else process.env.DEBUG = originalDebug;
    registerNamespaceMapping(process.env.DEBUG);
  });

  const levelOf = (filename: string): string => new Log({ filename } as NodeModule).level;

  it('turns on the modules DEBUG=ulx names, with Windows paths too (#392)', () => {
    process.env.DEBUG = 'ulx';
    expect(levelOf('/home/runner/work/hero/hero/agent/main/lib/BrowserProcess.js')).toBe('stats');
    expect(levelOf('D:\\a\\hero\\hero\\agent\\main\\lib\\BrowserProcess.js')).toBe('stats');
    expect(levelOf('D:\\a\\hero\\hero\\plugins\\default-browser-emulator\\index.js')).toBe('stats');
    // and only those (a folder named hero would match ulx's hero/ pattern)
    expect(levelOf('D:\\work\\tools\\repo-tools\\index.js')).toBe('error');
  });

  it('names a module with forward slashes on every platform, in each log entry (#392)', () => {
    const entries: ILogEntry[] = [];
    const subscription = LogEvents.subscribe(entry => entries.push(entry));
    // an error is printed as well as broadcast
    const print = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      new Log({ filename: 'D:\\a\\hero\\hero\\agent\\main\\lib\\Browser.js' } as NodeModule).error(
        'Test.Windows',
      );
    } finally {
      LogEvents.unsubscribe(subscription);
      print.mockRestore();
    }
    expect(entries.map(entry => entry.module)).toEqual([
      'D:/a/hero/hero/agent/main/lib/Browser.js',
    ]);
  });
});
