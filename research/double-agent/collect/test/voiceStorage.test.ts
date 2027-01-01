import BrowserSpeechPlugin from '../plugins/browser-speech';
import Session from '../lib/Session';

test.each(['http', 'https'])(
  'speech saves keep both observations when %s comes first',
  async first => {
    const session = Object.create(Session.prototype);
    session.profilesByPluginId = {};
    let saved: any;
    session.onSavePluginProfile = (_plugin: any, profile: any) => {
      saved = structuredClone(profile.data);
    };
    const plugin = Object.create(BrowserSpeechPlugin.prototype);
    for (const protocol of [first, first === 'http' ? 'https' : 'http']) {
      await plugin.save({
        session,
        server: { protocol },
        requestDetails: { bodyJson: [protocol] },
        res: { setHeader: () => {}, end: () => {} },
      });
    }
    expect(saved).toEqual({ http: ['http'], https: ['https'] });
  },
);
