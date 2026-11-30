// IndexedDB wrapper. All app data lives on the device.
const DB_NAME = 'beadwork';
// v2: supplies · v3: shopping · v4: beads separate from tube positions, photos as Blobs, personal notes
// v5: inspiration (replaces «idé» projects), attachments (PDF Blobs, linked to recipes)
// v6: rooms (ateliers). Shared stores carry an optional `atelier` ('perler' if missing); knitting stores added.
export const DB_VERSION = 6;
export const SCHEMA_VERSION = 6;
export const STORES = ['beads', 'photos', 'supplies', 'journal', 'recipes', 'notes', 'projects', 'shopping', 'settings', 'inspiration', 'attachments',
  'yarns', 'yarnStock', 'needles'];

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
    req.onsuccess = () => {
      const handle = req.result;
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

/**
 * The one write path. fn(stores) queues requests on a readwrite transaction.
 * Tracked changes stamp settings.lastChangeAt in the same transaction, so the
 * backup reminder can never miss a change that was saved (and never records one that wasn't).
 * Resolves with the result of the request fn returns (if any) once committed.
 */
function write(stores, fn, { track = true } = {}) {
  const tracked = track && stores.some((s) => !UNTRACKED.has(s));
  const all = tracked && !stores.includes('settings') ? [...stores, 'settings'] : stores;
  return open().then((dbh) => new Promise((resolve, reject) => {
    const tx = dbh.transaction(all, 'readwrite');
    const map = Object.fromEntries(all.map((s) => [s, tx.objectStore(s)]));
    let out;
    try { out = fn(map); } catch (err) { try { tx.abort(); } catch { /* already done */ } reject(err); return; }
    if (tracked) {
      const g = map.settings.get('app');
      g.onsuccess = () => map.settings.put({ ...(g.result || {}), id: 'app', lastChangeAt: Date.now() });
    }
    tx.oncomplete = () => resolve(out instanceof IDBRequest ? out.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Lagringa vart avbrutt – ingenting vart endra.'));
  }));
}

function read(store, fn) {
  return open().then((dbh) => new Promise((resolve, reject) => {
    const tx = dbh.transaction(store, 'readonly');
    const request = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = () => reject(tx.error);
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
   */
  tx: (stores, fn, opts) => write(stores, fn, opts).then(() => undefined),

  /** Every record of the given stores, read in one transaction: a consistent picture for backups. */
  snapshot: (stores) => open().then((dbh) => new Promise((resolve, reject) => {
    const tx = dbh.transaction(stores, 'readonly');
    const reqs = Object.fromEntries(stores.map((s) => [s, tx.objectStore(s).getAll()]));
    tx.oncomplete = () => resolve(Object.fromEntries(stores.map((s) => [s, reqs[s].result])));
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Lesinga vart avbroten.'));
  })),
};

export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
