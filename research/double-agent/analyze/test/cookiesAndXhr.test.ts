import HttpCookies from '../plugins/http-basic-cookies';
import CheckGenerator from '../plugins/http-xhr/lib/CheckGenerator';
import { scoreAgainst } from './testPlugins';

const userAgentId = 'mac-os-15--chrome-158-0';
const group = 'SameDomain';
const name = `https-${group}--Basic`;
const created = { group, setter: 'HttpHeader', httpProtocol: 'https', cookies: [`${name}=0`] };

// readBy: whether each getter could read the cookie
function cookies(readBy: Record<string, boolean>): any {
  return {
    userAgentId,
    data: [
      created,
      ...Object.entries(readBy).map(([getter, isReadable]) => ({
        group,
        getter,
        httpProtocol: 'https',
        cookies: isReadable ? { [name]: '0' } : {},
      })),
    ],
  };
}

const score = (references: any[], tested: any): any[] =>
  scoreAgainst(HttpCookies, 'http-basic-cookies', references, tested);

test('cookies that were set but never read back make no checks', () => {
  const unread = cookies({});
  const complete = cookies({ HttpHeader: true });
  expect(score([unread, complete], complete)).toEqual([]);
  expect(score([complete], unread).map(x => x.checkName)).toEqual(['ReadableCookieCheck']);
});

test("one getter's match doesn't stand in for another's", () => {
  const readable = cookies({ HttpHeader: true, JsScript: true });
  const headerOnly = cookies({ HttpHeader: true });
  const hidden = cookies({ HttpHeader: true, JsScript: false });
  expect(score([readable, headerOnly], readable)).toEqual([]);
  // the one reference that read it from script could
  const flags = score([readable, headerOnly], hidden);
  expect(flags.map(x => x.checkId)).toEqual([`${name}:CookieCheck:JsScript`]);
  expect(flags[0].invalidCheckSignature).toContain('UnreadableCookieCheck');
  // another machine's reference that couldn't
  expect(score([readable, hidden], hidden)).toEqual([]);
});

test('a preflight counts for the method it asks for, without the request after it', () => {
  const preflight = {
    method: 'OPTIONS',
    protocol: 'https',
    originType: 'cross-site',
    resourceType: 'Preflight',
    pathname: '/http-xhr/post-custom-headers.json',
    rawHeaders: [['Access-Control-Request-Method', 'POST']],
  };
  const { checks } = new CheckGenerator({ userAgentId, data: [preflight] } as any);
  const signatures = checks.map(x => x.signature);
  expect(signatures).toContain('https:POST:cross-site:preflightRequests:NumberCheck:1');
  expect(signatures).toContain('https:GET:cross-site:preflightRequests:NumberCheck:0');
});
