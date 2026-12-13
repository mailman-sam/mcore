// mCORE Voice lock. OPTIONAL and off by default. When it is on:
// - Each recording, location, typed note and transcript is encrypted with this phone's PUBLIC key, so
//   recording never needs an unlock: one tap still records.
// - The matching PRIVATE key is stored only wrapped twice: with the carrier's passphrase and with a
//   one-time recovery code (PBKDF2-SHA256, 600,000 rounds, AES-GCM). Reading notes needs one of them.
// - Times stay readable (the app lists notes by time and the tamper-proof log checks them).
// Turning the lock off decrypts the notes again. Keys from earlier locks are kept ("retired") so
// encrypted entries in the append-only log stay readable: plain while the lock is off, and
// encrypted to the current lock while it is on.
import * as db from './db.js';

const enc = new TextEncoder(), dec = new TextDecoder();
const ITER = 600000;
const ECDH = { name: 'ECDH', namedCurve: 'P-256' };
const AUTO_LOCK_MS = 5 * 60 * 1000;

export const b64 = buf => { const a = new Uint8Array(buf); let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
export const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const rand = n => crypto.getRandomValues(new Uint8Array(n));

let priv = null;            // CryptoKey while unlocked, kept only in memory
let retiredKeys = [];       // [{ pub, key }] from earlier locks, opened while unlocked (or always, when off)
let hiddenAt = 0;

export const getVault = () => db.getSetting('vault', null);
export async function isOn() { return !!(await getVault()); }
export const isUnlocked = () => !!priv;
export function lock() { priv = null; retiredKeys = []; openRetiredIfOff().catch(() => {}); }

async function passKey(pass, salt, iter) {
    const base = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function wrap(pk8, secret) {
    const salt = rand(16), iv = rand(12);
    const k = await passKey(secret, salt, ITER);
    return { kdf: 'PBKDF2-SHA256', iter: ITER, salt: b64(salt), iv: b64(iv), data: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, pk8)) };
}
async function unwrapWith(w, secret) {
    if (!w) return null;
    const k = await passKey(secret, unb64(w.salt), w.iter);
    try { return await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(w.iv) }, k, unb64(w.data)); }
    catch { return null; }      // wrong secret
}
const importPriv = (pk8, extractable = false) => crypto.subtle.importKey('pkcs8', pk8, ECDH, extractable, ['deriveKey']);

// Recovery code: 24 letters/digits in 6 groups (about 120 bits), no look-alike characters.
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function newRecoveryCode() {
    const r = rand(24);
    const s = [...r].map(x => ALPHA[x % 32]).join('');
    return s.match(/.{4}/g).join('-');
}
export const normalizeCode = s => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
export const looksLikeCode = s => normalizeCode(s).length === 24 && [...normalizeCode(s)].every(c => ALPHA.includes(c));

// Make a new key pair. Returns { vault, recoveryCode, pk8 }; stores nothing.
export async function createVault(pass) {
    const kp = await crypto.subtle.generateKey(ECDH, true, ['deriveKey']);
    const pub = await crypto.subtle.exportKey('jwk', kp.publicKey);
    const pk8 = await crypto.subtle.exportKey('pkcs8', kp.privateKey);
    const recoveryCode = newRecoveryCode();
    const vault = { v: 2, pub, created_at: new Date().toISOString(), wrapped: await wrap(pk8, pass), recovery: await wrap(pk8, normalizeCode(recoveryCode)) };
    return { vault, recoveryCode, pk8 };
}

// The private key bytes of a vault record, from a passphrase or a recovery code. null if neither fits.
// Returns { pk8, how: 'passphrase' | 'recovery' }.
async function openRaw(v, secret) {
    if (looksLikeCode(secret)) {
        const pk8 = await unwrapWith(v.recovery, normalizeCode(secret));
        if (pk8) return { pk8, how: 'recovery' };
    }
    const pk8 = await unwrapWith(v.wrapped, secret);
    return pk8 ? { pk8, how: 'passphrase' } : null;
}
// Open a vault record (e.g. from a backup) without touching this phone's session. Returns the key or null.
export async function openVault(v, secret) { const r = await openRaw(v, secret); return r ? importPriv(r.pk8) : null; }

