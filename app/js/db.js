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
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Appen er open i ein annan fane. Lukk den og prøv att.'));
  });
  return dbPromise;
}

function run(store, mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const request = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(request ? request.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Lagringa vart avbrutt.'));
  }));
}

let changeTimer;
function markChanged(store) {
  if (UNTRACKED.has(store)) return;
  clearTimeout(changeTimer);
  // Read and write in one transaction so a settings change in between is never lost.
  changeTimer = setTimeout(() => {
    run('settings', 'readwrite', (st) => {
      const g = st.get('app');
      g.onsuccess = () => st.put({ ...(g.result || {}), id: 'app', lastChangeAt: Date.now() });
    }).catch(() => {});
  }, 300);
}

export const db = {
  /** Records of the current room (shared stores) or all records (room-specific stores). */
  all: async (store) => {
    const rows = await run(store, 'readonly', (s) => s.getAll());
    return SCOPED.has(store) ? rows.filter((r) => atelierOf(r) === currentAtelier) : rows;
  },
  /** Every record regardless of room: only for backup, restore and migrations. */
  allRaw: (store) => run(store, 'readonly', (s) => s.getAll()),
  get: (store, id) => run(store, 'readonly', (s) => s.get(id)),
  put: async (store, obj) => {
    // New records in shared stores belong to the room they were made in; existing ones keep theirs.
    if (SCOPED.has(store) && obj && !obj.atelier && currentAtelier !== 'perler') obj = { ...obj, atelier: currentAtelier };
    const r = await run(store, 'readwrite', (s) => s.put(obj)); markChanged(store); return r;
  },
  del: async (store, id) => { const r = await run(store, 'readwrite', (s) => s.delete(id)); markChanged(store); return r; },
  count: async (store) => (SCOPED.has(store) ? (await db.all(store)).length : run(store, 'readonly', (s) => s.count())),

  /**
   * One transaction over several stores. fn(stores) queues requests; resolves when
   * everything is committed, rejects (and nothing is kept) if any request fails.
   */
  tx: (stores, fn) => open().then((dbh) => new Promise((resolve, reject) => {
    const tx = dbh.transaction(stores, 'readwrite');
    const map = Object.fromEntries(stores.map((s) => [s, tx.objectStore(s)]));
    try { fn(map); } catch (err) { tx.abort(); reject(err); return; }
    tx.oncomplete = () => { stores.forEach(markChanged); resolve(); };
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Lagringa vart avbrutt – ingenting vart endra.'));
  })),
};

export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
