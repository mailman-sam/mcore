// mCORE Voice: tap the home-screen icon, talk, tap STOP.
// Everything stays in this browser. Location is read only at the start and end of a recording.
import * as db from './db.js';
import * as log from './log.js';
import * as stt from './stt.js';
import * as vault from './vault.js';

const MAX_SECONDS = 600;          // hard stop at 10 minutes
const SILENCE_SECONDS = 8;        // optional auto-stop
const SILENCE_RMS = 0.012;
const $ = id => document.getElementById(id);
const CATEGORIES = ['Delay', 'Instruction', 'Safety', 'Route note'];
let lastSavedId = null;

let rec = null;                   // the recording in progress
let starting = false;
let installPrompt = null;
let objectUrls = [];
let labels = new Map();
let transcripts = new Map();
let vaultOn = false;              // cached: is the lock turned on
let afterUnlock = null;           // the view to open once unlocked

// ---------- views ----------
function show(name) {
    if (name === 'notes' && vaultOn && !vault.isUnlocked()) { afterUnlock = 'notes'; name = 'unlock'; }
    if (name === 'unlock') { $('unlock-status').textContent = ''; $('unlock-pass').value = ''; $('unlock-newpass').hidden = true; setTimeout(() => $('unlock-pass').focus(), 50); }
    document.querySelectorAll('.view').forEach(v => { v.hidden = v.id !== `view-${name}`; });
    if (name === 'notes') renderNotes();
    if (name === 'settings') renderSettings();
    window.scrollTo(0, 0);
}
document.addEventListener('click', e => {
    const go = e.target.closest('[data-go]');
    if (go) show(go.dataset.go);
});

// ---------- formatting ----------
const pad = n => String(n).padStart(2, '0');
const clock = s => `${Math.floor(s / 60)}:${pad(Math.floor(s % 60))}`;
function localWhen(iso, tz) {
    const d = new Date(iso);
    const opt = { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' };
    try { return d.toLocaleString(undefined, tz ? { ...opt, timeZone: tz } : opt); } catch { return d.toLocaleString(); }
}
function timeOnly(iso, tz) {
    const opt = { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' };
    try { return new Date(iso).toLocaleTimeString(undefined, tz ? { ...opt, timeZone: tz } : opt); } catch { return new Date(iso).toLocaleTimeString(); }
}
function fileStamp(iso) {
    const d = new Date(iso);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}
function extFor(mime) { return /mp4|m4a|aac/.test(mime || '') ? 'm4a' : /ogg/.test(mime || '') ? 'ogg' : 'webm'; }
function geoText(g) { return g ? `location within ${g.accuracy_m} m` : 'no location'; }

// ---------- location: one reading, never a watch ----------
function readLocation(maximumAge, timeout) {
    return new Promise(resolve => {
        if (!('geolocation' in navigator)) return resolve(null);
        navigator.geolocation.getCurrentPosition(
            p => resolve({ lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6),
                           accuracy_m: Math.round(p.coords.accuracy), at: new Date(p.timestamp).toISOString() }),
            () => resolve(null),
            { enableHighAccuracy: true, maximumAge, timeout });
    });
}
const within = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);

// ---------- recording ----------
function pickMime() {
    if (typeof MediaRecorder === 'undefined') return '';
    return ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported(t)) || '';
}

async function micGranted() {
    try { return (await navigator.permissions.query({ name: 'microphone' })).state === 'granted'; }
    catch { return false; }       // Safari / older browsers: cannot tell, so ask for a tap
}

