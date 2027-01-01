// Camera QR scanner. Uses the browser's built-in BarcodeDetector where it
// exists (Android Chrome, desktop Chrome) and falls back to jsQR (iPhone).

const JSQR_SRC = new URL('./vendor/jsQR.js', import.meta.url).href;
const MAX_DECODE_SIZE = 1280; // longest side in px for the jsQR fallback

let jsqrPromise = null;
function loadJsQR() {
  if (window.jsQR) return Promise.resolve(window.jsQR);
  jsqrPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = JSQR_SRC;
    s.onload = () => resolve(window.jsQR);
    s.onerror = () => { jsqrPromise = null; reject(new Error('Could not load the scanner')); };
    document.head.appendChild(s);
  });
  return jsqrPromise;
}

async function makeDetector() {
  if ('BarcodeDetector' in window) {
    try {
      const formats = await window.BarcodeDetector.getSupportedFormats();
      if (formats.includes('qr_code')) {
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        return async (video) => {
          const codes = await detector.detect(video);
          return codes.length ? codes[0].rawValue : null;
        };
      }
    } catch { /* fall through to jsQR */ }
  }
  const jsQR = await loadJsQR();
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  return async (video) => {
    const w = video.videoWidth;
    const h = video.videoHeight;
    if (!w || !h) return null;
    const scale = Math.min(1, MAX_DECODE_SIZE / Math.max(w, h));
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const code = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
    return code ? code.data : null;
  };
}

/**
 * createScanner(video, { onScan(text), onState(state, detail) })
 * states: 'starting' | 'running' | 'stopped' | 'denied' | 'error'
 */
export function createScanner(video, { onScan, onState }) {
  let stream = null;
  let detect = null;
  let running = false;
  let wanted = false;
  let starting = null;
  let frameHandle = 0;

  // Prepare the decoder right away so it is ready before the camera is.
  const detectorReady = makeDetector().then((d) => (detect = d));

  function nextFrame(fn) {
    if ('requestVideoFrameCallback' in video) {
      frameHandle = video.requestVideoFrameCallback(fn);
    } else {
      frameHandle = requestAnimationFrame(fn);
    }
  }

  function cancelFrame() {
    if ('cancelVideoFrameCallback' in video) video.cancelVideoFrameCallback(frameHandle);
    else cancelAnimationFrame(frameHandle);
  }

  async function tick() {
    if (!running) return;
    try {
      if (detect && video.readyState >= 2) {
        const text = await detect(video);
        if (text && running) onScan(text);
      }
    } catch { /* a bad frame; keep going */ }
    if (running) nextFrame(tick);
  }

  async function start() {
    wanted = true;
    if (running) return;
    if (starting) return starting;
    starting = (async () => {
      onState('starting');
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('Camera not available here'), { name: 'NotSupported' });
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        video.srcObject = stream;
        video.setAttribute('playsinline', '');
        video.muted = true;
        await video.play();
        await detectorReady;
        if (!wanted) { stopTracks(); return; }
        running = true;
        onState('running');
        nextFrame(tick);
      } catch (err) {
        stopTracks();
        const denied = err && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
        onState(denied ? 'denied' : 'error', err?.message || String(err));
      } finally {
        starting = null;
      }
    })();
    return starting;
  }

  function stopTracks() {
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null;
    video.srcObject = null;
  }

  function stop() {
    wanted = false;
    running = false;
    cancelFrame();
    stopTracks();
    onState('stopped');
  }

  function track() {
    return stream?.getVideoTracks()[0] || null;
  }

  /** True when the camera has a controllable torch (mostly Android Chrome). */
  function hasTorch() {
    try { return !!track()?.getCapabilities?.().torch; } catch { return false; }
  }

  async function setTorch(on) {
    const t = track();
    if (!t) return false;
    try { await t.applyConstraints({ advanced: [{ torch: on }] }); return true; } catch { return false; }
  }

  return { start, stop, isRunning: () => running, hasTorch, setTorch };
}
