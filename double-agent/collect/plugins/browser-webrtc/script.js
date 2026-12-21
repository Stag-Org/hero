"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = script;
function script(ctx, stunUrls) {
    return `
<script type="text/javascript">

(function webRtcProbe() {
  async function gatherCandidates() {
    const candidates = [];
    let gathered = false;
    if (typeof RTCPeerConnection !== 'undefined') {
      const connection = new RTCPeerConnection({ iceServers: [{ urls: ${JSON.stringify(stunUrls)} }] });
      await new Promise(async resolve => {
        const timeout = setTimeout(resolve, 5e3);
        connection.addEventListener('icecandidate', event => {
          if (event.candidate && event.candidate.candidate) candidates.push(event.candidate.candidate);
        });
        connection.addEventListener('icegatheringstatechange', () => {
          if (connection.iceGatheringState === 'complete') {
            clearTimeout(timeout);
            resolve();
          }
        });
        try {
          connection.createDataChannel('probe');
          await connection.setLocalDescription(await connection.createOffer());
          gathered = true;
        } catch (error) {
          clearTimeout(timeout);
          resolve();
        }
      });
      connection.close();
    }
    return fetch('${ctx.buildUrl('/save')}', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ gathered, candidates }),
    });
  }

  window.pageQueue.push(gatherCandidates().catch(console.error));
})();
</script>`;
}
//# sourceMappingURL=script.js.map