// Unlock this phone's notes. Returns false, 'passphrase' or 'recovery' (then ask for a new passphrase).
export async function unlock(secret) {
    const v = await getVault(); if (!v) return 'passphrase';
    const r = await openRaw(v, secret);
    if (!r) return false;
    priv = await importPriv(r.pk8);
    retiredKeys = await loadRetired(priv);
    return r.how;
}
// New passphrase (needs the old one or the recovery code). The recovery code stays the same.
export async function rewrap(oldSecret, newPass) {
    const v = await getVault();
    const r = await openRaw(v, oldSecret);
    if (!r) return false;
    await db.setSetting('vault', { ...v, wrapped: await wrap(r.pk8, newPass), changed_at: new Date().toISOString() });
    return true;
}
// A fresh recovery code (needs the passphrase). The old code stops working.
export async function newRecovery(pass) {
    const v = await getVault();
    const r = await openRaw(v, pass);
    if (!r) return null;
    const code = newRecoveryCode();
    await db.setSetting('vault', { ...v, recovery: await wrap(r.pk8, normalizeCode(code)), recovery_changed_at: new Date().toISOString() });
    return code;
}

// ---- retired keys (from locks that were turned off) ----
// Stored as setting 'vault_retired': { plain: [{ pub, pk8 }] } while off, { sealed } (to the current lock) while on.
async function loadRetired(privateKey) {
    const r = await db.getSetting('vault_retired', null);
    if (!r) return [];
    let list = r.plain || [];
    if (r.sealed) { try { list = JSON.parse(await openText(r.sealed, privateKey)); } catch { list = []; } }
    return Promise.all(list.map(async x => ({ pub: x.pub, key: await importPriv(unb64(x.pk8)), pk8: x.pk8 })));
}
async function retiredPlainList() {
    const r = await db.getSetting('vault_retired', null);
    if (!r) return [];
    if (r.plain) return r.plain;
    if (r.sealed && priv) return JSON.parse(await openText(r.sealed));
    throw new Error('the lock must be open');
}
// While the lock is off, retired keys are readable without a passphrase, like the notes themselves.
export async function openRetiredIfOff() {
    if (await isOn()) return;
    const r = await db.getSetting('vault_retired', null);
    if (r && r.plain) retiredKeys = await loadRetired(null);
}

// ---- sealing (public key only) ----
// One AES key per item: ECDH between a fresh throwaway key and the vault public key.
export async function newSealKey(pubJwk) {
    const pub = await crypto.subtle.importKey('jwk', pubJwk, ECDH, false, []);
    const eph = await crypto.subtle.generateKey(ECDH, true, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({ name: 'ECDH', public: pub }, eph.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
    return { key, epk: await crypto.subtle.exportKey('jwk', eph.publicKey) };
}
const samePub = (a, b) => a && b && a.x === b.x && a.y === b.y;
async function openKey(epk, privateKey) {
    const pub = await crypto.subtle.importKey('jwk', epk, ECDH, false, []);
    return crypto.subtle.deriveKey({ name: 'ECDH', public: pub }, privateKey, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
}
// Try the given key, else this phone's key, else retired keys (each item records the public key it was sealed to).
// privateKey may also be a list [{ pub, key }] (a backup's keys): the one the item was sealed to is used.
async function keyFor(item, privateKey) {
    if (Array.isArray(privateKey)) {
        const k = privateKey.find(r => samePub(r.pub, item.to)) || privateKey[0];
        if (!k) throw new Error('locked');
        return openKey(item.epk, k.key);
    }
    if (privateKey) return openKey(item.epk, privateKey);
    const retired = item.to ? retiredKeys.find(r => samePub(r.pub, item.to)) : null;
    if (retired) return openKey(item.epk, retired.key);
    if (priv) return openKey(item.epk, priv);
    throw new Error('locked');
}

export async function sealPart(key, data) {
    const iv = rand(12);
    const buf = data instanceof Blob ? await data.arrayBuffer() : data;
    return { iv: b64(iv), data: new Blob([await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, buf)]) };
}
// Encrypted audio: { epk, to, mime, parts: [{ iv, data: Blob }] }. A normal save has one part; a recording
// rebuilt after a crash keeps its one-second pieces.
export async function sealAudio(pubJwk, blob, mime) {
    const { key, epk } = await newSealKey(pubJwk);
    return { epk, to: pubJwk, mime, parts: [await sealPart(key, blob)] };
}
export async function openAudio(a, privateKey) {
    const k = await keyFor(a, privateKey);
    const out = [];
    for (const p of a.parts) out.push(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(p.iv) }, k, await p.data.arrayBuffer()));
    return new Blob(out, { type: a.mime || 'audio/webm' });
}
export async function sealText(pubJwk, text) {
    const { key, epk } = await newSealKey(pubJwk);
    const iv = rand(12);
    return { epk, to: pubJwk, iv: b64(iv), data: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text))) };
}
export async function openText(t, privateKey) {
    const k = await keyFor(t, privateKey);
    return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(t.iv) }, k, unb64(t.data)));
}

