// mCORE Voice: tap the home-screen icon, talk, tap STOP.
// Everything stays in this browser. Location is read only at the start and end of a recording.
import * as db from './db.js';

const MAX_SECONDS = 600;          // hard stop at 10 minutes
const SILENCE_SECONDS = 8;        // optional auto-stop
const SILENCE_RMS = 0.012;
const $ = id => document.getElementById(id);

let rec = null;                   // the recording in progress
let starting = false;
let installPrompt = null;
let objectUrls = [];

// ---------- views ----------
function show(name) {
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
    await db.putNote(note);
    rec = { note, recorder, stream, t0: performance.now(), seq: 0, writes: Promise.resolve(), parts: [],
            silentFor: 0, heardVoice: false, ended: false };
    starting = false;

    recorder.ondataavailable = e => {
        if (!e.data || !e.data.size) return;
        rec.parts.push(e.data);
        const seq = rec.seq++;
        rec.writes = rec.writes.then(() => db.putChunk(note.id, seq, e.data)).catch(() => {});
    };
    recorder.start(1000);         // a chunk every second goes straight to storage

    $('rec-gps').textContent = 'Getting location...';
    $('rec-timer').textContent = '0:00';
    rec.geoStart = readLocation(10000, 12000).then(g => {
        note.geo_start = g; updateGps();
        if (g && !rec?.ended) db.putNote(note).catch(() => {});   // so a crash still keeps the location
        return g;
    });
    try { rec.wake = await navigator.wakeLock.request('screen'); } catch { rec.wake = null; }
    startMeter(stream);
    rec.tick = setInterval(tick, 200);
    rec.silenceStop = await db.getSetting('silenceStop', false);
    $('rec-autostop').textContent = rec.silenceStop ? `Stops by itself after ${SILENCE_SECONDS} seconds of silence.` : '';
    show('recording');
}

function updateGps() {
    if (!rec) return;
    const g = rec.note.geo_start;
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
    note.geo_end = geoEnd;
    note.ended_at = ended.toISOString();
    note.duration_sec = Math.round((performance.now() - r.t0) / 1000);
    note.stop_reason = reason || 'stop button';
    note.audio = new Blob(r.parts, { type: note.mime });
    note.audio_bytes = note.audio.size;
    note.status = 'saved';
    await db.putNote(note);
    await db.clearChunks(note.id);
    rec = null;
    $('btn-stop').disabled = false;
    $('saved-detail').textContent = `${clock(note.duration_sec)} at ${localWhen(note.started_at, note.tz)}, ${geoText(note.geo_start || note.geo_end)}` +
        (reason === 'silence' ? '. Stopped after silence.' : reason === 'time limit' ? '. Reached the 10-minute limit.' : '');
    show('saved');
}

