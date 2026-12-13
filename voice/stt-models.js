// mCORE Voice speech-to-text models: which ones exist, which are on this phone, download, update and delete.
// The speech ENGINE ships with mCORE (big files in 20 MB parts, joined here). The MODELS come straight from
// Hugging Face, where they are published. Every file is kept in the cache 'voice-stt-1' at a local address
// (stt/models/<id>/...), so the worker loads them the same way online or offline.
// Before a model on the phone is used, it is compared with Hugging Face's current files when there is signal.
// Offline, the copy on the phone is used as it is.

export const CACHE = 'voice-stt-1';
const at = p => new URL(p, import.meta.url).href;
const local = (model, path) => at(`stt/models/${model.id}/${path}`);
const recordUrl = model => local(model, '.installed.json');   // which Hugging Face version each file came from

let manifest = null;
export async function getManifest() {
    if (!manifest) {
        const r = await fetch(at('stt-models.json'));
        if (!r.ok) throw new Error('could not read the model list');
        manifest = await r.json();
    }
    return manifest;
}

// Advice shown on each model card. Plain words for carriers.
export const ADVICE = {
    quick: 'Smallest and fastest. Fine for short notes in a quiet truck. Can trip on numbers and street names in noise.',
    balanced: 'Better with numbers, street names and road noise. A bigger download, a few seconds slower.',
    best: 'Most accurate. Biggest download and the slowest to start. Needs a phone with a strong graphics chip.',
};

let gpuPromise = null;
// true if this browser can run models on the graphics chip (WebGPU).
export function hasGpu() {
    if (!gpuPromise) gpuPromise = (async () => {
        try { return !!(navigator.gpu && await navigator.gpu.requestAdapter()); } catch { return false; }
    })();
    return gpuPromise;
}

// The build this phone uses for a model: 'gpu' when it can, else 'cpu', else null (model not usable here).
export async function buildFor(model) {
    if (model.builds.gpu && await hasGpu()) return 'gpu';
    return model.builds.cpu ? 'cpu' : null;
}

export async function modelByTier(tier) {
    return (await getManifest()).models.find(m => m.tier === tier) || null;
}

async function cachedSet(cache) { return new Set((await cache.keys()).map(r => r.url)); }

async function readRecord(cache, model) {
    try { const r = await cache.match(recordUrl(model)); return r ? await r.json() : { files: {} }; } catch { return { files: {} }; }
}

// Is every file of this model's build (plus the engine) on the phone?
export async function isDownloaded(model, build) {
    const m = await getManifest();
    const have = await cachedSet(await caches.open(CACHE));
    return m.engine.every(f => have.has(at(f.path))) && model.builds[build].files.every(p => have.has(local(model, p)));
}

// Bytes on the phone for each model (all of its builds) and for the shared engine.
export async function storageUse() {
    const m = await getManifest(), cache = await caches.open(CACHE);
    const size = async url => { const r = await cache.match(url); return r ? Number(r.headers.get('Content-Length')) || (await r.clone().blob()).size : 0; };
    const out = { engine: 0, models: {} };
    for (const f of m.engine) out.engine += await size(at(f.path));
    for (const x of m.models) { let s = 0; for (const f of x.files) s += await size(local(x, f.path)); out.models[x.tier] = s; }
    return out;
}

// The model's current files on Hugging Face: { sha, files: Map(path -> { size, id }) }.
async function hfInfo(model) {
    const m = await getManifest(), ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
    try {
        const r = await fetch(`${m.hf}/api/models/${model.repo}?blobs=true`, { signal: ctl.signal, cache: 'no-store' });
        if (!r.ok) throw new Error(`Hugging Face answered ${r.status}`);
        const d = await r.json();
        return { sha: d.sha, files: new Map(d.siblings.map(s => [s.rfilename, { size: s.size, id: s.lfs ? s.lfs.sha256 : s.blobId }])) };
    } finally { clearTimeout(t); }
}

// Compare the phone's copy with Hugging Face. Resolves { state, bytes }:
// 'current', 'update' (bytes = what the update downloads), 'offline' or 'unknown' (could not check: use what's here).
const checked = new Map();     // model id -> { at, result }: one check per 10 minutes is enough
export async function checkUpdate(model, build) {
    if (!navigator.onLine) return { state: 'offline' };
    const key = `${model.id}|${build}`, c = checked.get(key);
    if (c && Date.now() - c.at < 600000) return c.result;
    let result;
    try {
        const info = await hfInfo(model), cache = await caches.open(CACHE), rec = await readRecord(cache, model);
        const changed = model.builds[build].files.filter(p => !info.files.has(p) || rec.files[p] !== info.files.get(p).id);
        result = changed.length ? { state: 'update', bytes: changed.reduce((s, p) => s + (info.files.get(p)?.size || 0), 0) } : { state: 'current' };
    } catch { result = { state: 'unknown' }; }
    checked.set(key, { at: Date.now(), result });
    return result;
}

