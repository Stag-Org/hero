import IRequestContext from '@double-agent/collect/interfaces/IRequestContext';

/**
 * Reads the values a fingerprinting script reads, and the ones detectors compare with each other (screen against
 * window, memory against the heap limit, GPU against the operating system, Intl against the claimed time zone and
 * language). This replaces fingerprintjs2 2.1.4 (last released 2020); the canvas, WebGL and audio readings follow
 * what it did.
 */
export default function fingerprintScript(ctx: IRequestContext) {
  return `
<script type="text/javascript">
(() => {
  const browserIgnoredAttributes = ${JSON.stringify(browserIgnoredAttributes)};
  const sessionIgnoredAttributes = ${JSON.stringify(sessionIgnoredAttributes)};

  async function sha256(text) {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');
  }

  function attempt(fn) {
    try {
      return fn();
    } catch (err) {
      return 'error: ' + String(err?.message ?? err);
    }
  }

  function canvas() {
    const el = document.createElement('canvas');
    el.width = 2000;
    el.height = 200;
    el.style.display = 'inline';
    const c = el.getContext('2d');
    if (!c) return 'not available';
    c.rect(0, 0, 10, 10);
    c.rect(2, 2, 6, 6);
    const winding = c.isPointInPath(5, 5, 'evenodd') === false ? 'yes' : 'no';
    c.textBaseline = 'alphabetic';
    c.fillStyle = '#f60';
    c.fillRect(125, 1, 62, 20);
    c.fillStyle = '#069';
    c.font = '11pt no-real-font-123';
    c.fillText('Cwm fjordbank glyphs vext quiz, \\ud83d\\ude03', 2, 15);
    c.fillStyle = 'rgba(102, 204, 0, 0.2)';
    c.font = '18pt Arial';
    c.fillText('Cwm fjordbank glyphs vext quiz, \\ud83d\\ude03', 4, 45);
    c.globalCompositeOperation = 'multiply';
    for (const [color, x, y] of [['#f0f', 50, 50], ['#0ff', 100, 50], ['#ff0', 75, 100]]) {
      c.fillStyle = color;
      c.beginPath();
      c.arc(x, y, 50, 0, Math.PI * 2, true);
      c.closePath();
      c.fill();
    }
    c.fillStyle = '#f0f';
    c.arc(75, 75, 75, 0, Math.PI * 2, true);
    c.arc(75, 75, 25, 0, Math.PI * 2, true);
    c.fill('evenodd');
    return { winding, image: el.toDataURL() };
  }

  function webgl() {
    const el = document.createElement('canvas');
    const gl = el.getContext('webgl') || el.getContext('experimental-webgl');
    if (!gl) return { vendorAndRenderer: 'not available', image: '', parameters: {} };
    const vertices = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.2, -0.9, 0, 0.4, -0.26, 0, 0, 0.732134444, 0]), gl.STATIC_DRAW);
    const program = gl.createProgram();
    const vs = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vs, 'attribute vec2 attrVertex;varying vec2 varyinTexCoordinate;uniform vec2 uniformOffset;void main(){varyinTexCoordinate=attrVertex+uniformOffset;gl_Position=vec4(attrVertex,0,1);}');
    gl.compileShader(vs);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fs, 'precision mediump float;varying vec2 varyinTexCoordinate;void main() {gl_FragColor=vec4(varyinTexCoordinate,0,1);}');
    gl.compileShader(fs);
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.useProgram(program);
    program.vertexPosAttrib = gl.getAttribLocation(program, 'attrVertex');
    program.offsetUniform = gl.getUniformLocation(program, 'uniformOffset');
    gl.enableVertexAttribArray(program.vertexPosAttrib);
    gl.vertexAttribPointer(program.vertexPosAttrib, 3, gl.FLOAT, false, 0, 0);
    gl.uniform2f(program.offsetUniform, 1, 1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 3);

    const parameters = {};
    const byEnum = {};
    for (const name of [
      'ALIASED_LINE_WIDTH_RANGE', 'ALIASED_POINT_SIZE_RANGE', 'ALPHA_BITS', 'BLUE_BITS', 'DEPTH_BITS',
      'GREEN_BITS', 'MAX_COMBINED_TEXTURE_IMAGE_UNITS', 'MAX_CUBE_MAP_TEXTURE_SIZE',
      'MAX_FRAGMENT_UNIFORM_VECTORS', 'MAX_RENDERBUFFER_SIZE', 'MAX_TEXTURE_IMAGE_UNITS', 'MAX_TEXTURE_SIZE',
      'MAX_VARYING_VECTORS', 'MAX_VERTEX_ATTRIBS', 'MAX_VERTEX_TEXTURE_IMAGE_UNITS',
      'MAX_VERTEX_UNIFORM_VECTORS', 'MAX_VIEWPORT_DIMS', 'RED_BITS', 'RENDERER', 'SHADING_LANGUAGE_VERSION',
      'STENCIL_BITS', 'VENDOR', 'VERSION',
    ]) {
      const value = gl.getParameter(gl[name]);
      parameters[name] = value && typeof value === 'object' ? Array.from(value) : value;
      byEnum[gl[name]] = parameters[name];
    }
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const vendorAndRenderer = debugInfo
      ? gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) + '~' + gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)
      : 'not available';
    return {
      vendorAndRenderer,
      image: el.toDataURL(),
      parameters,
      byEnum,
      extensions: (gl.getSupportedExtensions() || []).slice().sort(),
    };
  }

  async function audio() {
    const Context = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!Context) return 'not available';
    const context = new Context(1, 44100, 44100);
    const oscillator = context.createOscillator();
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(10000, context.currentTime);
    const compressor = context.createDynamicsCompressor();
    for (const [name, value] of [['threshold', -50], ['knee', 40], ['ratio', 12], ['reduction', -20], ['attack', 0], ['release', 0.25]]) {
      if (compressor[name] && typeof compressor[name].setValueAtTime === 'function') {
        compressor[name].setValueAtTime(value, context.currentTime);
      }
    }
    oscillator.connect(compressor);
    compressor.connect(context.destination);
    oscillator.start(0);
    const buffer = await Promise.race([
      context.startRendering(),
      new Promise(resolve => setTimeout(() => resolve(null), 1000)),
    ]);
    if (!buffer) return 'timeout';
    const samples = buffer.getChannelData(0);
    let sum = 0;
    for (let i = 4500; i < 5000; i += 1) sum += Math.abs(samples[i]);
    return sum.toString();
  }

  async function mediaDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) return 'not available';
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.map(x => 'id=' + x.deviceId + ';gid=' + x.groupId + ';' + x.kind + ';' + x.label);
  }

  async function collect() {
    const intl = Intl.DateTimeFormat().resolvedOptions();
    const canvasReading = attempt(canvas);
    const webglReading = attempt(webgl);
    const components = [
      ['userAgent', navigator.userAgent],
      ['webdriver', navigator.webdriver],
      ['language', navigator.language],
      ['languages', Array.from(navigator.languages || [])],
      ['colorDepth', screen.colorDepth],
      ['deviceMemory', navigator.deviceMemory ?? 'not available'],
      ['pixelRatio', window.devicePixelRatio],
      ['hardwareConcurrency', navigator.hardwareConcurrency ?? 'not available'],
      ['screenResolution', [screen.width, screen.height]],
      ['availableScreenResolution', [screen.availWidth, screen.availHeight]],
      ['screen', {
        width: screen.width,
        height: screen.height,
        availWidth: screen.availWidth,
        availHeight: screen.availHeight,
        availLeft: screen.availLeft,
        availTop: screen.availTop,
      }],
      ['window', {
        outerWidth: window.outerWidth,
        outerHeight: window.outerHeight,
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
        screenX: window.screenX,
        screenY: window.screenY,
      }],
      ['timezoneOffset', new Date().getTimezoneOffset()],
      ['timezone', intl.timeZone],
      ['intl', {
        locale: intl.locale,
        timeZone: intl.timeZone,
        calendar: intl.calendar,
        numberingSystem: intl.numberingSystem,
        now: Date.now(),
      }],
      ['jsHeapSizeLimit', performance.memory?.jsHeapSizeLimit ?? 'not available'],
      ['sessionStorage', attempt(() => !!window.sessionStorage)],
      ['localStorage', attempt(() => !!window.localStorage)],
      ['indexedDb', attempt(() => !!window.indexedDB)],
      ['platform', navigator.platform],
      ['userAgentDataPlatform', navigator.userAgentData?.platform ?? 'not available'],
      ['plugins', Array.from(navigator.plugins || [], p => [p.name, p.description, Array.from(p, m => [m.type, m.suffixes])])],
      ['canvas', typeof canvasReading === 'object' ? ['canvas winding:' + canvasReading.winding, 'canvas fp:' + await sha256(canvasReading.image)] : canvasReading],
      ['webgl', typeof webglReading === 'object' ? await sha256(webglReading.image + JSON.stringify(webglReading.parameters) + JSON.stringify(webglReading.extensions)) : webglReading],
      ['webglVendorAndRenderer', typeof webglReading === 'object' ? webglReading.vendorAndRenderer : webglReading],
      ['touchSupport', [navigator.maxTouchPoints ?? 0, attempt(() => { document.createEvent('TouchEvent'); return true; }) === true, 'ontouchstart' in window]],
      ['audio', await audio().catch(err => 'error: ' + err.message)],
      ['enumerateDevices', await mediaDevices().catch(err => 'error: ' + err.message)],
    ].map(([key, value]) => ({ key, value }));

    const join = ignored => JSON.stringify(components.filter(x => !ignored.includes(x.key)).map(x => x.value));
    const browserHash = await sha256(join(browserIgnoredAttributes));
    const sessionHash = await sha256(join(sessionIgnoredAttributes));
    const response = await fetch('${ctx.buildUrl('/save')}', {
      method: 'POST',
      body: JSON.stringify({
        originatedAt: '${ctx.url.pathname}',
        components,
        // Preserve the readings already used for the hash separately from its input.
        webGl: typeof webglReading === 'object' ? {
          parameters: webglReading.byEnum,
          extensions: webglReading.extensions,
        } : undefined,
        browserHash,
        sessionHash,
      }),
      headers: {
        'Content-Type': 'application/json',
      },
    });
    return response;
  }

  window.pageQueue.push(
    new Promise(resolve => (window.requestIdleCallback ? requestIdleCallback(resolve) : setTimeout(resolve, 100)))
      .then(collect),
  );
})();
</script>`;
}

// values that can differ between two pages of one session (window position, devices)
const changesBetweenPages = ['window', 'intl', 'enumerateDevices', 'webdriver'];

export const browserIgnoredAttributes = ['userAgent', 'platform', 'userAgentDataPlatform'].concat(
  changesBetweenPages,
);
export const sessionIgnoredAttributes = ['canvas', 'webgl'].concat(changesBetweenPages);
