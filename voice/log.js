// mCORE Voice log: an append-only, hash-chained record of everything that happens to a note.
// Each entry stores the SHA-256 of the previous entry, so changing, removing or reordering any
// earlier entry (or swapping a recording's audio) shows up when the chain is checked.
import * as db from './db.js';
import * as vault from './vault.js';

const enc = new TextEncoder();
const ZERO = '0'.repeat(64);

export async function sha256Hex(data) {
    const buf = data instanceof Blob ? await data.arrayBuffer() : typeof data === 'string' ? enc.encode(data) : data;
    const h = await crypto.subtle.digest('SHA-256', buf);
    return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// Stable JSON: sorted keys, undefined dropped, so the same facts always hash the same.
export function canonical(v) {
    if (v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
    if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
    return `{${Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
}

const FACTS = ['id', 'started_at', 'ended_at', 'duration_sec', 'tz', 'utc_offset_min', 'geo_start', 'geo_end', 'mime', 'stop_reason', 'audio_bytes'];
export function noteFacts(n) {
    const o = {};
    for (const k of FACTS) o[k] = n[k] === undefined ? null : n[k];
    return o;
}

const entryHash = e => sha256Hex(canonical({ ...e, hash: undefined }));

let queue = Promise.resolve();
export function append(type, body) {
    const job = queue.then(async () => {
        const last = await db.lastLog();
        const entry = { seq: (last ? last.seq : 0) + 1, type, at: new Date().toISOString(), prev: last ? last.hash : ZERO, ...body };
        entry.hash = await entryHash(entry);
        await db.putLog(entry);
        return entry;
    });
    queue = job.catch(() => {});
    return job;
}

// What is stored for a note, fingerprinted: the audio itself, or (lock on) its encrypted pieces.
export async function storedSha(n) { const b = await vault.storedBytes(n); return b ? sha256Hex(b) : null; }

// Text that is sealed when the lock is on: { text: '' , text_enc } instead of { text }.
async function maybeSeal(body) {
    const v = await vault.getVault();
    if (v && body.text) { body.text_enc = await vault.sealText(v.pub, body.text); body.text = ''; }
    return body;
}

// type: saved | recovered | existing (in storage before the log existed) | imported (from a backup)
// audio_sha256 is the fingerprint of the audio file itself (what a downloaded file hashes to);
// stored_sha256 is set when the stored copy is encrypted, so the check works while locked.
export async function logNote(n, type, plainSha) {
    const body = { note_id: n.id, facts: noteFacts(n), audio_sha256: plainSha || (n.audio && n.audio.size ? await sha256Hex(n.audio) : null) };
    if (n.audio_enc) body.stored_sha256 = await storedSha(n);
    return append(type, body);
}
// encrypted | decrypted: the same recording (and location), now stored the other way. The audio is unchanged.
export async function logStorage(n, type, plainSha) {
    const body = { note_id: n.id, facts: noteFacts(n), audio_sha256: plainSha || null };
    if (n.audio_enc) body.stored_sha256 = await storedSha(n);
    return append(type, body);
}
export const logLabel = async (noteId, category, text) => append('label', await maybeSeal({ note_id: noteId, category: category || null, text: text || '' }));
export const logDelete = async n => append('deleted', { note_id: n.id, audio_sha256: null, stored_sha256: await storedSha(n), started_at: n.started_at });

// Re-check every link and every stored recording. Returns { ok, count, head, problems[] }.
export async function verify(entries) {
    entries = entries || await db.allLog();
    const problems = [];
    let prev = ZERO;
    for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        if (e.seq !== i + 1) problems.push(`entry ${e.seq}: out of order or an entry is missing before it`);
        if (e.prev !== prev) problems.push(`entry ${e.seq}: does not link to the entry before it`);
        if (await entryHash(e) !== e.hash) problems.push(`entry ${e.seq}: its contents were changed after it was written`);
        prev = e.hash;
    }
    const deleted = new Set(entries.filter(e => e.type === 'deleted').map(e => e.note_id));
    const notes = new Map((await db.allNotes()).map(n => [n.id, n]));
    const lastStore = new Map(), lastFacts = new Map();
    for (const e of entries) {
        if (!e.note_id || e.type === 'label' || e.type === 'deleted' || e.type === 'transcript') continue;
        if (e.audio_sha256 || e.stored_sha256) lastStore.set(e.note_id, e);
        if (e.facts) lastFacts.set(e.note_id, e);
    }
    for (const [id, e] of lastStore) {
        if (deleted.has(id)) continue;
        const n = notes.get(id);
        if (!n) { problems.push(`entry ${e.seq}: its recording is missing from this phone`); continue; }
        if (await storedSha(n) !== (e.stored_sha256 || e.audio_sha256)) problems.push(`entry ${e.seq}: the recording's audio no longer matches its fingerprint`);
    }
    for (const [id, e] of lastFacts) {
        const n = notes.get(id);
        if (n && !deleted.has(id) && canonical(noteFacts(n)) !== canonical(e.facts)) problems.push(`entry ${e.seq}: the recording's time, length or location was changed`);
    }
    return { ok: problems.length === 0, count: entries.length, head: prev, problems };
}

// Latest label per note, plus how many times it was changed.
export function labelsByNote(entries) {
    const out = new Map();
    for (const e of entries) {
        if (e.type !== 'label') continue;
        const cur = out.get(e.note_id);
        out.set(e.note_id, { category: e.category, text: e.text, text_enc: e.text_enc || null, at: e.at, changes: cur ? cur.changes + 1 : 0, history: [...(cur ? cur.history : []), e] });
    }
    return out;
}

// The plain audio fingerprint for a note: from the log, else computed from the audio if it is open.
export function audioShaFromLog(entries, id) {
    let sha = null;
    for (const e of entries) if (e.note_id === id && e.audio_sha256 && e.type !== 'deleted') sha = e.audio_sha256;
    return sha;
}

// Machine transcript of a note's audio (on-device speech-to-text). Never replaces the recording.
export const logTranscript = async (noteId, text, model, ofAudioSha) =>
    append('transcript', await maybeSeal({ note_id: noteId, text: text || '', model: model || null, of_audio_sha256: ofAudioSha || null }));
// Plain text of a label or transcript entry, decrypted when the lock is open.
export const labelText = l => vault.textOf(l, '(typed note locked)');
export const transcriptText = e => vault.textOf(e, '(transcript locked)');
export function transcriptsByNote(entries) {
    const out = new Map();
    for (const e of entries) if (e.type === 'transcript') out.set(e.note_id, e);
    return out;
}

// Notes saved before the log existed (or before this version) join the chain, marked as such.
export async function enrollExisting() {
    const entries = await db.allLog();
    const known = new Set(entries.filter(e => e.note_id).map(e => e.note_id));
    const notes = (await db.allNotes()).filter(n => n.status !== 'recording' && !known.has(n.id))
        .sort((a, b) => (a.started_at < b.started_at ? -1 : 1));
    for (const n of notes) await logNote(n, 'existing');
    return notes.length;
}
