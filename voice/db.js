// mCORE Voice storage: IndexedDB, this browser only.
// notes:  one record per recording (metadata + final audio Blob)
// chunks: audio pieces written every second while recording, so a crash,
//         a killed tab or a dead battery still leaves a usable recording.
const DB_NAME = 'mcore-voice';
const DB_VERSION = 1;
let dbp = null;

function open() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains('notes')) {
                const s = db.createObjectStore('notes', { keyPath: 'id' });
                s.createIndex('started_at', 'started_at');
            }
            if (!db.objectStoreNames.contains('chunks')) db.createObjectStore('chunks', { keyPath: ['note_id', 'seq'] });
            if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings');
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
    return dbp;
}

function tx(stores, mode, fn) {
    return open().then(db => new Promise((resolve, reject) => {
        const t = db.transaction(stores, mode);
        let out;
        Promise.resolve(fn(t)).then(v => { out = v; });
        t.oncomplete = () => resolve(out);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error || new Error('transaction aborted'));
    }));
}
const req2p = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export const putNote = note => tx(['notes'], 'readwrite', t => { t.objectStore('notes').put(note); });
export const getNote = id => tx(['notes'], 'readonly', t => req2p(t.objectStore('notes').get(id)));
export const allNotes = () => tx(['notes'], 'readonly', t => req2p(t.objectStore('notes').getAll()))
    .then(list => list.sort((a, b) => (a.started_at < b.started_at ? 1 : -1)));
export const deleteNote = id => tx(['notes', 'chunks'], 'readwrite', t => {
    t.objectStore('notes').delete(id);
    t.objectStore('chunks').delete(IDBKeyRange.bound([id, 0], [id, Infinity]));
});

export const putChunk = (note_id, seq, blob) => tx(['chunks'], 'readwrite', t => { t.objectStore('chunks').put({ note_id, seq, blob }); });
export const chunksFor = note_id => tx(['chunks'], 'readonly', t =>
    req2p(t.objectStore('chunks').getAll(IDBKeyRange.bound([note_id, 0], [note_id, Infinity]))))
    .then(rows => rows.sort((a, b) => a.seq - b.seq).map(r => r.blob));
export const clearChunks = note_id => tx(['chunks'], 'readwrite', t => {
    t.objectStore('chunks').delete(IDBKeyRange.bound([note_id, 0], [note_id, Infinity]));
});

export const getSetting = (key, dflt) => tx(['settings'], 'readonly', t => req2p(t.objectStore('settings').get(key)))
    .then(v => (v === undefined ? dflt : v));
export const setSetting = (key, val) => tx(['settings'], 'readwrite', t => { t.objectStore('settings').put(val, key); });