async function startRecording(launchedBy) {
    if (rec || starting) return;
    starting = true;
    let stream;
    try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (err) {
        starting = false;
        showReady(err && err.name === 'NotAllowedError'
            ? 'Microphone is blocked. Allow it in your browser\'s site settings, then tap the button.'
            : 'Could not start the microphone. Tap the button to try again.');
        return;
    }
    const mime = pickMime();
    const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    const started = new Date();
    const note = {
        id: (crypto.randomUUID && crypto.randomUUID()) || `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        status: 'recording', started_at: started.toISOString(),
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone || null, utc_offset_min: -started.getTimezoneOffset(),
        mime: recorder.mimeType || mime || 'audio/webm', launched_by: launchedBy || 'button',
        geo_start: null, geo_end: null, interruptions: 0,
    };
    // Lock on: every one-second piece is encrypted before it is stored, so a crash keeps only encrypted audio.
    const v = await vault.getVault();
    let seal = null;
    if (v) { seal = await vault.newSealKey(v.pub); note.audio_epk = seal.epk; note.audio_to = v.pub; }
    await db.putNote(note);
    rec = { note, recorder, stream, seal, vaultPub: v ? v.pub : null, plainGeoStart: null, t0: performance.now(), seq: 0,
            writes: Promise.resolve(), parts: [], silentFor: 0, heardVoice: false, ended: false };
    starting = false;

    recorder.ondataavailable = e => {
        if (!e.data || !e.data.size) return;
        rec.parts.push(e.data);
        const seq = rec.seq++, sk = rec.seal, data = e.data;
        rec.writes = rec.writes.then(async () => {
            if (sk) { const part = await vault.sealPart(sk.key, data); await db.putChunk(note.id, seq, part.data, part.iv); }
            else await db.putChunk(note.id, seq, data);
        }).catch(() => {});
    };
    recorder.start(1000);         // a chunk every second goes straight to storage

    $('rec-gps').textContent = 'Getting location...';
    $('rec-timer').textContent = '0:00';
    const mine = rec;
    rec.geoStart = readLocation(10000, 12000).then(async g => {
        if (mine.ended) return g;                 // too late: the note is already saved and fingerprinted
        mine.plainGeoStart = g;
        note.geo_start = mine.vaultPub ? await vault.sealGeo(mine.vaultPub, g) : g;
        updateGps();
        if (g) db.putNote(note).catch(() => {});  // so a crash still keeps the location
        return g;
    });
    try { rec.wake = await navigator.wakeLock.request('screen'); } catch { rec.wake = null; }
    startMeter(stream);
    rec.tick = setInterval(tick, 200);
    rec.silenceStop = await db.getSetting('silenceStop', false);
    $('rec-autostop').textContent = rec.silenceStop ? `Stops by itself after ${SILENCE_SECONDS} seconds of silence.` : '';
    show('recording');
    warmIfAuto();
}

function updateGps() {
    if (!rec) return;
    const g = rec.plainGeoStart;
    $('rec-gps').textContent = g ? `Location saved (within ${g.accuracy_m} m)` : 'No location yet (still recording)';
}

function startMeter(stream) {
    try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const src = ctx.createMediaStreamSource(stream);
        const an = ctx.createAnalyser(); an.fftSize = 1024; src.connect(an);
        rec.audio = { ctx, an, buf: new Float32Array(an.fftSize) };
    } catch { rec.audio = null; }
}

function tick() {
    if (!rec) return;
    const secs = (performance.now() - rec.t0) / 1000;
    $('rec-timer').textContent = clock(secs);
    if (rec.audio) {
        rec.audio.an.getFloatTimeDomainData(rec.audio.buf);
        let sum = 0; for (const v of rec.audio.buf) sum += v * v;
        const rms = Math.sqrt(sum / rec.audio.buf.length);
        $('rec-meter-fill').style.width = `${Math.min(100, rms * 600)}%`;
        if (rms > SILENCE_RMS) { rec.silentFor = 0; rec.heardVoice = true; } else rec.silentFor += 0.2;
        if (rec.silenceStop && rec.heardVoice && rec.silentFor >= SILENCE_SECONDS) return stopRecording('silence');
    }
    if (secs >= MAX_SECONDS) stopRecording('time limit');
}

async function stopRecording(reason) {
    if (!rec || rec.ended) return;
    const r = rec; r.ended = true;
    clearInterval(r.tick);
    $('btn-stop').disabled = true;
    $('rec-gps').textContent = 'Saving...';
    const stopped = new Promise(res => { r.recorder.onstop = res; });
    try { r.recorder.stop(); } catch { /* already stopped */ }
    await within(stopped, 3000);
    r.stream.getTracks().forEach(t => t.stop());
    if (r.audio) r.audio.ctx.close().catch(() => {});
    if (r.wake) r.wake.release().catch(() => {});
    const ended = new Date();
    const [geoEnd] = await Promise.all([within(readLocation(0, 6000), 6500), within(r.geoStart, 1500), r.writes]);
    const note = r.note;
    note.geo_end = r.vaultPub ? await vault.sealGeo(r.vaultPub, geoEnd) : geoEnd;
    note.ended_at = ended.toISOString();
    note.duration_sec = Math.round((performance.now() - r.t0) / 1000);
    note.stop_reason = reason || 'stop button';
    const plain = new Blob(r.parts, { type: note.mime });
    note.audio_bytes = plain.size;
    const plainSha = await log.sha256Hex(plain);
    if (r.vaultPub) { note.audio_enc = await vault.sealAudio(r.vaultPub, plain, note.mime); note.audio = null; delete note.audio_epk; delete note.audio_to; }
    else note.audio = plain;
    note.status = 'saved';
    await db.putNote(note);
    await log.logNote(note, 'saved', plainSha);
    await db.clearChunks(note.id);
    rec = null;
    lastSavedId = note.id;
    resetSavedLabel();
    $('saved-transcript').textContent = '';
    if (await db.getSetting('sttAuto', false) && await sttReadySpec()) {
        $('saved-transcript').textContent = 'Transcribing on this phone...';
        const savedNote = note;
        // The plain audio is still in memory here, so this works with the lock on too (the transcript is then sealed).
        transcribeNote(savedNote, () => {}, null, plain).then(e => {
            if (lastSavedId === savedNote.id) $('saved-transcript').textContent = e ? `Transcript: ${e.plain || '(no words recognized)'}` : 'Could not transcribe. Try again from My notes.';
        });
    }
    $('btn-stop').disabled = false;
    $('saved-detail').textContent = `${clock(note.duration_sec)} at ${localWhen(note.started_at, note.tz)}, ${geoText(r.plainGeoStart || geoEnd)}` +
        (reason === 'silence' ? '. Stopped after silence.' : reason === 'time limit' ? '. Reached the 10-minute limit.' : '');
    show('saved');
}

// A recording cut off by a crash, a killed app or a dead battery is rebuilt from its saved chunks.
async function recoverUnfinished() {
    for (const n of await db.allNotes()) {
        if (n.status !== 'recording' || (rec && rec.note.id === n.id)) continue;
        const rows = await db.chunkRows(n.id);
        if (rows.some(x => x.iv)) {               // recorded with the lock on: keep the encrypted pieces as they are
            n.audio_enc = { epk: n.audio_epk, to: n.audio_to || null, mime: n.mime, parts: rows.map(x => ({ iv: x.iv, data: x.blob })) };
            n.audio = null; delete n.audio_epk; delete n.audio_to;
        } else n.audio = new Blob(rows.map(x => x.blob), { type: n.mime });
        n.audio_bytes = rows.reduce((t, x) => t + x.blob.size, 0);
        n.duration_sec = rows.length;             // about one chunk per second
        n.status = 'recovered';
        n.stop_reason = 'app closed while recording';
        await db.putNote(n);
        await log.logNote(n, 'recovered');
        await db.clearChunks(n.id);
    }
}

document.addEventListener('visibilitychange', () => {
    if (rec && document.visibilityState === 'hidden') rec.note.interruptions++;
    if (rec && document.visibilityState === 'visible' && !rec.wake) {
        navigator.wakeLock?.request('screen').then(w => { if (rec) rec.wake = w; }).catch(() => {});
    }
});

// ---------- ready / welcome ----------
function showReady(hint) {
    $('ready-hint').textContent = hint || '';
    show('ready');
}

async function allowEverything() {
    const st = $('welcome-status');
    st.textContent = 'Asking for the microphone...';
    try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: true });
        s.getTracks().forEach(t => t.stop());
    } catch {
        st.textContent = 'The microphone was not allowed. mCORE Voice needs it to record. You can allow it in the browser\'s site settings.';
        return;
    }
    st.textContent = 'Asking for location...';
    await readLocation(60000, 15000);
    await askPersist();
    await db.setSetting('welcomed', true);
    welcomedFlag = true;
    showReady(installed()
        ? 'All set. From now on, tapping the mCORE Voice icon starts recording right away.'
        : 'All set. Add mCORE Voice to your home screen (Settings, from My notes) so one tap on the icon starts recording.');
}

async function askPersist() {
    try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch { /* ignore */ }
    return false;
}

const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

// ---------- notes ----------
async function renderNotes() {
    objectUrls.forEach(u => URL.revokeObjectURL(u)); objectUrls = [];
    const list = $('notes-list');
    const notes = (await db.allNotes()).filter(n => n.status !== 'recording');
    let persisted = false, used = '';
    try { persisted = await navigator.storage.persisted(); } catch { /* ignore */ }
    try { const e = await navigator.storage.estimate(); used = `${(e.usage / 1048576).toFixed(1)} MB used`; } catch { /* ignore */ }
    const last = await db.getSetting('lastBackup', null);
    $('storage-line').textContent = `${notes.length} note${notes.length === 1 ? '' : 's'}${used ? `, ${used}` : ''}. ` +
        (last ? `Last backup ${relTime(last)}.` : 'Not backed up yet.') +
        (persisted ? '' : ' This browser may clear its storage, so back up now and then.');
    const entries = await db.allLog();
    const check = await log.verify(entries);
    const lc = $('log-check');
    lc.className = `log-check ${check.ok ? 'ok' : 'bad'}`;
    lc.textContent = check.ok
        ? `Tamper check: OK. ${check.count} log entr${check.count === 1 ? 'y' : 'ies'}, nothing changed since it was saved.`
        : `Tamper check: PROBLEM. ${check.problems.join('; ')}.`;
    labels = log.labelsByNote(entries);
    transcripts = log.transcriptsByNote(entries);
    if (!notes.length) { list.innerHTML = '<p class="empty">No notes yet.</p>'; return; }
    // One collapsed section per day, newest first. Today starts open.
    const days = new Map();
    for (const n of notes) {
        const k = dayKey(n.started_at, n.tz);
        if (!days.has(k)) days.set(k, []);
        days.get(k).push(n);
    }
    const today = dayKey(new Date().toISOString(), null);
    list.replaceChildren(...[...days].map(([k, dn]) => daySection(k, dn, k === today)));
}

function dayKey(iso, tz) {
    const opt = { year: 'numeric', month: '2-digit', day: '2-digit' };
    let parts;
    try { parts = new Intl.DateTimeFormat('en-CA', tz ? { ...opt, timeZone: tz } : opt).format(new Date(iso)); }
    catch { parts = new Intl.DateTimeFormat('en-CA', opt).format(new Date(iso)); }
    return parts;                                  // YYYY-MM-DD in the note's own time zone
}

function daySection(key, dayNotes, open) {
    const det = document.createElement('details'); det.className = 'day';
    const sum = document.createElement('summary');
    const [y, m, d] = key.split('-').map(Number);
    const label = new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
    const total = dayNotes.reduce((a, n) => a + (n.duration_sec || 0), 0);
    const title = document.createElement('span'); title.className = 'day-title'; title.textContent = label;
    const info = document.createElement('span'); info.className = 'day-info';
    info.textContent = `${dayNotes.length} note${dayNotes.length === 1 ? '' : 's'}, ${clock(total)}`;
    sum.append(title, info);
    det.append(sum);
    const body = document.createElement('div'); body.className = 'day-body';
    det.append(body);
    const fill = () => {
        if (body.childElementCount) return;
        const ordered = [...dayNotes].reverse();                    // oldest first within a day
        const share = document.createElement('button'); share.type = 'button'; share.className = 'big-btn share-day';
        share.textContent = 'Share this day (Drive, email...)';
        share.addEventListener('click', () => shareDay(label, ordered, share));
        const packet = document.createElement('a'); packet.className = 'big-btn share-day'; packet.href = `packet.html?day=${key}`;
        packet.textContent = 'Steward packet (print or PDF)';
        body.append(...ordered.map(noteCard), packet, share);
    };
    det.addEventListener('toggle', () => { if (det.open) fill(); });
    if (open) { det.open = true; fill(); }
    return det;
}

function noteCard(n) {
    const el = document.createElement('article'); el.className = 'note';
    const head = document.createElement('div'); head.className = 'note-head';
    const when = document.createElement('span'); when.textContent = timeOnly(n.started_at, n.tz);
    const len = document.createElement('span'); len.textContent = clock(n.duration_sec || 0);
    head.append(when, len);
    const meta = document.createElement('div'); meta.className = 'note-meta';
    const geoP = vault.geoOf(n.geo_start || n.geo_end);
    meta.textContent = '...';
    geoP.then(g => { meta.textContent = g ? `${g.lat}, ${g.lng} (within ${g.accuracy_m} m)` : (vault.isSealed(n.geo_start || n.geo_end) ? 'Location locked' : 'No location'); });
    el.append(head, meta);
    const lab = labels.get(n.id);
    const labLine = document.createElement('div'); labLine.className = 'note-label';
    if (lab && (lab.category || lab.text || lab.text_enc)) {
        if (lab.category) { const c = document.createElement('span'); c.className = 'cat'; c.textContent = lab.category; labLine.append(c); }
        if (lab.text || lab.text_enc) { const t = document.createElement('span'); t.className = 'note-text'; log.labelText(lab).then(x => { t.textContent = x; }); labLine.append(t); }
        if (lab.changes) { const h = document.createElement('span'); h.className = 'note-meta'; h.textContent = ` (changed ${lab.changes}x, earlier versions kept)`; labLine.append(h); }
        el.append(labLine);
    }
    if (n.status === 'recovered') {
        const t = document.createElement('span'); t.className = 'tag'; t.textContent = 'Recovered after the app closed';
        el.append(t);
    }
    const tr = document.createElement('div'); tr.className = 'transcript';
    const showTranscript = e => {
        tr.replaceChildren();
        const h = document.createElement('div'); h.className = 'tr-head'; h.textContent = 'Machine transcript (may have mistakes; the recording is the record)';
        const p = document.createElement('p');
        if (e.plain !== undefined) p.textContent = e.plain || '(no words recognized)';
        else log.transcriptText(e).then(x => { p.textContent = x || '(no words recognized)'; });
        tr.append(h, p); tr.hidden = false;
    };
    tr.hidden = true;
    if (transcripts.has(n.id)) showTranscript(transcripts.get(n.id));
    el.append(tr);
    if ((n.audio && n.audio.size) || n.audio_enc) {
        const a = document.createElement('audio'); a.controls = true; a.preload = 'none';
        const actions = document.createElement('div'); actions.className = 'note-actions';
        const dl = document.createElement('a'); dl.download = `mcore-voice-${fileStamp(n.started_at)}.${extFor(n.mime)}`; dl.textContent = 'Download audio';
        actions.append(dl);
        vault.audioOf(n).then(b => {
            if (!b) { dl.textContent = 'Audio locked'; dl.removeAttribute('download'); return; }
            const url = URL.createObjectURL(b); objectUrls.push(url); a.src = url; dl.href = url;
        });
        geoP.then(g => {
            if (!g) return;
            const m = document.createElement('a'); m.href = `https://www.openstreetmap.org/?mlat=${g.lat}&mlon=${g.lng}#map=18/${g.lat}/${g.lng}`;
            m.target = '_blank'; m.rel = 'noopener noreferrer'; m.textContent = 'Map';
            dl.after(m);
        });
        const lb = document.createElement('button'); lb.type = 'button'; lb.textContent = lab ? 'Change label' : 'Label';
        lb.addEventListener('click', () => { if (!el.querySelector('.label-editor')) el.append(labelEditor(n.id, lab, () => renderNotes())); });
        const del = document.createElement('button'); del.type = 'button'; del.textContent = 'Delete';
        del.addEventListener('click', async () => {
            if (!confirm('Delete this note and its audio? The log keeps a record that it existed and was deleted.')) return;
            await log.logDelete(n); await db.deleteNote(n.id); renderNotes();
        });
        actions.append(lb);
        if (!transcripts.has(n.id)) {
            const tb = document.createElement('button'); tb.type = 'button'; tb.textContent = 'Transcribe';
            tb.addEventListener('click', async () => {
                tb.disabled = true;
                const spec = await ensureModel(t => { tb.textContent = t; });
                if (!spec) { tb.disabled = false; if (!/^Download stopped|needs a phone|^No signal/.test(tb.textContent)) tb.textContent = 'Transcribe'; return; }
                const r = await transcribeNote(n, t => { tb.textContent = t; }, spec);
                if (r) { showTranscript(r); tb.remove(); }
                else { tb.disabled = false; tb.textContent = 'Transcribe (try again)'; }
            });
            actions.append(tb);
        }
        actions.append(del);
        el.append(a, actions);
    }
    return el;
}

