// On-device speech-to-text for mCORE Voice. One job at a time, in a background worker.
// The worker keeps one model loaded; it is dropped after 5 idle minutes to give the memory back,
// and after any error (a failed model load breaks every later load in the same worker).
import * as models from './stt-models.js';
export { models };

const IDLE_MS = 5 * 60 * 1000;
let worker = null, seq = 0, idleTimer = 0;
const jobs = new Map();
let chain = Promise.resolve();

function dropWorker() { if (worker) { worker.terminate(); worker = null; } clearTimeout(idleTimer); }

function getWorker() {
    clearTimeout(idleTimer);
    if (worker) return worker;
    worker = new Worker(new URL('./stt-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
        const j = jobs.get(data.id); if (!j) return;
        if (data.type === 'progress') { j.onProgress?.(data.text); return; }
        jobs.delete(data.id);
        if (data.type === 'done') j.resolve(data); else { dropWorker(); j.reject(new Error(data.message)); }
        if (!jobs.size) idleTimer = setTimeout(dropWorker, IDLE_MS);
    };
    worker.onerror = e => { for (const j of jobs.values()) j.reject(new Error(e.message || 'speech-to-text stopped')); jobs.clear(); dropWorker(); };
    return worker;
}

async function toPcm(blob) {
    const ctx = new AudioContext({ sampleRate: 16000 });
    try {
        const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
        const out = new Float32Array(buf.length);
        for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) out[i] += d[i] / buf.numberOfChannels; }
        return out;
    } finally { ctx.close().catch(() => {}); }
}

// What the worker needs for a model on this phone: { id, device, dtype, label }, or null.
export async function specFor(model) {
    const build = await models.buildFor(model);
    if (!build) return null;
    const b = model.builds[build];
    return { id: model.id, device: b.device, dtype: b.dtype, build, label: `${model.id} ${build}` };
}

function send(msg, transfer, onProgress) {
    const id = ++seq;
    return new Promise((resolve, reject) => {
        jobs.set(id, { resolve, reject, onProgress });
        getWorker().postMessage({ ...msg, id }, transfer);
    });
}

function queue(run) {
    const p = chain.then(run, run);
    chain = p.catch(() => {});
    return p;
}

// Resolves { text, model, ms }. Jobs run one after another. spec from specFor().
export function transcribe(blob, spec, onProgress) {
    return queue(async () => {
        onProgress?.('Reading the recording...');
        const pcm = await toPcm(blob);
        return send({ type: 'job', pcm, spec }, [pcm.buffer], onProgress);
    });
}

// Start loading a model in the background (e.g. while the carrier is still talking). Never throws.
export function warm(spec) {
    return queue(() => send({ type: 'warm', spec }, [])).catch(() => {});
}

// Forget the loaded model (e.g. after its files were deleted).
export function unload() { if (!jobs.size) dropWorker(); }
