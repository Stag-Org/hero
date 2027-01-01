import { Agent } from '@stag-org/unblocked-agent';
import { Helpers } from '@stag-org/hero-testing';
import Core, { Session } from '../index';

afterEach(Helpers.afterEach);
afterEach(() => vi.restoreAllMocks());
afterAll(Helpers.afterAll);

async function setup() {
  const core = new Core({ disableSessionPersistence: true });
  Helpers.onClose(core.close);
  await core.start();
  const connection = core.addConnection();
  const { sessionId } = await connection.createSession({ mode: 'browserless' });
  const session = Session.get(sessionId)!;
  return { session, connection, core };
}

test('metadata includes settings determined during HTTP initialization', async () => {
  const open = Agent.prototype.openHttpOnly;
  vi.spyOn(Agent.prototype, 'openHttpOnly').mockImplementationOnce(async function (this: Agent) {
    await open.call(this);
    this.emulationProfile.locale = 'fr-CA';
    this.emulationProfile.timezoneId = 'America/Toronto';
  });
  const { session } = await setup();
  expect(await session.getHeroMeta()).toMatchObject({
    locale: 'fr-CA',
    timezoneId: 'America/Toronto',
  });
});

test('a local request can be joined to socket and resource state records', async () => {
  const server = await Helpers.runHttpsServer((_req, res) => res.end('ok'));
  const { session } = await setup();
  const response = await session.request(`${server.baseUrl}/local`);
  session.db.flush();
  const resource = session.db.resources.all().find(x => x.id === response.id)!;
  expect(resource.statusCode).toBe(200);
  expect(session.db.sockets.all().map(x => x.id)).toContain(resource.socketId);
  expect(session.db.resourceStates.all().map(x => x.resourceId)).toContain(response.id);
});
