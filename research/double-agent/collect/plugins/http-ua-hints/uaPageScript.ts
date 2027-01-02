import IRequestContext from '@double-agent/collect/interfaces/IRequestContext';

const iframeSavedMessage = 'ua-hints-iframe-saved';

export default function uaPageScript(ctx: IRequestContext) {
  return `
<script type="text/javascript">
(function uaProbe() {
  const keys = [
    'architecture',
    'bitness',
    'uaFullVersion',
    'wow64',
    'model',
    'platformVersion',
    'fullVersionList',
    'formFactors',
  ];
  async function saveHints() {
    let values = null;
    try {
      values = await navigator.userAgentData.getHighEntropyValues(keys);
    } catch (err) {
      // not available: saved as null
    }
    await fetch('${ctx.buildUrl('/save')}', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(values),
    });
    if (window.parent !== window) window.parent.postMessage('${iframeSavedMessage}', '*');
  }
  window.pageQueue.push(saveHints());
})();
</script>`;
}

/**
 * The profile also has the requests for the page's images and stylesheets and its iframe's: the page is ready after
 * those. Goes before the iframe.
 */
export function waitForRequestsScript() {
  return `
<script type="text/javascript">
(function waitForRequests() {
  const loaded = new Promise(resolve => window.addEventListener('load', resolve));
  const iframeSaved = new Promise(resolve => {
    window.addEventListener('message', event => {
      if (event.data === '${iframeSavedMessage}') resolve();
    });
  });
  // a request that never answers mustn't hold the page
  const timeout = new Promise(resolve => setTimeout(resolve, 10e3));
  window.pageQueue.push(Promise.race([Promise.all([loaded, iframeSaved]), timeout]));
})();
</script>`;
}
