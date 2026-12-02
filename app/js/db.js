// IndexedDB wrapper. All app data lives on the device.
const DB_NAME = 'beadwork';
// v2: supplies · v3: shopping · v4: beads separate from tube positions, photos as Blobs, personal notes
// v5: inspiration (replaces «idé» projects), attachments (PDF Blobs, linked to recipes)
// v6: rooms (ateliers). Shared stores carry an optional `atelier` ('perler' if missing); knitting stores added.
// v7: sync between two devices: every saved record carries `_mod` (when it was last changed, ms), and
//     deletions leave a tombstone { id: 'store:recordId', store, rid, at } so the other device deletes too.
export const DB_VERSION = 7;
export const SCHEMA_VERSION = 7;
export const STORES = ['beads', 'photos', 'supplies', 'journal', 'recipes', 'notes', 'projects', 'shopping', 'settings', 'inspiration', 'attachments',
  'yarns', 'yarnStock', 'needles', 'tombstones'];
/** Stores kept the same on both devices by «Synkroniser» (settings are per device). */
export const SYNCED = STORES.filter((s) => s !== 'settings' && s !== 'tombstones');
const SYNCED_SET = new Set(SYNCED);

/**
 * Stores shared by both rooms. Reads of these are filtered to the current room
 * and new records are stamped with it, here and nowhere else, so a view can't
 * show the other room's data by mistake. Backup and restore use the raw calls.
 */
export const SCOPED = new Set(['recipes', 'projects', 'journal', 'inspiration', 'notes', 'shopping', 'supplies']);
let currentAtelier = 'perler';
export const setAtelier = (id) => { currentAtelier = id === 'strikk' ? 'strikk' : 'perler'; };
export const getAtelier = () => currentAtelier;
export const atelierOf = (rec) => (rec?.atelier === 'strikk' ? 'strikk' : 'perler');
const UNTRACKED = new Set(['settings']); // writes here don't count as "changed since last backup"

/** "data:image/jpeg;base64,..." -> Blob (synchronous, usable inside an upgrade transaction). */
export function dataUrlToBlob(url) {
  const m = /^data:([\w/+.-]+);base64,(.*)$/s.exec(url || '');
  if (!m) return null;
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: m[1] });
}

/** Role keys: lower case, spaces to dashes ("lys brun" -> "lys-brun"). */
export const slugRole = (s = '') => s.toLowerCase().trim().replace(/[^a-z0-9æøåéü]+/g, '-').replace(/^-|-$/g, '');

/**
 * An «idé» project becomes an inspiration entry (v5). The recipe link, name and
 * notes are kept; the project record is removed. Pure function, also used when
 * restoring older backups.
 */
export function ideaToInspiration(p) {
  const note = [p.notes, p.qty > 1 ? `Tenkt antal: ${p.qty}` : ''].filter(Boolean).join('\n');
  return {
    id: `i-${p.id}`, title: (p.name || '').replace(/\s+×\s+\d+$/, '') || p.snapshot?.recipeName || 'Idé', recipeId: p.recipeId || null,
    note, url: '', photoId: null, createdAt: p.createdAt || Date.now(), updatedAt: p.updatedAt || Date.now(),
  };
}