// ---------- speech-to-text ----------
// The carrier picks a model in Settings (Quick / Balanced / Best). Files are downloaded once, after asking.
const mb = b => `${Math.max(1, Math.round(b / 1e6))} MB`;

async function currentModel() {
    const tier = await db.getSetting('sttTier', 'quick');
    return (await stt.models.modelByTier(tier)) || (await stt.models.modelByTier('quick'));
}

// The chosen model's worker spec if it is downloaded and usable on this phone, else null.
async function sttReadySpec() {
    try {
        const m = await currentModel(), spec = await stt.specFor(m);
        return spec && await stt.models.isDownloaded(m, spec.build) ? spec : null;
    } catch { return null; }
}

// While a note is being recorded, load the model so the transcript is quick when it stops.
// Also look for a newer version in the background (no questions while recording).
async function warmIfAuto() {
    if (!(await db.getSetting('sttAuto', false))) return;
    const spec = await sttReadySpec();
    if (!spec) return;
    stt.warm(spec);
    currentModel().then(m => stt.models.checkUpdate(m, spec.build)).catch(() => {});
}

const WHERE = 'Speech models come from Hugging Face (huggingface.co), the site that publishes them. Your recordings never leave this phone.';

// Make sure the chosen model is on the phone and up to date, asking before any download. Returns the spec or null.
// Offline: a model already here is used as it is; one that was never downloaded needs signal once.
async function ensureModel(onProgress) {
    const m = await currentModel(), spec = await stt.specFor(m);
    if (!spec) { onProgress?.(`${m.name} needs a phone with WebGPU. Pick another model in Settings.`); return null; }
    const get = async () => {
        try {
            await stt.models.download(m, spec.build, p => onProgress?.(`Downloading ${m.name} model: ${mb(p.loaded)} of ${mb(p.total)} (${p.mbps.toFixed(1)} MB/s)`));
            stt.unload();
            return true;
        } catch (err) { onProgress?.(`Download stopped: ${err.message}`); return false; }
    };
    if (await stt.models.isDownloaded(m, spec.build)) {
        onProgress?.('Checking for a newer model...');
        const u = await stt.models.checkUpdate(m, spec.build);
        if (u.state === 'update' && confirm(`A newer version of the ${m.name} speech model is out (${mb(u.bytes)} to download). Get it before transcribing? Cancel uses the one on this phone.`)) {
            if (!(await get())) onProgress?.('Update stopped. Using the model on this phone.');
        }
        return spec;
    }
    if (!navigator.onLine) { onProgress?.(`No signal. Connect to the internet once to download the ${m.name} model; after that it works offline.`); return null; }
    const use = await stt.models.storageUse();
    const need = m.builds[spec.build].size + (use.engine ? 0 : (await stt.models.getManifest()).engine.reduce((t, f) => t + f.size, 0));
    if (!confirm(`Transcription runs on this phone. The ${m.name} model downloads about ${mb(need)} once (use Wi-Fi if you can). ${WHERE} Continue?`)) return null;
    return (await get()) ? spec : null;
}