// Locations: plain { lat, lng, accuracy_m, ... } or sealed { sealed: <sealText> }.
export const sealGeo = async (pubJwk, g) => (g ? { sealed: await sealText(pubJwk, JSON.stringify(g)) } : null);
export const isSealed = g => !!(g && g.sealed);
// Plain location, or null when there is none or it is locked.
export async function geoOf(g, privateKey) {
    if (!g) return null;
    if (!g.sealed) return g;
    try { return JSON.parse(await openText(g.sealed, privateKey)); } catch { return null; }
}
// Text from a log entry or label that may be sealed (field text_enc). Locked: the placeholder.
export async function textOf(e, locked = '(locked)') {
    if (!e) return '';
    if (!e.text_enc) return e.text || '';
    try { return await openText(e.text_enc); } catch { return locked; }
}

// The note's audio as a playable Blob: plain, or decrypted if unlocked. null if locked or none.
export async function audioOf(n, privateKey) {
    if (n.audio && n.audio.size) return n.audio;
    if (n.audio_enc) { try { return await openAudio(n.audio_enc, privateKey); } catch { return null; } }
    return null;
}

// Bytes as stored, for the tamper log: plain audio, or every part's iv + ciphertext in order.
export async function storedBytes(n) {
    if (n.audio_enc) {
        const bits = [];
        for (const p of n.audio_enc.parts) bits.push(unb64(p.iv), await p.data.arrayBuffer());
        return new Blob(bits);
    }
    return n.audio && n.audio.size ? n.audio : null;
}

// Backups carry encrypted audio as base64.
export async function audioEncToJson(a) {
    return { epk: a.epk, to: a.to || null, mime: a.mime, parts: await Promise.all(a.parts.map(async p => ({ iv: p.iv, data: b64(await p.data.arrayBuffer()) }))) };
}
export function audioEncFromJson(a) {
    return { epk: a.epk, to: a.to || null, mime: a.mime, parts: a.parts.map(p => ({ iv: p.iv, data: new Blob([unb64(p.data)]) })) };
}

// ---- turning the lock on and off (keys only; voice.js converts the notes) ----
// Store a new vault. Earlier retired keys get sealed to it, so they need the passphrase too.
export async function install(vault, pk8) {
    const list = await retiredPlainList().catch(() => []);
    await db.setSetting('vault', vault);
    await db.setSetting('vault_retired', list.length ? { sealed: await sealText(vault.pub, JSON.stringify(list)) } : null);
    priv = await importPriv(pk8);
    retiredKeys = await loadRetired(priv);
}
// Remove the vault (must be unlocked). Its key joins the retired keys, kept plain: the lock is off.
export async function uninstall(secret) {
    const v = await getVault();
    const r = await openRaw(v, secret);
    if (!r) return false;
    const list = await retiredPlainList();
    list.push({ pub: v.pub, pk8: b64(r.pk8) });
    await db.setSetting('vault_retired', { plain: list });
    await db.setSetting('vault', null);
    priv = null;
    retiredKeys = await loadRetired(null);
    return true;
}
// For backups: the retired-key record as stored (plain or sealed to the current lock).
export const retiredRecord = () => db.getSetting('vault_retired', null);

// All keys of a backup as [{ pub, key }]: its lock (opened with secret) and its retired keys.
// Returns null if the backup has a lock and the secret does not open it.
export async function backupKeys(bVault, bRetired, secret) {
    const keys = [];
    let main = null;
    if (bVault) {
        main = secret ? await openVault(bVault, secret) : null;
        if (!main) return null;
        keys.push({ pub: bVault.pub, key: main });
    }
    let list = [];
    if (bRetired && bRetired.plain) list = bRetired.plain;
    else if (bRetired && bRetired.sealed && main) { try { list = JSON.parse(await openText(bRetired.sealed, main)); } catch { list = []; } }
    for (const x of list) keys.push({ pub: x.pub, key: await importPriv(unb64(x.pk8)) });
    return keys;
}
// Adopt a backup's whole lock on a phone that has none (keys as stored; nothing is opened).
export async function adoptFromBackup(bVault, bRetired) {
    await db.setSetting('vault', bVault || null);
    await db.setSetting('vault_retired', bRetired || null);
    lock();
}

// Auto-lock after five minutes in the background.
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt > AUTO_LOCK_MS) lock();
});
