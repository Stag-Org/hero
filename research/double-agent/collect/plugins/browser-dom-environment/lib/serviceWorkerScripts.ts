import IRequestContext from '@double-agent/collect/interfaces/IRequestContext';
import PageNames from '../interfaces/PageNames';
import loadDomExtractorScript, { IDomExtractorPageMeta } from './loadDomExtractorScript';

export function loadServiceWorker(ctx: IRequestContext) {
  return `
<script type=text/javascript>
(function serviceWorkerProbe() {
    const run = new Promise((resolve, reject) => {
        navigator.serviceWorker.register("${ctx.buildUrl('/service-worker.js')}").catch(reject);
        navigator.serviceWorker.ready.then(registration => {
            const broadcast = new BroadcastChannel('da_channel');
            broadcast.onmessage = () => {
                registration.unregister()
                broadcast.close()
                return resolve()
            }
            return broadcast.postMessage({ type: 'domScript' });
        });
    }).catch(error => {
        console.error(error);
        return fetch("${ctx.buildUrl('/dump-failed')}", {
            method: 'POST',
            headers: { 'Page-Name': '${PageNames.ServiceWorkerDom}' },
        }).catch(console.error);
    });
    self.pageQueue.push(run);
})();
</script>
`;
}

export function serviceWorkerScript(ctx: IRequestContext) {
  const pageMeta: IDomExtractorPageMeta = {
    saveToUrl: ctx.buildUrl('/save'),
    pageUrl: ctx.url.href,
    pageHost: ctx.url.host,
    pageName: PageNames.ServiceWorkerDom,
  };
  ctx.res.setHeader('Content-Type', 'application/javascript');
  ctx.res.end(`
    ${loadDomExtractorScript()};
    const broadcast = new BroadcastChannel('da_channel');
    broadcast.onmessage = async event => {
        if (event.data && event.data.type == 'domScript') {
            await new DomExtractor('self', ${JSON.stringify(pageMeta)}).runAndSave();
            broadcast.postMessage('done');
        }
    }
`);
}