// Returns the logged transcript entry, or null on failure.
// plainAudio: pass it when the note's stored audio is encrypted but the plain copy is at hand (just recorded).
// The returned entry carries .plain, the readable text, even when the log entry itself is sealed.
async function transcribeNote(n, onProgress, spec, plainAudio) {
    try {
        spec = spec || await sttReadySpec();
        if (!spec) throw new Error('the speech model is not downloaded');
        const audio = plainAudio || await vault.audioOf(n);
        if (!audio) throw new Error('the recording is locked');
        const r = await stt.transcribe(audio, spec, onProgress);
        const e = { ...(await log.logTranscript(n.id, r.text, r.model, await log.sha256Hex(audio))), plain: r.text };
        transcripts.set(n.id, e);
        return e;
    } catch (err) {
        onProgress?.(`Could not transcribe: ${err.message}`);
        return null;
    }
}

// Label editor: one tap on a category, optional typed note. Each save is a new log entry;
// earlier labels are never overwritten.
function labelEditor(noteId, current, done) {
    const box = document.createElement('div'); box.className = 'label-editor';
    let cat = current ? current.category : null;
    const chips = document.createElement('div'); chips.className = 'chips';
    for (const c of CATEGORIES) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'chip' + (c === cat ? ' on' : ''); b.textContent = c;
        b.addEventListener('click', () => { cat = cat === c ? null : c; chips.querySelectorAll('.chip').forEach(x => x.classList.toggle('on', x.textContent === cat)); });
        chips.append(b);
    }
    const ta = document.createElement('textarea'); ta.rows = 3; ta.maxLength = 1000; ta.value = '';
    if (current) log.labelText(current).then(x => { if (!current.text_enc || vault.isUnlocked()) ta.value = x; });
    ta.placeholder = 'Optional note: what happened, who said what. No customer names or tracking numbers.';
    const row = document.createElement('div'); row.className = 'note-actions';
    const save = document.createElement('button'); save.type = 'button'; save.textContent = 'Save label';
    const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = 'Cancel';
    save.addEventListener('click', async () => { await log.logLabel(noteId, cat, ta.value.trim()); box.remove(); done(); });
    cancel.addEventListener('click', () => box.remove());
    row.append(save, cancel);
    box.append(chips, ta, row);
    return box;
}