/** Move data from v1–v3 to v4 inside the upgrade transaction. */
function migrateToV4(db, tx) {
  const beads = tx.objectStore('beads');
  const photos = tx.objectStore('photos');

  // Tubes (keyed by position) -> beads with a location.
  if (db.objectStoreNames.contains('tubes')) {
    tx.objectStore('tubes').openCursor().onsuccess = (e) => {
      const c = e.target.result;
      if (!c) { db.deleteObjectStore('tubes'); return; }
      const t = c.value;
      beads.put({
        id: `b-${t.id}`, name: t.name || '', color: t.color || '', size: t.size || '11/0', finish: t.finish || '',
        level: t.level || 'unknown', grams: t.grams ?? '', gramsLevel: t.grams ? t.level : undefined,
        location: t.id, notes: t.notes || '', updatedAt: t.updatedAt || Date.now(),
      });
      c.continue();
    };
  }
  // Journal photos -> photo store.
  tx.objectStore('journal').openCursor().onsuccess = (e) => {
    const c = e.target.result;
    if (!c) return;
    const j = c.value;
    if (typeof j.photo === 'string' || j.photo === null) {
      const blob = j.photo ? dataUrlToBlob(j.photo) : null;
      if (blob) { photos.put({ id: `ph-${j.id}`, blob, createdAt: j.updatedAt || Date.now() }); j.photoIds = [`ph-${j.id}`]; }
      delete j.photo;
      c.update(j);
    }
    c.continue();
  };
  // Recipe photos -> photo store.
  tx.objectStore('recipes').openCursor().onsuccess = (e) => {
    const c = e.target.result;
    if (!c) return;
    const r = c.value;
    let changed = false;
    if ('photo' in r) {
      const blob = r.photo ? dataUrlToBlob(r.photo) : null;
      if (blob) { photos.put({ id: `rp-${r.id}`, blob, createdAt: Date.now() }); r.photoId = `rp-${r.id}`; }
      delete r.photo;
      changed = true;
    }
    // v3 used "materials" for the supplies text; v4 uses it for bead roles.
    if (typeof r.materials === 'string') { r.materialsText = r.materials; delete r.materials; changed = true; }
    if (changed) c.update(r);
    c.continue();
  };
  // Projects: colour -> tube mapping becomes role -> bead id.
  tx.objectStore('projects').openCursor().onsuccess = (e) => {
    const c = e.target.result;
    if (!c) return;
    const p = c.value;
    if (p.status === 'idea') { tx.objectStore('inspiration').put(ideaToInspiration(p)); c.delete(); }
    else if (p.beadMap) {
      p.assignments = Object.fromEntries(Object.entries(p.beadMap).filter(([, v]) => v).map(([k, v]) => [slugRole(k), `b-${v}`]));
      delete p.beadMap;
      c.update(p);
    }
    c.continue();
  };
}

/** v4 -> v5: idea projects become inspiration entries. Runs inside the upgrade transaction (all or nothing). */
function migrateToV5(tx) {
  tx.objectStore('projects').openCursor().onsuccess = (e) => {
    const c = e.target.result;
    if (!c) return;
    if (c.value.status === 'idea') { tx.objectStore('inspiration').put(ideaToInspiration(c.value)); c.delete(); }
    c.continue();
  };
}

let dbPromise;
function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = req.result;
      for (const s of STORES) {
        if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
      }
      if (e.oldVersion > 0 && e.oldVersion < 4) migrateToV4(db, req.transaction); // also converts ideas
      else if (e.oldVersion === 4) migrateToV5(req.transaction);
    };
    req.onsuccess = async () => {
      const handle = req.result;
      await probeBlobs(handle);
      // A newer version opened elsewhere (another tab after an update): step aside so it can upgrade,
      // and reconnect on the next call.
      handle.onversionchange = () => { handle.close(); dbPromise = null; };
      handle.onclose = () => { dbPromise = null; };
      resolve(handle);
    };
    req.onerror = () => { dbPromise = null; reject(req.error || new Error('Lageret på telefonen kunne ikkje opnast.')); };
    req.onblocked = () => { dbPromise = null; reject(new Error('Appen er open i ein annan fane. Lukk den og prøv att.')); };
  });
  return dbPromise;
}

// ---------- Blobs ----------
// Photos and PDFs are stored as Blobs (kept on disk by the browser, cheap to hold). Some WebKit
// sessions can't store Blobs at all (private browsing, automation sessions): then they are stored
// as raw bytes { blobData, blobType } instead, and turned back into Blobs on every read, so the
// rest of the app always sees `rec.blob`.
const BLOB_STORES = new Set(['photos', 'attachments']);
let blobsOK = true;
export const blobsStoredAsBlobs = () => blobsOK;
function probeBlobs(handle) {
  return new Promise((resolve) => {
    if (globalThis.__noBlobs) { blobsOK = false; resolve(); return; } // tests: behave like a WebKit private session
    try {
      const tx = handle.transaction('photos', 'readwrite');
      const st = tx.objectStore('photos');
      st.put({ id: '__blobprobe', blob: new Blob(['x'], { type: 'text/plain' }) });
      st.delete('__blobprobe');
      tx.oncomplete = () => resolve();
      tx.onerror = (e) => { e.preventDefault?.(); blobsOK = false; resolve(); };
      tx.onabort = () => { blobsOK = false; resolve(); };
    } catch { blobsOK = false; resolve(); }
  });
}
const decode = (store, rec) => {
  if (!rec || !BLOB_STORES.has(store) || !rec.blobData) return rec;
  const { blobData, blobType, ...rest } = rec;
  return { ...rest, blob: new Blob([blobData], { type: blobType || '' }) };
};
const decodeAll = (store, rows) => (BLOB_STORES.has(store) ? rows.map((r) => decode(store, r)) : rows);

