import { execFile } from 'child_process';

const switchEnvNames = {
  allowDynamicPluginLoading: 'ULX_ALLOW_DYNAMIC_PLUGIN_LOADING',
  allowSessionDbDirectoryOutsideDataDir: 'ULX_ALLOW_SESSION_DB_DIRECTORY_OUTSIDE_DATA_DIR',
  allowExtensionsOutsideDataDir: 'ULX_ALLOW_EXTENSIONS_OUTSIDE_DATA_DIR',
  allowSessionAccessFromAnyConnection: 'ULX_ALLOW_SESSION_ACCESS_FROM_ANY_CONNECTION',
  allowClientLaunchOptions: 'ULX_ALLOW_CLIENT_LAUNCH_OPTIONS',
  allowAnyNavigationScheme: 'ULX_ALLOW_ANY_NAVIGATION_SCHEME',
};
type ISwitches = Record<keyof typeof switchEnvNames, boolean>;

/**
 * Loads Core in a new process with these environment variables, runs `code` there, and returns the switches and
 * whether a tab may open a file: url.
 */
function startCore(
  env: Record<string, string>,
  code = '',
): Promise<{ switches: ISwitches; opensFileUrl: boolean }> {
  const script = `
    const HeroCore = require(${JSON.stringify(require.resolve('../index'))}).default;
    const { assertNavigationAllowed } = require(${JSON.stringify(require.resolve('../lib/NavigationUrls'))});
    ${code}
    const switches = {};
    for (const name of ${JSON.stringify(Object.keys(switchEnvNames))}) switches[name] = HeroCore[name];
    let opensFileUrl = true;
    try {
      assertNavigationAllowed('file:///etc/hosts');
    } catch {
      opensFileUrl = false;
    }
    process.stdout.write('RESULT' + JSON.stringify({ switches, opensFileUrl }) + '\\n', () => process.exit(0));
  `;
  const childEnv: NodeJS.ProcessEnv = { ...process.env };
  for (const name of Object.values(switchEnvNames)) delete childEnv[name];
  Object.assign(childEnv, env);
  return new Promise((resolve, reject) => {
    execFile(process.execPath, ['-e', script], { env: childEnv }, (error, stdout, stderr) => {
      const line = stdout.split('\n').find(x => x.startsWith('RESULT'));
      if (error || !line) return reject(error ?? new Error(`No result. ${stderr}`));
      resolve(JSON.parse(line.slice('RESULT'.length)));
    });
  });
}

function allSwitches(value: boolean): ISwitches {
  return Object.fromEntries(Object.keys(switchEnvNames).map(x => [x, value])) as ISwitches;
}

function allEnv(value: string): Record<string, string> {
  return Object.fromEntries(Object.values(switchEnvNames).map(x => [x, value]));
}

describe('operator switches from the environment', () => {
  it('are off without environment variables', async () => {
    const { switches, opensFileUrl } = await startCore({});
    expect(switches).toEqual(allSwitches(false));
    expect(opensFileUrl).toBe(false);
  });

  it.each(['true', '1', 'yes'])('turns each switch on with %s', async value => {
    const { switches, opensFileUrl } = await startCore(allEnv(value));
    expect(switches).toEqual(allSwitches(true));
    expect(opensFileUrl).toBe(true);
  });

  it('keeps a switch off with false', async () => {
    const { switches } = await startCore({
      ...allEnv('false'),
      ULX_ALLOW_CLIENT_LAUNCH_OPTIONS: 'true',
    });
    expect(switches).toEqual({ ...allSwitches(false), allowClientLaunchOptions: true });
  });

  it('lets a value set in code win over the environment', async () => {
    const { switches, opensFileUrl } = await startCore(
      { ...allEnv('true'), ULX_ALLOW_DYNAMIC_PLUGIN_LOADING: 'false' },
      `HeroCore.allowAnyNavigationScheme = false;
       HeroCore.allowClientLaunchOptions = false;
       HeroCore.allowDynamicPluginLoading = true;`,
    );
    expect(switches).toEqual({
      ...allSwitches(true),
      allowAnyNavigationScheme: false,
      allowClientLaunchOptions: false,
    });
    expect(opensFileUrl).toBe(false);
  });
});