function resetSavedLabel() {
    const chips = $('saved-chips');
    chips.replaceChildren(...CATEGORIES.map(c => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = c;
        b.addEventListener('click', async () => {
            if (!lastSavedId) return;
            await log.logLabel(lastSavedId, c, '');
            chips.querySelectorAll('.chip').forEach(x => x.classList.toggle('on', x === b));
            $('saved-label-status').textContent = `Labeled: ${c}`;
        });
        return b;
    }));
    $('saved-label-status').textContent = '';
}

function blobToBase64(blob) {
    return new Promise((res, rej) => {
        const fr = new FileReader();
        fr.onload = () => res(String(fr.result).split(',')[1] || '');
        fr.onerror = () => rej(fr.error);
        fr.readAsDataURL(blob);
    });
}

// Share files through the phone's share menu (Drive, email, Files...). No Google sign-in and no
// server: the phone's own Drive app does the upload. Falls back to downloads where sharing is not offered.
async function shareFiles(files, title) {
    if (navigator.canShare) {
        const pick = files.map(alts => alts.find(f => navigator.canShare({ files: [f] })) || null);
        if (pick.every(Boolean) && navigator.canShare({ files: pick })) {
            try { await navigator.share({ files: pick, title }); return 'shared'; }
            catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; }
        }
    }
    for (const alts of files) {
        const f = alts[0];
        const url = URL.createObjectURL(f);
        const a = document.createElement('a'); a.href = url; a.download = f.name; document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 15000);
    }
    return 'downloaded';
}

async function buildBackup() {
    const notes = (await db.allNotes()).filter(n => n.status !== 'recording');
    const out = [];
    for (const n of notes) {
        const { audio, audio_enc, ...meta } = n;
        out.push({ ...meta, audio_base64: audio && audio.size ? await blobToBase64(audio) : null,
                   audio_enc: audio_enc ? await vault.audioEncToJson(audio_enc) : null });
    }
    // Format 3: with the lock on, audio, locations and typed text stay encrypted in the file; the wrapped
    // key travels with it, so the backup opens only with that lock's passphrase or recovery code.
    const json = JSON.stringify({ app: 'mcore-voice', format: 3, exported_at: new Date().toISOString(), notes: out, log: await db.allLog(),
                                  vault: await vault.getVault(), vault_retired: await vault.retiredRecord() });
    const base = `mcore-voice-backup-${fileStamp(new Date().toISOString())}`;
    // Some phones only share a fixed list of file types; plain text is on every list.
    return [new File([json], `${base}.json`, { type: 'application/json' }), new File([json], `${base}.txt`, { type: 'text/plain' })];
}

async function backup() {
    const btn = $('btn-backup'); btn.disabled = true; btn.textContent = 'Building backup...';
    try {
        const r = await shareFiles([await buildBackup()], 'mCORE Voice backup');
        if (r !== 'cancelled') { await db.setSetting('lastBackup', new Date().toISOString()); renderNotes(); }
    } finally { btn.disabled = false; btn.textContent = 'Back up to Google Drive'; }
}

function audioFileAlts(n) {
    const base = `mcore-voice-${fileStamp(n.started_at)}`;
    const ext = extFor(n.mime);
    const alts = [new File([n.audio], `${base}.${ext}`, { type: n.audio.type || n.mime })];
    if (ext === 'webm') alts.push(new File([n.audio], `${base}.weba`, { type: 'audio/webm' }));
    return alts;
}

async function daySummary(label, dayNotes) {
    const lines = [`mCORE Voice notes, ${label}`, ''];
    for (const n of dayNotes) {
        const g = await vault.geoOf(n.geo_start || n.geo_end);
        const lab = labels.get(n.id), labText = lab ? await log.labelText(lab) : '';
        lines.push(`${timeOnly(n.started_at, n.tz)}  ${clock(n.duration_sec || 0)}  ` +
            (g ? `${g.lat}, ${g.lng} (within ${g.accuracy_m} m)` : 'no location') +
            `  file: mcore-voice-${fileStamp(n.started_at)}.${extFor(n.mime)}` + (n.status === 'recovered' ? '  (recovered after the app closed)' : '') +
            (lab && lab.category ? `  [${lab.category}]` : '') + (labText ? `  "${labText}"` : ''));
        const tr = transcripts.get(n.id);
        if (tr) lines.push(`    Machine transcript (may have mistakes): ${(tr.plain !== undefined ? tr.plain : await log.transcriptText(tr)) || '(no words recognized)'}`);
    }
    lines.push('', 'Times are from the phone clock. Locations are GPS readings taken when each recording started (or stopped, if no reading came in at the start).');
    return lines.join('\n');
}

async function shareDay(label, dayNotes, btn) {
    btn.disabled = true;
    try {
        const files = [];
        for (const n of dayNotes) { const b = await vault.audioOf(n); if (b && b.size) files.push(audioFileAlts({ ...n, audio: b })); }
        const day = dayNotes[0] ? dayKey(dayNotes[0].started_at, dayNotes[0].tz) : 'day';
        files.push([new File([await daySummary(label, dayNotes)], `mcore-voice-${day}-summary.txt`, { type: 'text/plain' })]);
        await shareFiles(files, `mCORE Voice ${label}`);
    } finally { btn.disabled = false; }
}