/**
 * Without Blob support, a write that may carry Blobs runs in two steps: fn is first run against
 * stand-in stores that only note the calls, the Blobs in what is to be saved are read into
 * bytes (that needs await, which a transaction can't survive), and then the noted calls are
 * replayed on a real transaction. Requests made later, in onsuccess handlers, go straight through.
 */
function recorder(names) {
  const queue = [];
  let live = null; // real stores once replaying
  const stores = Object.fromEntries(names.map((name) => [name, new Proxy({}, {
    get: (_, method) => (...args) => {
      if (live) return live[name][method](...args);
      const fake = { result: undefined, onsuccess: null, onerror: null };
      queue.push({ name, method, args, fake });
      return fake;
    },
  })]));
  const blobsToBytes = async () => {
    for (const q of queue) {
      if (q.method !== 'put' || !BLOB_STORES.has(q.name)) continue;
      const rec = q.args[0];
      if (rec?.blob instanceof Blob) {
        const { blob, ...rest } = rec;
        q.args[0] = { ...rest, blobData: await blob.arrayBuffer(), blobType: blob.type };
      }
    }
  };
  const replay = (real) => {
    live = real;
    for (const q of queue) {
      const r = real[q.name][q.method](...q.args);
      if (r && (q.fake.onsuccess || q.fake.onerror)) {
        r.onsuccess = () => { q.fake.result = r.result; q.fake.onsuccess?.call(q.fake); };
        r.onerror = (e) => q.fake.onerror?.call(q.fake, e);
      }
    }
  };
  return { stores, blobsToBytes, replay };
}

/**
 * The one write path. fn(stores) queues requests on a readwrite transaction.
 * Tracked changes stamp settings.lastChangeAt in the same transaction, so the
 * backup reminder can never miss a change that was saved (and never records one that wasn't).
 * Resolves with the result of the request fn returns (if any) once committed.
 */
/**
 * For sync, every write to a synced store is marked here, so no view can forget it:
 * put() stamps `_mod`, delete() leaves a tombstone. Restore and merge pass { sync: false }
 * to keep the times that came with the data.
 */
function syncStamped(map, all) {
  const out = { ...map };
  for (const s of all) {
    if (!SYNCED_SET.has(s)) continue;
    const real = map[s];
    out[s] = new Proxy(real, {
      get(target, prop) {
        if (prop === 'put') return (rec, ...rest) => target.put(rec && typeof rec === 'object' ? { ...rec, _mod: Date.now() } : rec, ...rest);
        if (prop === 'delete') return (key) => { map.tombstones.put({ id: `${s}:${key}`, store: s, rid: key, at: Date.now() }); return target.delete(key); };
        const v = target[prop];
        return typeof v === 'function' ? v.bind(target) : v;
      },
    });
  }
  return out;
}

function write(stores, fn, { track = true, sync = true } = {}) {
  const tracked = track && stores.some((s) => !UNTRACKED.has(s));
  let all = tracked && !stores.includes('settings') ? [...stores, 'settings'] : stores;
  const stamp = sync && all.some((s) => SYNCED_SET.has(s));
  if (stamp && !all.includes('tombstones')) all = [...all, 'tombstones'];
  return open().then(async (dbh) => {
    let rec = null;
    if (!blobsOK && all.some((s) => BLOB_STORES.has(s))) {
      rec = recorder(all);
      fn(stamp ? syncStamped(rec.stores, all) : rec.stores);
      await rec.blobsToBytes();
    }
    return new Promise((resolve, reject) => {
    const tx = dbh.transaction(all, 'readwrite');
    const map = Object.fromEntries(all.map((s) => [s, tx.objectStore(s)]));
    let out;
    try { if (rec) rec.replay(map); else out = fn(stamp ? syncStamped(map, all) : map); } catch (err) { try { tx.abort(); } catch { /* already done */ } reject(err); return; }
    if (tracked) {
      const g = map.settings.get('app');
      g.onsuccess = () => map.settings.put({ ...(g.result || {}), id: 'app', lastChangeAt: Date.now() });
    }
    tx.oncomplete = () => resolve(out instanceof IDBRequest ? out.result : undefined);
    tx.onerror = (e) => reject(e?.target?.error || tx.error || new Error('Lagringa feila.'));
    tx.onabort = (e) => reject(tx.error || e?.target?.error || new Error('Lagringa vart avbrutt – ingenting vart endra.'));
    });
  });
}