// A recording cut off by a crash, a killed app or a dead battery is rebuilt from its saved chunks.
async function recoverUnfinished() {
    for (const n of await db.allNotes()) {
        if (n.status !== 'recording' || (rec && rec.note.id === n.id)) continue;
        const parts = await db.chunksFor(n.id);
        n.audio = new Blob(parts, { type: n.mime });
        n.audio_bytes = n.audio.size;
        n.duration_sec = parts.length;            // about one chunk per second
        n.status = 'recovered';
        n.stop_reason = 'app closed while recording';
        await db.putNote(n);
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
        body.append(...ordered.map(noteCard), share);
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
    const g = n.geo_start || n.geo_end;
    meta.textContent = g ? `${g.lat}, ${g.lng} (within ${g.accuracy_m} m)` : 'No location';
    el.append(head, meta);
    if (n.status === 'recovered') {
        const t = document.createElement('span'); t.className = 'tag'; t.textContent = 'Recovered after the app closed';
        el.append(t);
    }
    if (n.audio && n.audio.size) {
        const url = URL.createObjectURL(n.audio); objectUrls.push(url);
        const a = document.createElement('audio'); a.controls = true; a.preload = 'none'; a.src = url;
        const actions = document.createElement('div'); actions.className = 'note-actions';
        const dl = document.createElement('a'); dl.href = url; dl.download = `mcore-voice-${fileStamp(n.started_at)}.${extFor(n.mime)}`; dl.textContent = 'Download audio';
        actions.append(dl);
        if (g) {
            const m = document.createElement('a'); m.href = `https://www.openstreetmap.org/?mlat=${g.lat}&mlon=${g.lng}#map=18/${g.lat}/${g.lng}`;
            m.target = '_blank'; m.rel = 'noopener noreferrer'; m.textContent = 'Map';
            actions.append(m);
        }
        const del = document.createElement('button'); del.type = 'button'; del.textContent = 'Delete';
        del.addEventListener('click', async () => {
            if (!confirm('Delete this note and its audio? This cannot be undone.')) return;
            await db.deleteNote(n.id); renderNotes();
        });
        actions.append(del);
        el.append(a, actions);
    }
    return el;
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
        const { audio, ...meta } = n;
        out.push({ ...meta, audio_base64: audio ? await blobToBase64(audio) : null });
    }
    const json = JSON.stringify({ app: 'mcore-voice', format: 1, exported_at: new Date().toISOString(), notes: out });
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

function daySummary(label, dayNotes) {
    const lines = [`mCORE Voice notes, ${label}`, ''];
    for (const n of dayNotes) {
        const g = n.geo_start || n.geo_end;
        lines.push(`${timeOnly(n.started_at, n.tz)}  ${clock(n.duration_sec || 0)}  ` +
            (g ? `${g.lat}, ${g.lng} (within ${g.accuracy_m} m)` : 'no location') +
            `  file: mcore-voice-${fileStamp(n.started_at)}.${extFor(n.mime)}` + (n.status === 'recovered' ? '  (recovered after the app closed)' : ''));
    }
    lines.push('', 'Times are from the phone clock. Locations are single GPS readings taken when recording started.');
    return lines.join('\n');
}

async function shareDay(label, dayNotes, btn) {
    btn.disabled = true;
    try {
        const files = dayNotes.filter(n => n.audio && n.audio.size).map(audioFileAlts);
        const day = dayNotes[0] ? dayKey(dayNotes[0].started_at, dayNotes[0].tz) : 'day';
        files.push([new File([daySummary(label, dayNotes)], `mcore-voice-${day}-summary.txt`, { type: 'text/plain' })]);
        await shareFiles(files, `mCORE Voice ${label}`);
    } finally { btn.disabled = false; }
}

async function restore(file) {
    const st = $('restore-status');
    try {
        const j = JSON.parse(await file.text());
        if (j.app !== 'mcore-voice' || !Array.isArray(j.notes)) throw new Error('not an mCORE Voice backup');
        const have = new Set((await db.allNotes()).map(n => n.id));
        let added = 0;
        for (const n of j.notes) {
            if (!n.id || have.has(n.id)) continue;
            const { audio_base64, ...meta } = n;
            const bytes = audio_base64 ? Uint8Array.from(atob(audio_base64), c => c.charCodeAt(0)) : new Uint8Array();
            await db.putNote({ ...meta, audio: new Blob([bytes], { type: meta.mime || 'audio/webm' }) });
            added++;
        }
        st.textContent = `Restored ${added} note${added === 1 ? '' : 's'}. ${j.notes.length - added} were already on this phone.`;
    } catch (e) {
        st.textContent = `Could not restore: ${e.message}.`;
    }
}

function relTime(iso) {
    const days = Math.floor((Date.now() - new Date(iso)) / 86400000);
    return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
}

// ---------- settings / install ----------
async function renderSettings() {
    $('set-autostart').checked = await db.getSetting('autoStart', true);
    $('set-silence').checked = await db.getSetting('silenceStop', false);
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
    $('btn-install').addEventListener('click', async () => {
        if (!installPrompt) return;
        installPrompt.prompt(); await installPrompt.userChoice.catch(() => {}); installPrompt = null; renderSettings();
    });

    await recoverUnfinished();
    const params = new URLSearchParams(location.search);
    const launched = params.get('launch');           // "icon" or "shortcut" when opened from the home screen
    if (params.has('launch') || params.has('view')) history.replaceState(null, '', location.pathname);

    if (!(await db.getSetting('welcomed', false))) return show('welcome');
    if (params.get('view') === 'notes') return show('notes');
    await autoStart(launched);

    // Tapping the icon again while the app is already open (Android Chrome) lands here.
    if ('launchQueue' in window) {
        window.launchQueue.setConsumer(() => {
            if (performance.now() < 3000) return;    // the opening launch was handled above
            if (!rec && !starting) autoStart('icon');
        });
    }
}

async function autoStart(launched) {
    const wanted = launched && (launched === 'shortcut' || await db.getSetting('autoStart', true));
    if (wanted && await micGranted()) return startRecording(launched);
    showReady(launched && !(await micGranted()) ? 'Tap the button to record.' : '');
}

init();