// Restore a backup. Notes already on this phone are skipped.
// - Phone with no log yet and no other lock: the backup is adopted whole (chain, lock and keys as they were).
// - Otherwise each new note is converted to this phone's state (its lock, or plain) and logged as imported,
//   with its latest label and transcript. A locked backup then needs its passphrase or recovery code.
async function restore(file) {
    const st = $('restore-status');
    try {
        const j = JSON.parse(await file.text());
        if (j.app !== 'mcore-voice' || !Array.isArray(j.notes)) throw new Error('not an mCORE Voice backup');
        const have = new Set((await db.allNotes()).map(n => n.id));
        const localLog = await db.allLog();
        const myVault = await vault.getVault(), bVault = j.vault || null, bRetired = j.vault_retired || null;
        const sameLock = !!(myVault && bVault && myVault.pub.x === bVault.pub.x && myVault.pub.y === bVault.pub.y);
        const adopt = Array.isArray(j.log) && j.log.length && !localLog.length && (!myVault || sameLock);
        const newNotes = j.notes.filter(n => n.id && !have.has(n.id));
        let added = 0, chainMsg = '';
        if (adopt) {
            if (bVault && !myVault) { await vault.adoptFromBackup(bVault, bRetired); vaultOn = true; }
            for (const n of newNotes) { await db.putNote(fromBackupNote(n)); added++; }
            for (const e of j.log) await db.putLog(e);
            const v = await log.verify();
            chainMsg = v.ok ? ' The backup\'s tamper log came with it and checks out.' : ' Warning: the backup\'s tamper log does not check out.';
            if (bVault && !myVault) chainMsg += ' The backup was locked, so this phone now uses its passphrase.';
        } else {
            let keys = [];
            if (hasSealed({ notes: newNotes, log: j.log }) && !sameLock) {
                keys = await vault.backupKeys(bVault, bRetired, $('restore-pass').value);
                if (!keys) throw new Error('this backup is locked. Type its passphrase or recovery code in the box above, then pick the file again');
            } else if (sameLock) {
                if (!vault.isUnlocked()) throw new Error('unlock your notes first (open My notes), then pick the file again');
            }
            const k = sameLock ? undefined : keys;
            const bLabels = log.labelsByNote(Array.isArray(j.log) ? j.log : []);
            const bTrans = log.transcriptsByNote(Array.isArray(j.log) ? j.log : []);
            for (const n of newNotes) {
                const src = fromBackupNote(n);
                const plain = await vault.audioOf(src, k);
                const g0 = await vault.geoOf(src.geo_start, k), g1 = await vault.geoOf(src.geo_end, k);
                const { audio_enc: _e, audio_epk: _p, audio_to: _t, ...note } = src;
                const pub = myVault ? myVault.pub : null;
                note.geo_start = pub ? await vault.sealGeo(pub, g0) : g0;
                note.geo_end = pub ? await vault.sealGeo(pub, g1) : g1;
                if (plain && pub) { note.audio_enc = await vault.sealAudio(pub, plain, note.mime); note.audio = null; } else note.audio = plain;
                await db.putNote(note); added++;
                await log.logNote(note, 'imported', plain ? await log.sha256Hex(plain) : null);
                const l = bLabels.get(n.id);     // carry the latest label across
                if (l && (l.category || l.text || l.text_enc)) await log.logLabel(n.id, l.category, l.text_enc ? await vault.openText(l.text_enc, k) : l.text);
                const t = bTrans.get(n.id);      // and the latest transcript
                if (t) await log.logTranscript(n.id, t.text_enc ? await vault.openText(t.text_enc, k) : t.text, t.model, t.of_audio_sha256);
            }
            if (added) chainMsg = ' They were added to this phone\'s log as imported.';
        }
        $('restore-pass').value = '';
        st.textContent = `Restored ${added} note${added === 1 ? '' : 's'}. ${j.notes.length - added} were already on this phone.${chainMsg}`;
    } catch (e) {
        st.textContent = `Could not restore: ${e.message}.`;
    }
}
// Does any note or log entry in this backup hold encrypted content?
function hasSealed(j) {
    return (j.notes || []).some(n => n.audio_enc || vault.isSealed(n.geo_start) || vault.isSealed(n.geo_end)) ||
           (j.log || []).some(e => e.text_enc);
}
function fromBackupNote(n) {
    const { audio_base64, audio_enc, ...meta } = n;
    const note = { ...meta };
    if (audio_enc) { note.audio_enc = vault.audioEncFromJson(audio_enc); note.audio = null; }
    else note.audio = new Blob([audio_base64 ? Uint8Array.from(atob(audio_base64), c => c.charCodeAt(0)) : new Uint8Array()], { type: meta.mime || 'audio/webm' });
    return note;
}

function relTime(iso) {
    const days = Math.floor((Date.now() - new Date(iso)) / 86400000);
    return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
}

// ---------- lock (optional, off by default) ----------
const MIN_PASS = 8;
const setLockStatus = t => { $('lock-status').textContent = t; };

// Lock turned on: encrypt every stored recording and location. Typed notes and transcripts already in the
// tamper-proof log stay as they were written (the log is append-only); new ones are encrypted.
async function encryptAll(pub, onStep) {
    const notes = (await db.allNotes()).filter(n => n.status !== 'recording');
    let i = 0;
    for (const n of notes) {
        onStep?.(`Locking note ${++i} of ${notes.length}...`);
        const plainAudio = n.audio && n.audio.size ? n.audio : null;
        const needs = plainAudio || (n.geo_start && !vault.isSealed(n.geo_start)) || (n.geo_end && !vault.isSealed(n.geo_end));
        if (!needs) continue;
        const sha = plainAudio ? await log.sha256Hex(plainAudio) : null;
        if (plainAudio) { n.audio_enc = await vault.sealAudio(pub, plainAudio, n.mime); n.audio = null; }
        if (n.geo_start && !vault.isSealed(n.geo_start)) n.geo_start = await vault.sealGeo(pub, n.geo_start);
        if (n.geo_end && !vault.isSealed(n.geo_end)) n.geo_end = await vault.sealGeo(pub, n.geo_end);
        await db.putNote(n);
        await log.logStorage(n, 'encrypted', sha);
    }
}
// Lock turned off: decrypt every stored recording and location (needs the lock open).
async function decryptAll(onStep) {
    const notes = (await db.allNotes()).filter(n => n.status !== 'recording');
    let i = 0;
    for (const n of notes) {
        onStep?.(`Unlocking note ${++i} of ${notes.length}...`);
        if (!n.audio_enc && !vault.isSealed(n.geo_start) && !vault.isSealed(n.geo_end)) continue;
        if (n.audio_enc) { n.audio = await vault.openAudio(n.audio_enc); delete n.audio_enc; }
        if (vault.isSealed(n.geo_start)) n.geo_start = JSON.parse(await vault.openText(n.geo_start.sealed));
        if (vault.isSealed(n.geo_end)) n.geo_end = JSON.parse(await vault.openText(n.geo_end.sealed));
        await db.putNote(n);
        await log.logStorage(n, 'decrypted', n.audio && n.audio.size ? await log.sha256Hex(n.audio) : null);
    }
}