function read(store, fn) {
  return open().then((dbh) => new Promise((resolve, reject) => {
    const tx = dbh.transaction(store, 'readonly');
    const request = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(Array.isArray(request.result) ? decodeAll(store, request.result) : decode(store, request.result));
    tx.onerror = (e) => reject(e?.target?.error || tx.error || new Error('Lagringa feila.'));
    tx.onabort = () => reject(tx.error || new Error('Lesinga vart avbroten.'));
  }));
}

/**
 * Room rule for shared stores, applied inside the write transaction: an existing record keeps
 * the room it has (a record without a mark is a bead-room record), a new one gets the room it
 * was made in. So saving a record opened from the other room can never move it.
 */
function putScoped(st, store, obj) {
  if (!SCOPED.has(store) || !obj || obj.id == null) return st.put(obj);
  const g = st.get(obj.id);
  g.onsuccess = () => {
    const room = g.result ? atelierOf(g.result) : (obj.atelier === 'strikk' ? 'strikk' : currentAtelier);
    const rec = { ...obj };
    if (room === 'strikk') rec.atelier = 'strikk'; else delete rec.atelier;
    st.put(rec);
  };
  return null;
}
const inRoom = (store, rec) => !SCOPED.has(store) || !rec || atelierOf(rec) === currentAtelier;

export const db = {
  /** Records of the current room (shared stores) or all records (room-specific stores). */
  all: async (store) => {
    const rows = await read(store, (s) => s.getAll());
    return SCOPED.has(store) ? rows.filter((r) => atelierOf(r) === currentAtelier) : rows;
  },
  /** Every record regardless of room: only for backup, restore, migrations and the combined book. */
  allRaw: (store) => read(store, (s) => s.getAll()),
  /** One record, if it belongs to the current room (shared stores). */
  get: async (store, id) => { const r = await read(store, (s) => s.get(id)); return inRoom(store, r) ? r : undefined; },
  /** One record regardless of room. */
  getRaw: (store, id) => read(store, (s) => s.get(id)),
  /**
   * Save one record. opts.also(stores) may queue more requests in the same transaction
   * (on the stores named in opts.with), e.g. a new photo saved and the old one removed
   * together with the record that points to them: all of it is kept, or none of it.
   */
  put: (store, obj, { with: extra = [], also = null } = {}) => write([store, ...extra.filter((x) => x !== store)], (st) => {
    putScoped(st[store], store, obj);
    also?.(st);
  }).then(() => obj?.id),
  /** Delete one record; a record of the other room is left alone. */
  del: (store, id) => write([store], (st) => {
    if (!SCOPED.has(store)) return st[store].delete(id);
    const g = st[store].get(id);
    g.onsuccess = () => { if (inRoom(store, g.result)) st[store].delete(id); };
    return null;
  }),
  count: async (store) => (SCOPED.has(store) ? (await db.all(store)).length : read(store, (s) => s.count())),

  /**
   * One transaction over several stores. fn(stores) queues requests; resolves when
   * everything is committed, rejects (and nothing is kept) if any request fails.
   * opts.track = false: not a change she made (a restore), so the backup reminder stays as it was.
   * opts.sync = false: keep `_mod` as given and leave no tombstones (restore, merging a sync file).
   */
  tx: (stores, fn, opts) => write(stores, fn, opts).then(() => undefined),

  /** Every record of the given stores, read in one transaction: a consistent picture for backups. */
  snapshot: (stores) => open().then((dbh) => new Promise((resolve, reject) => {
    const tx = dbh.transaction(stores, 'readonly');
    const reqs = Object.fromEntries(stores.map((s) => [s, tx.objectStore(s).getAll()]));
    tx.oncomplete = () => resolve(Object.fromEntries(stores.map((s) => [s, decodeAll(s, reqs[s].result)])));
    tx.onerror = (e) => reject(e?.target?.error || tx.error || new Error('Lagringa feila.'));
    tx.onabort = () => reject(tx.error || new Error('Lesinga vart avbroten.'));
  })),
};

export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
