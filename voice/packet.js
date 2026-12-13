// Steward packet: a print-ready record of one day's notes, built from this phone's storage.
import * as db from './db.js';
import * as log from './log.js';
import * as vault from './vault.js';

const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, '0');
const clock = s => `${Math.floor(s / 60)}:${pad(Math.floor(s % 60))}`;
function fmt(iso, tz, opt) {
    try { return new Date(iso).toLocaleString(undefined, tz ? { ...opt, timeZone: tz } : opt); } catch { return new Date(iso).toLocaleString(); }
}
const timeOf = (iso, tz) => fmt(iso, tz, { hour: 'numeric', minute: '2-digit', second: '2-digit', timeZoneName: 'short' });
function dayKey(iso, tz) {
    const opt = { year: 'numeric', month: '2-digit', day: '2-digit' };
    try { return new Intl.DateTimeFormat('en-CA', tz ? { ...opt, timeZone: tz } : opt).format(new Date(iso)); }
    catch { return new Intl.DateTimeFormat('en-CA', opt).format(new Date(iso)); }
}
const td = (text, cls) => { const c = document.createElement('td'); if (cls) c.className = cls; c.textContent = text; return c; };

async function build() {
    const day = new URLSearchParams(location.search).get('day') || dayKey(new Date().toISOString(), null);
    const [y, m, d] = day.split('-').map(Number);
    const label = new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    document.title = `mCORE Voice log ${day}`;
    $('p-day').textContent = label;

    const entries = await db.allLog();
    const check = await log.verify(entries);
    const labels = log.labelsByNote(entries);
    const trans = log.transcriptsByNote(entries);
    const byNote = new Map();             // the entry that first logged each note
    for (const e of entries) if (e.facts && !byNote.has(e.note_id)) byNote.set(e.note_id, e);
    const fp = new Map();                 // audio fingerprint: from the log, else computed from the opened audio
    for (const n of (await db.allNotes())) {
        let sha = log.audioShaFromLog(entries, n.id);
        if (!sha) { const b = await vault.audioOf(n); if (b) sha = await log.sha256Hex(b); }
        fp.set(n.id, sha);
    }
    const texts = new Map();
    for (const [id, l] of labels) texts.set(id, { now: await log.labelText(l), hist: await Promise.all(l.history.map(e => log.labelText(e))) });
    const trText = new Map();
    for (const [id, e] of trans) trText.set(id, await log.transcriptText(e));
    const notes = (await db.allNotes()).filter(n => n.status !== 'recording' && dayKey(n.started_at, n.tz) === day)
        .sort((a, b) => (a.started_at < b.started_at ? -1 : 1));

    const ck = $('p-check');
    ck.className = `pcheck ${check.ok ? 'ok' : 'bad'}`;
    ck.textContent = check.ok
        ? `Tamper check passed on ${new Date().toLocaleString()}: ${check.count} log entries, every link and every stored recording matches. Latest log fingerprint ${check.head.slice(0, 16)}.`
        : `Tamper check FAILED on ${new Date().toLocaleString()}: ${check.problems.join('; ')}.`;

    const rows = $('p-rows');
    const geos = new Map();
    for (const n of notes) geos.set(n.id, await vault.geoOf(n.geo_start || n.geo_end));
    notes.forEach((n, i) => {
        const tr = document.createElement('tr');
        const g = geos.get(n.id);
        const lab = labels.get(n.id);
        const entry = byNote.get(n.id);
        tr.append(td(String(i + 1)), td(timeOf(n.started_at, n.tz)), td(clock(n.duration_sec || 0)));
        const lc = document.createElement('td');
        if (lab && lab.category) { const s = document.createElement('strong'); s.textContent = lab.category; lc.append(s); }
        const tx = texts.get(n.id);
        if (tx && tx.now) { lc.append(document.createElement('br'), document.createTextNode(tx.now)); }
        if (lab && lab.changes) {
            const h = document.createElement('div'); h.className = 'hist';
            h.textContent = 'Earlier versions: ' + lab.history.slice(0, -1).map((e, k) => `${timeOf(e.at, n.tz)} "${[e.category, tx.hist[k]].filter(Boolean).join(': ') || '(cleared)'}"`).join('; ');
            lc.append(h);
        }
        if (!lab || (!lab.category && !(tx && tx.now))) lc.textContent = '(no label)';
        const trn = trans.get(n.id);
        if (trn) { const r = document.createElement('div'); r.className = 'trn'; r.textContent = `Machine transcript by ${modelName(trn.model)} (may have mistakes; the recording is the record): ${trText.get(n.id) || '(no words recognized)'}`; lc.append(r); }
        if (n.status === 'recovered') { const r = document.createElement('div'); r.className = 'hist'; r.textContent = 'Recovered after the app closed during recording.'; lc.append(r); }
        if (entry && entry.type === 'existing') { const r = document.createElement('div'); r.className = 'hist'; r.textContent = 'Recorded before the tamper log existed; logged when the log was added.'; lc.append(r); }
        if (entry && entry.type === 'imported') { const r = document.createElement('div'); r.className = 'hist'; r.textContent = 'Restored from a backup file.'; lc.append(r); }
        tr.append(lc);
        tr.append(td(g ? `${g.lat}, ${g.lng} (within ${g.accuracy_m} m)` : 'none', 'loc'));
        const sha = fp.get(n.id);
        tr.append(td(sha ? sha.slice(0, 16) : 'not logged', 'mono'));
        rows.append(tr);
    });
    if (!notes.length) { const tr = document.createElement('tr'); const c = td('No notes on this day.'); c.colSpan = 6; tr.append(c); rows.append(tr); }

    const dels = entries.filter(e => e.type === 'deleted' && e.started_at && dayKey(e.started_at, null) === day);
    if (dels.length) {
        const h = document.createElement('h2'); h.textContent = 'Deleted from this day';
        const ul = document.createElement('ul');
        for (const e of dels) {
            const li = document.createElement('li');
            li.textContent = `Recording from ${timeOf(e.started_at, null)} was deleted on ${new Date(e.at).toLocaleString()} (stored fingerprint ${String(e.stored_sha256 || e.audio_sha256 || '').slice(0, 16)}).`;
            ul.append(li);
        }
        $('p-events').append(h, ul);
    }
    $('p-foot').textContent = `Made with mCORE Voice on ${new Date().toLocaleString()}. ${notes.length} recording${notes.length === 1 ? '' : 's'} on this day. ` +
        'mCORE is independent and not affiliated with USPS or any union. This is not legal advice.';
}