async function renderLock() {
    vaultOn = await vault.isOn();
    $('lock-off').hidden = vaultOn; $('lock-on').hidden = !vaultOn;
    $('lock-setup').hidden = true;
}
function showRecoveryCode(code, then) {
    $('lock-code-text').textContent = code;
    $('lock-code-ack').checked = false;
    $('lock-code').hidden = false;
    $('lock-code').scrollIntoView({ block: 'center' });
    $('btn-lock-code-done').onclick = () => {
        if (!$('lock-code-ack').checked) { setLockStatus('Tick the box once the code is written down.'); return; }
        $('lock-code-text').textContent = ''; $('lock-code').hidden = true; then?.();
    };
}
async function turnLockOn() {
    const p1 = $('lock-pass1').value, p2 = $('lock-pass2').value;
    if (p1.length < MIN_PASS) return setLockStatus(`Use at least ${MIN_PASS} characters. A short sentence is easiest to remember.`);
    if (p1 !== p2) return setLockStatus('The two passphrases are not the same.');
    if (!$('lock-ack').checked) return setLockStatus('Tick the box to confirm you understand what happens if you forget it.');
    $('btn-lock-on').disabled = true;
    try {
        setLockStatus('Making your key...');
        const { vault: v, recoveryCode, pk8 } = await vault.createVault(p1);
        await vault.install(v, pk8);
        vaultOn = true;
        await encryptAll(v.pub, setLockStatus);
        $('lock-pass1').value = $('lock-pass2').value = ''; $('lock-ack').checked = false;
        setLockStatus('Protection is on. Write down your recovery code now: it is shown only once.');
        $('lock-setup').hidden = true; $('lock-off').hidden = true;
        showRecoveryCode(recoveryCode, () => { vault.lock(); renderLock(); setLockStatus('Protection is on. My notes now asks for your passphrase.'); });
    } catch (e) { setLockStatus(`Could not turn it on: ${e.message}`); }
    finally { $('btn-lock-on').disabled = false; }
}
async function turnLockOff() {
    const pass = $('lock-off-pass').value;
    if (!pass) return setLockStatus('Type your passphrase (or recovery code) first.');
    if (!confirm('Turn protection off? Your recordings, locations, typed notes and transcripts will be stored without encryption again, readable by anyone who can open this app on your phone. Backups made from now on are not encrypted either.')) return;
    $('btn-lock-off').disabled = true;
    try {
        if (!(await vault.unlock(pass))) return setLockStatus('That passphrase or code is not right.');
        await decryptAll(setLockStatus);
        if (!(await vault.uninstall(pass))) return setLockStatus('Could not finish turning it off. Your notes are safe; try again.');
        vaultOn = false; $('lock-off-pass').value = '';
        await renderLock();
        setLockStatus('Protection is off. Your notes are stored without encryption again.');
    } catch (e) { setLockStatus(`Could not turn it off: ${e.message}. Your notes are safe; try again.`); }
    finally { $('btn-lock-off').disabled = false; }
}
async function changePass() {
    const o = $('lock-old').value, nw = $('lock-new').value;
    if (nw.length < MIN_PASS) return setLockStatus(`Use at least ${MIN_PASS} characters.`);
    setLockStatus('Changing...');
    if (await vault.rewrap(o, nw)) { setLockStatus('Passphrase changed. Your recovery code still works.'); $('lock-old').value = $('lock-new').value = ''; }
    else setLockStatus('The current passphrase or code is not right.');
}
async function newCode() {
    const pass = $('lock-code-pass').value;
    setLockStatus('Making a new recovery code...');
    const code = await vault.newRecovery(pass);
    if (!code) return setLockStatus('That passphrase is not right.');
    $('lock-code-pass').value = '';
    setLockStatus('New recovery code made. The old one no longer works. Write this one down.');
    showRecoveryCode(code, () => setLockStatus('Recovery code saved.'));
}
async function tryUnlock(e) {
    e.preventDefault();
    const st = $('unlock-status'); st.textContent = 'Unlocking...';
    $('btn-unlock').disabled = true;
    const how = await vault.unlock($('unlock-pass').value);
    $('btn-unlock').disabled = false;
    $('unlock-pass').value = '';
    if (!how) { st.textContent = 'That passphrase or code is not right.'; return; }
    if (how === 'recovery') {          // forgot the passphrase: set a new one now
        st.textContent = 'Recovery code accepted. Pick a new passphrase.';
        $('unlock-newpass').hidden = false; $('unlock-np1').focus();
        $('unlock-np-save').onclick = async () => {
            const a = $('unlock-np1').value, b = $('unlock-np2').value;
            if (a.length < MIN_PASS || a !== b) { st.textContent = `The two must match and have at least ${MIN_PASS} characters.`; return; }
            const code = $('unlock-code-keep').value;
            if (!(await vault.rewrap(code, a))) { st.textContent = 'Type the recovery code again in the box above it.'; return; }
            $('unlock-np1').value = $('unlock-np2').value = $('unlock-code-keep').value = '';
            show(afterUnlock || 'notes'); afterUnlock = null;
        };
        return;
    }
    show(afterUnlock || 'notes'); afterUnlock = null;
}

