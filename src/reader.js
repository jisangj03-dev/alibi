// One SmartSpectra session on one MediaStream. Used by both ends, so both get the same treatment.
const { SmartSpectraSDK, MetricType } = require('@smartspectra/node-sdk/renderer');
const { decodeMetrics } = require('@smartspectra/node-sdk/messages');
const SILENT = 5000, RETRY = 10000;

exports.read = async function read({ key, stream, face, onPulse, onFace, onHint, onError }) {
  const sdk = new SmartSpectraSDK({
    apiKey: key, enableTelemetry: false,
    requestedMetrics: face ? [MetricType.PULSE_RATE, MetricType.FACE_LANDMARKS] : [MetricType.PULSE_RATE],
  });
  let seen = 0, heard = 0, failed = false;
  sdk.on('metrics', (buf) => {
    heard = performance.now(); const m = decodeMetrics(buf);
    for (const p of m.cardio?.pulseRate || []) { const t = Number(p.timestamp); if (t > seen) { seen = t; onPulse(p.value, p.confidence); } }
    const f = m.face?.landmarks; if (onFace && f?.length) onFace(f[f.length - 1].value);
  });
  sdk.on('validationStatus', (code, _t, hint) => { heard = performance.now(); onHint?.(code, hint); });
  sdk.on('error', (code, msg) => { failed = true; onError?.(`${msg} (${code})`); });
  sdk.useMediaStream(stream);
  await sdk.start(); heard = performance.now(); // a bad key or no network fails here, and the caller shows why

  // The SDK stops after a long spell of low frame rate, and after one gap of more than 2 s it refuses every
  // later frame. A call outlives both, so a session that failed or went quiet is reset and started again.
  const watch = async () => {
    if (failed || performance.now() - heard > SILENT) {
      onError?.('Restarting the reader'); let wait = 0;
      try { await sdk.reset(); failed = false; seen = 0; await sdk.start(); } catch (e) { onError?.(e.message); failed = true; wait = RETRY; }
      heard = performance.now(); if (wait) await new Promise((ok) => setTimeout(ok, wait));
    }
    setTimeout(watch, 1000);
  };
  watch();
};