const MODEL_NAMES = { 'moonshine-tiny': 'Moonshine tiny', 'whisper-base.en': 'Whisper base', 'distil-small.en': 'Distil-Whisper small' };
function modelName(m) { const id = String(m || '').split(' ')[0]; return MODEL_NAMES[id] || id || 'an open-source speech model'; }

$('btn-print').addEventListener('click', () => window.print());
$('hide-loc').addEventListener('change', e => document.body.classList.toggle('hide-loc', e.target.checked));

// With protection on, the packet opens only after the passphrase (it shows notes, locations and transcripts).
async function start() {
    await vault.openRetiredIfOff();
    if (!(await vault.isOn()) || vault.isUnlocked()) { $('p-unlock').hidden = true; $('packet').hidden = false; return build(); }
    $('packet').hidden = true; $('btn-print').hidden = true; $('p-unlock').hidden = false;
    $('p-unlock-form').addEventListener('submit', async e => {
        e.preventDefault();
        $('p-unlock-status').textContent = 'Unlocking...';
        if (!(await vault.unlock($('p-pass').value))) { $('p-unlock-status').textContent = 'That passphrase or code is not right.'; return; }
        $('p-pass').value = ''; $('p-unlock').hidden = true; $('packet').hidden = false; $('btn-print').hidden = false;
        build();
    });
}
start();