// ---------- settings / install ----------
// Model cards: pick one, download or update it, delete what you no longer use.
let modelBusy = false;
const progressText = {};      // tier -> download progress line, kept across re-renders
async function fetchModel(m, build) {
    if (!navigator.onLine) { alert('No signal. Connect to the internet to download models.'); return; }
    const show = t => {
        progressText[m.tier] = t;
        const c = document.querySelector(`#stt-models input[value="${m.tier}"]`);
        if (c) c.closest('.model-card').querySelector('.model-state').textContent = t;
    };
    modelBusy = true; progressText[m.tier] = 'Starting download...'; await renderModels();
    try { await stt.models.download(m, build, p => show(`Downloading: ${mb(p.loaded)} of ${mb(p.total)} (${p.mbps.toFixed(1)} MB/s)`)); stt.unload(); }
    catch (err) { alert(`Download stopped: ${err.message}`); }
    delete progressText[m.tier]; modelBusy = false; renderModels();
}
async function renderModels() {
    const box = $('stt-models'); if (!box) return;
    let man;
    try { man = await stt.models.getManifest(); } catch { $('stt-state').textContent = 'Could not read the model list. Open the app once with signal.'; return; }
    const tier = (await currentModel()).tier, use = await stt.models.storageUse(), gpu = await stt.models.hasGpu();
    const cards = [];
    for (const m of man.models) {
        const build = await stt.models.buildFor(m), have = use.models[m.tier];
        const card = document.createElement('div'); card.className = 'model-card' + (m.tier === tier ? ' chosen' : '');
        const head = document.createElement('label'); head.className = 'row';
        const radio = document.createElement('input'); radio.type = 'radio'; radio.name = 'stt-tier'; radio.value = m.tier;
        radio.checked = m.tier === tier; radio.disabled = !build;
        radio.addEventListener('change', async () => { await db.setSetting('sttTier', m.tier); stt.unload(); renderModels(); });
        const title = document.createElement('strong'); title.textContent = `${m.name}: ${m.model}`;
        head.append(radio, ' ', title);
        const adv = document.createElement('p'); adv.className = 'small'; adv.textContent = stt.models.ADVICE[m.tier] || '';
        const state = document.createElement('p'); state.className = 'small model-state';
        const ready = build && await stt.models.isDownloaded(m, build);
        state.textContent = !build ? 'Not available on this phone (needs WebGPU).'
            : ready ? `On this phone: ${mb(have)}. Works offline.${build === 'gpu' ? ' Runs on the graphics chip.' : ''}`
            : have ? `Partly downloaded (${mb(have)}). Download to finish.`
            : `Not downloaded. About ${mb(m.builds[build].size)}${build === 'gpu' ? ', runs on the graphics chip' : ''}.`;
        if (progressText[m.tier]) state.textContent = progressText[m.tier];
        const btns = document.createElement('div'); btns.className = 'note-actions';
        if (ready && !modelBusy) stt.models.checkUpdate(m, build).then(u => {
            if (u.state !== 'update' || !card.isConnected) return;
            state.textContent += ` Update available (${mb(u.bytes)}).`;
            const up = document.createElement('button'); up.type = 'button'; up.textContent = 'Update';
            up.addEventListener('click', () => fetchModel(m, build));
            btns.prepend(up);
        });
        if (build && !ready) {
            const dl = document.createElement('button'); dl.type = 'button'; dl.textContent = 'Download'; dl.disabled = modelBusy;
            dl.addEventListener('click', () => fetchModel(m, build));
            btns.append(dl);
        }
        if (have) {
            const del = document.createElement('button'); del.type = 'button'; del.textContent = `Delete (frees ${mb(have)})`; del.disabled = modelBusy;
            del.addEventListener('click', async () => {
                if (!confirm(`Delete the ${m.name} model from this phone? Transcripts you already made stay. You can download it again later.`)) return;
                stt.unload(); await stt.models.remove(m);
                if (m.tier === tier && await db.getSetting('sttAuto', false)) await db.setSetting('sttAuto', false);
                renderSettings();
            });
            btns.append(del);
        }
        card.append(head, adv, state, btns);
        cards.push(card);
    }
    box.replaceChildren(...cards);
    $('stt-where').textContent = WHERE;
    let total = '';
    try { const e = await navigator.storage.estimate(); total = ` mCORE Voice is using ${mb(e.usage)} on this phone in all.`; } catch { /* ignore */ }
    $('stt-state').textContent = (use.engine ? `Shared speech engine: ${mb(use.engine)} (removed with the last model).` : '') + total +
        (gpu ? '' : ' This phone has no WebGPU, so models run on the processor.');
}

async function renderSettings() {
    $('set-autostart').checked = await db.getSetting('autoStart', true);
    $('set-silence').checked = await db.getSetting('silenceStop', false);
    $('set-stt-auto').checked = await db.getSetting('sttAuto', false);
    renderModels();
    renderLock();
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    $('install-help').textContent = installed()
        ? 'mCORE Voice is installed. Tap its icon to start recording.'
        : ios ? 'On iPhone: tap the Share button in Safari, then "Add to Home Screen".'
              : 'Tap the button below, or use your browser menu and choose "Add to Home screen" or "Install app".';
    $('btn-install').hidden = !installPrompt;
}
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; const b = $('btn-install'); if (b) b.hidden = false; });

// ---------- start-up ----------
async function init() {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {});
    $('btn-allow').addEventListener('click', allowEverything);
    $('btn-record').addEventListener('click', () => startRecording('button'));
    $('btn-stop').addEventListener('click', () => stopRecording('stop button'));
    $('btn-again').addEventListener('click', () => startRecording('button'));
    $('btn-backup').addEventListener('click', backup);
    $('restore-file').addEventListener('change', e => { if (e.target.files[0]) restore(e.target.files[0]); e.target.value = ''; });
    $('set-autostart').addEventListener('change', e => db.setSetting('autoStart', e.target.checked));
    $('set-silence').addEventListener('change', e => db.setSetting('silenceStop', e.target.checked));
    $('set-stt-auto').addEventListener('change', async e => {
        if (e.target.checked) {
            // Download now (after asking) so the next recording can be transcribed right away.
            const spec = await ensureModel(t => { $('stt-state').textContent = t; });
            if (!spec) { e.target.checked = false; return; }
        }
        await db.setSetting('sttAuto', e.target.checked);
        renderModels();
    });
    $('btn-lock-start').addEventListener('click', () => { $('lock-setup').hidden = false; $('lock-pass1').focus(); });
    $('btn-lock-on').addEventListener('click', turnLockOn);
    $('btn-lock-off').addEventListener('click', turnLockOff);
    $('btn-lock-now').addEventListener('click', () => { vault.lock(); setLockStatus('Locked.'); });
    $('btn-lock-change').addEventListener('click', changePass);
    $('btn-lock-newcode').addEventListener('click', newCode);
    $('unlock-form').addEventListener('submit', tryUnlock);
    $('unlock-pass').addEventListener('input', e => { $('unlock-code-keep').value = e.target.value; });
    $('btn-install').addEventListener('click', async () => {
        if (!installPrompt) return;
        installPrompt.prompt(); await installPrompt.userChoice.catch(() => {}); installPrompt = null; renderSettings();
    });

    if ('launchQueue' in window) {
        // Tapping the icon again while the app is already open (Android Chrome) lands here.
        window.launchQueue.setConsumer(() => {
            if (performance.now() < 3000) return;    // the opening launch is handled below
            if (!rec && !starting && welcomedFlag) autoStart('icon');
        });
    }
    vaultOn = await vault.isOn();
    await vault.openRetiredIfOff();
    await recoverUnfinished();
    await log.enrollExisting();
    welcomedFlag = await db.getSetting('welcomed', false);
    const params = new URLSearchParams(location.search);
    const launched = params.get('launch');           // "icon" or "shortcut" when opened from the home screen
    if (params.has('launch') || params.has('view')) history.replaceState(null, '', location.pathname);

    if (!welcomedFlag) return show('welcome');
    if (params.get('view') === 'notes') return show('notes');
    await autoStart(launched);
}
let welcomedFlag = false;

async function autoStart(launched) {
    const wanted = launched && (launched === 'shortcut' || await db.getSetting('autoStart', true));
    if (wanted && await micGranted()) return startRecording(launched);
    showReady(launched && !(await micGranted()) ? 'Tap the button to record.' : '');
}

init();
