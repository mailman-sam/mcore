// mCORE Voice speech-to-text worker. Runs entirely on this phone: the model and engine are files
// of this site (stt/), and fetching from anywhere else is switched off.
import { pipeline, env } from './stt/transformers.min.js';

env.allowRemoteModels = false;            // never Hugging Face or any CDN
env.allowLocalModels = true;
env.localModelPath = './stt/models/';     // must stay RELATIVE: with a full URL the library skips local files
env.useBrowserCache = false;              // the service worker keeps stt/ for offline use
env.backends.onnx.wasm.wasmPaths = new URL('./stt/', self.location.href).href;

let pipe = null, pipeKey = '';

const rms = a => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * a[i]; return Math.sqrt(s / Math.max(1, a.length)); };

// Pieces of at most MAX seconds, cut at the quietest 0.3 s between MIN and MAX seconds into each piece.
// Each piece is transcribed on its own: the library's overlapping-chunk merge invented words in testing.
function splitAtPauses(pcm, sr, MIN = 6, MAX = 15) {
    const hop = Math.round(sr * 0.03), half = 5;
    const frames = Math.floor(pcm.length / hop);
    const e = new Float32Array(frames);
    for (let f = 0; f < frames; f++) e[f] = rms(pcm.subarray(f * hop, (f + 1) * hop));
    const sm = new Float32Array(frames);
    for (let f = 0; f < frames; f++) { let s = 0, n = 0; for (let k = Math.max(0, f - half); k < Math.min(frames, f + half); k++) { s += e[k]; n++; } sm[f] = s / n; }
    const segs = []; let start = 0;
    while (pcm.length - start > MAX * sr) {
        const f0 = Math.floor((start + MIN * sr) / hop), f1 = Math.floor((start + MAX * sr) / hop);
        let best = f0; for (let f = f0; f < f1; f++) if (sm[f] < sm[best]) best = f;
        segs.push([start, best * hop]); start = best * hop;
    }
    segs.push([start, pcm.length]);
    return segs;
}

// Load (or reuse) the model the page asked for. spec = { id, device, dtype, label }.
async function getPipe(spec, say) {
    const key = JSON.stringify([spec.id, spec.device, spec.dtype]);
    if (pipe && pipeKey === key) return pipe;
    if (pipe) { try { await pipe.dispose(); } catch { /* ignore */ } pipe = null; pipeKey = ''; }
    say('Getting speech-to-text ready...');
    pipe = await pipeline('automatic-speech-recognition', spec.id, { device: spec.device, dtype: spec.dtype });
    pipeKey = key;
    return pipe;
}

self.onmessage = async ({ data }) => {
    const { id, pcm, spec } = data;
    const say = text => self.postMessage({ id, type: 'progress', text });
    try {
        const p = await getPipe(spec, say);
        if (data.type === 'warm') { self.postMessage({ id, type: 'done', text: '', model: spec.label, ms: 0 }); return; }
        const t0 = performance.now();
        const segs = splitAtPauses(pcm, 16000);
        const texts = [];
        for (const [k, [a, b]] of segs.entries()) {
            say(segs.length > 1 ? `Transcribing part ${k + 1} of ${segs.length}...` : 'Transcribing...');
            const piece = pcm.subarray(a, b);
            if (rms(piece) < 0.003) continue;     // silence
            const o = await p(piece);
            texts.push((o.text || '').trim());
        }
        self.postMessage({ id, type: 'done', text: texts.filter(Boolean).join(' '), model: spec.label, ms: Math.round(performance.now() - t0) });
    } catch (e) {
        self.postMessage({ id, type: 'error', message: String((e && e.message) || e) });
    }
};