async function sha256(buf) {
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(b => b.toString(16).padStart(2, '0')).join('');
}

const typeOf = p => p.endsWith('.json') ? 'application/json' : p.endsWith('.wasm') ? 'application/wasm'
    : /\.m?js$/.test(p) ? 'text/javascript' : 'application/octet-stream';

// Read a response body, counting bytes as they arrive.
async function readAll(r, onBytes) {
    const reader = r.body.getReader(), chunks = [];
    for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); onBytes(value.length); }
    return new Blob(chunks);
}

// Download one build of a model, or just its changed files when it is already here (an update),
// plus the engine if it is missing. onProgress({ loaded, total, mbps }). Needs signal.
export async function download(model, build, onProgress, signal) {
    const m = await getManifest(), cache = await caches.open(CACHE), have = await cachedSet(cache);
    let info;
    try { info = await hfInfo(model); } catch { throw new Error('could not reach Hugging Face. Connect to the internet and try again.'); }
    const rec = await readRecord(cache, model);
    const engineTodo = m.engine.filter(f => !have.has(at(f.path)));
    const modelTodo = model.builds[build].files.filter(p => {
        if (!info.files.has(p)) throw new Error(`Hugging Face no longer has ${p} for this model`);
        return !have.has(local(model, p)) || rec.files[p] !== info.files.get(p).id;
    });
    const total = engineTodo.reduce((s, f) => s + f.size, 0) + modelTodo.reduce((s, p) => s + info.files.get(p).size, 0);
    const t0 = performance.now();
    let loaded = 0;
    const tick = n => { loaded += n; onProgress?.({ loaded, total, mbps: loaded / 1e6 / Math.max(0.5, (performance.now() - t0) / 1000) }); };
    tick(0);
    for (const f of engineTodo) {                       // engine: from mCORE, in parts, each part checked
        const urls = f.parts ? Array.from({ length: f.parts }, (_, i) => at(`${f.path}.part${i}`)) : [at(f.path)];
        const blobs = [];
        for (const [i, url] of urls.entries()) {
            const r = await fetch(url, { cache: 'no-store', signal });
            if (!r.ok) throw new Error(`download failed (${r.status})`);
            const blob = await readAll(r, tick);
            if (await sha256(await blob.arrayBuffer()) !== f.sha256[i]) throw new Error('a downloaded file was damaged. Try again.');
            blobs.push(blob);
        }
        const whole = new Blob(blobs);
        await cache.put(at(f.path), new Response(whole, { headers: { 'Content-Type': typeOf(f.path), 'Content-Length': String(whole.size) } }));
    }
    for (const p of modelTodo) {                        // model: from Hugging Face, pinned to the version just checked
        const want = info.files.get(p);
        const r = await fetch(`${m.hf}/${model.repo}/resolve/${info.sha}/${p}`, { cache: 'no-store', signal });
        if (!r.ok) throw new Error(`download failed (${r.status}) for ${p.split('/').pop()}`);
        const blob = await readAll(r, tick);
        if (blob.size !== want.size) throw new Error(`${p.split('/').pop()} arrived incomplete. Try again.`);
        await cache.put(local(model, p), new Response(blob, { headers: { 'Content-Type': typeOf(p), 'Content-Length': String(blob.size) } }));
        rec.files[p] = want.id;
        rec.sha = info.sha;
        await cache.put(recordUrl(model), new Response(JSON.stringify(rec), { headers: { 'Content-Type': 'application/json' } }));
    }
    checked.delete(`${model.id}|${build}`);
}

// Remove every file of a model. The shared engine goes too when no model is left.
export async function remove(model) {
    const m = await getManifest(), cache = await caches.open(CACHE);
    for (const f of model.files) await cache.delete(local(model, f.path));
    await cache.delete(recordUrl(model));
    for (const k of [...checked.keys()]) if (k.startsWith(model.id + '|')) checked.delete(k);
    const have = await cachedSet(cache);
    const anyLeft = m.models.some(x => x.files.some(f => /\.onnx$/.test(f.path) && have.has(local(x, f.path))));
    if (!anyLeft) for (const f of m.engine) await cache.delete(at(f.path));
}
