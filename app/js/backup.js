// Backups (ZIP: data.json + photos as .jpg files), restore, recipe bundles,
// and a downloadable copy of the app itself.
import { db, STORES, SCHEMA_VERSION, atelierOf } from './db.js';
import { makeZip, readZip, crc32 } from './zip.js';
import { cleanStores, clean, photoBlobFromDataUrl, upgradeLegacyBackup } from './sanitize.js';
import { saveSettings } from './store.js';

const DATA_STORES = STORES.filter((s) => s !== 'photos' && s !== 'attachments');
const ext = (type) => (type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg');

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

// ---------- Export ----------

/**
 * includePdfs: PDF attachments are large (often 15–20 MB each) and can always be
 * attached again from the original files, so they are left out unless asked for.
 * Their metadata and recipe links are always kept; re-attaching the same file
 * restores every link.
 *
 * Everything is read in one transaction, so the copy is a consistent picture.
 * The browser can't tell whether the file was actually saved, so this does not
 * record the backup as taken: call markBackupSaved() once she confirms.
 */
/** A file for the ZIP as the stored blob plus its checksum: the bytes are read once and let go. */
async function blobEntry(name, blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return { name, blob, crc: crc32(bytes), size: bytes.length };
}

/**
 * Builds the backup ZIP. includePdfs: true/false, or a function (attachment) => boolean.
 * sync: extra header for sync files ({ device, at }); a sync file is a complete backup too.
 * deliver: false returns the Blob instead of downloading it (sync hands it to the share sheet).
 */
export async function buildBackup({ includePdfs = false, sync = null } = {}) {
  const snap = await db.snapshot(STORES); // both rooms
  const data = {};
  for (const s of DATA_STORES) data[s] = snap[s];
  // Deletions older than about a year are surely on both devices by now.
  const yearAgo = Date.now() - 400 * 86400000;
  data.tombstones = (snap.tombstones || []).filter((t) => (t.at || 0) > yearAgo);
  const files = [];
  const index = [];
  for (const p of snap.photos) {
    if (!(p.blob instanceof Blob)) continue;
    const name = `bilder/${p.id}.${ext(p.blob.type)}`;
    files.push(await blobEntry(name, p.blob));
    index.push({ id: p.id, file: name, type: p.blob.type || 'image/jpeg', createdAt: p.createdAt, mod: p._mod || undefined });
  }
  data.attachments = [];
  let pdfCount = 0;
  const wantPdf = typeof includePdfs === 'function' ? includePdfs : () => !!includePdfs;
  for (const a of snap.attachments) {
    const { blob, ...meta } = a;
    if (blob && wantPdf(a)) {
      meta.file = `vedlegg/${a.id}.pdf`;
      files.push(await blobEntry(meta.file, blob));
      pdfCount++;
    }
    data.attachments.push(meta);
  }
  const exportedAt = new Date().toISOString();
  const manifest = { app: 'beadwork', kind: 'backup', schemaVersion: SCHEMA_VERSION, exportedAt, data, photos: index, pdfsIncluded: pdfCount > 0, ...(sync ? { sync } : {}) };
  files.unshift({ name: 'data.json', data: JSON.stringify(manifest) });
  files.push({ name: 'LES-MEG.txt', data: "Tryggleikskopi frå L'atelier de Bia.\nHent fram i appen: Innstillingar → «Hent fram tryggleikskopi …».\nBileta ligg i mappa «bilder» og kan opnast utan appen.\n" });
  const zip = makeZip(files);
  files.length = 0; // let the copies go before the download holds the blob
  return { zip, exportedAt, photos: index.length, pdfs: pdfCount, pdfsLeftOut: snap.attachments.filter((a) => a.blob).length - pdfCount, bytes: zip.size };
}

export async function exportBackup({ includePdfs = false } = {}) {
  const r = await buildBackup({ includePdfs });
  download(r.zip, `atelier-sikkerhetskopi-${r.exportedAt.slice(0, 10)}.zip`);
  return r;
}

/** She has said the file is saved: the reminder can rest. */
export const markBackupSaved = () => saveSettings({ lastExport: Date.now() });

// ---------- Reading a file ----------

/**
 * Read and validate a file without writing anything.
 * Returns a plan: { kind: 'backup'|'bundle', summary, apply() }.
 */
export async function readImportFile(file) {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (isZip) return planBackupFromZip(buf, file);
  let json;
  try { json = JSON.parse(new TextDecoder().decode(buf)); } catch { throw new Error('Fila kunne ikkje lesast (verken ZIP eller JSON).'); }
  if (!json || json.app !== 'beadwork') throw new Error("Dette er ikkje ei fil frå L'atelier de Bia.");
  if (json.kind === 'bundle') return planBundle(json);
  return planLegacyBackup(json);
}

const PHOTO_ID = /^[\w.:\-]{1,120}$/;
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

function planBackupFromZip(buf, file = null) {
  const p = parseBackupZip(buf, file);
  return planRestore(p.json.data, p.photos, p.json.exportedAt, p.pdfs, { pdfsBad: p.pdfsBad });
}

/** A backup (or sync) ZIP, checked and read: { json, photos, pdfs, pdfsBad }. Throws on damage. */
export function parseBackupZip(buf, file = null) {
  const files = readZip(buf);
  // Photos and PDFs as slices of the chosen file (no second copy in memory) once their CRC is checked.
  const part = (bytes, type) => (file ? file.slice(bytes.byteOffset, bytes.byteOffset + bytes.length, type) : new Blob([bytes], { type }));
  if (files.bad.includes('data.json')) throw new Error('Tryggleikskopien er skadd (data.json stemmer ikkje).');
  const manifestBytes = files.get('data.json');
  if (!manifestBytes) throw new Error('Tryggleikskopien manglar data.json.');
  let json;
  try { json = JSON.parse(new TextDecoder().decode(manifestBytes)); } catch { throw new Error('Tryggleikskopien er skadd (data.json kan ikkje lesast).'); }
  if (!json || json.app !== 'beadwork' || json.kind !== 'backup') throw new Error('Fila er ikkje ein tryggleikskopi frå appen.');
  if ((json.schemaVersion || 0) > SCHEMA_VERSION) throw new Error('Tryggleikskopien er laga av ein nyare versjon av appen. Oppdater appen først.');
  checkStructure(json.data);
  const photos = [];
  for (const p of Array.isArray(json.photos) ? json.photos : []) {
    const data = p && typeof p.file === 'string' ? files.get(p.file) : null;
    if (!data || !/^image\/(jpeg|png|webp)$/.test(p.type || 'image/jpeg') || !PHOTO_ID.test(p.id)) continue; // reported as missing below
    photos.push({ id: p.id, blob: part(data, p.type || 'image/jpeg'), createdAt: p.createdAt, mod: Number.isFinite(p.mod) ? p.mod : undefined });
  }
  // PDFs included in the ZIP (optional); entries without a file are restored as links waiting for the PDF.
  const pdfs = new Map();
  let pdfsBad = 0;
  for (const a of json.data.attachments || []) {
    if (!a || typeof a.file !== 'string') continue;
    const bytes = files.get(a.file);
    if (bytes && bytes[0] === 0x25 && bytes[1] === 0x50) pdfs.set(a.id, part(bytes, 'application/pdf')); // "%P"
    else pdfsBad++;
  }
  return { json, photos, pdfs, pdfsBad };
}

/**
 * A backup must have its data as an object of arrays. A missing or mistyped store is a
 * damaged file, not an empty one: reject before anything is touched. Records that are not
 * objects and duplicate ids also mean damage (the app can't produce either).
 * Older backups simply lack the stores added later; that is fine.
 */
function checkStructure(data) {
  const damaged = () => new Error('Tryggleikskopien er skadd eller ufullstendig.');
  if (!isPlainObject(data)) throw damaged();
  const known = STORES.filter((s) => s !== 'photos');
  if (!['journal', 'recipes', 'projects', 'beads'].every((s) => Array.isArray(data[s]))) throw damaged();
  for (const s of known) {
    if (data[s] === undefined) continue;
    if (!Array.isArray(data[s])) throw damaged();
    const seen = new Set();
    for (const r of data[s]) {
      if (!isPlainObject(r)) throw damaged();
      if (typeof r.id === 'string') { if (seen.has(r.id)) throw damaged(); seen.add(r.id); }
    }
  }
}

function planLegacyBackup(json) {
  if (!isPlainObject(json.data)) throw new Error('Fila manglar innhald.');
  const { data, photos } = upgradeLegacyBackup(json);
  return planRestore(data, photos, json.exportedAt);
}

/** Photo ids that records point to. */
function photoRefs(data) {
  const refs = new Set();
  const add = (v) => { if (typeof v === 'string' && v) refs.add(v); };
  for (const j of data.journal || []) (j.photoIds || []).forEach(add);
  for (const s of ['recipes', 'inspiration', 'yarns', 'yarnStock']) for (const r of data[s] || []) add(r.photoId);
  return refs;
}

function planRestore(rawData, photos, exportedAt, pdfs = new Map(), damage = {}) {
  const { data, dropped, cut } = cleanStores(rawData);
  // Photo references that point nowhere are counted (to warn) and removed (no broken images).
  const photoIds = new Set(photos.map((p) => p.id));
  const missing = [...photoRefs(data)].filter((id) => !photoIds.has(id));
  for (const j of data.journal) j.photoIds = j.photoIds.filter((id) => photoIds.has(id));
  for (const s of ['recipes', 'inspiration', 'yarns', 'yarnStock']) for (const r of data[s] || []) if (r.photoId && !photoIds.has(r.photoId)) r.photoId = s === 'recipes' ? undefined : null;
  const total = DATA_STORES.filter((s) => s !== 'settings' && s !== 'tombstones').reduce((n, s) => n + (data[s] || []).length, 0);
  const summary = {
    exportedAt,
    counts: {
      'dagbokinnlegg': data.journal.length, 'bilete': photos.length, 'oppskrifter': data.recipes.length,
      'prosjekt': data.projects.length, 'perler': data.beads.length, 'utstyr': data.supplies.length,
      'inspirasjonar': data.inspiration.length, 'garn': (data.yarns || []).length, 'pinnar': (data.needles || []).length, 'PDF-ar': pdfs.size,
    },
    pdfsMissing: data.attachments.filter((a) => !pdfs.has(a.id)).length,
    photosMissing: missing.length,
    pdfsDamaged: damage.pdfsBad || 0,
    dropped, cut, empty: total === 0,
  };
  return {
    kind: 'backup',
    summary,
    // Everything in one transaction: either the whole backup is restored, or nothing changes.
    // A PDF already on the phone is kept when the backup only has its link (a copy made without PDFs).
    apply: async () => {
      const existing = new Map((await db.allRaw('attachments')).filter((a) => a.blob).map((a) => [a.id, a.blob]));
      // This device's own name and sync history stay; everything else comes from the copy.
      const here = (await db.getRaw('settings', 'app')) || {};
      const own = Object.fromEntries(['deviceName', 'syncOutAt', 'syncInAt', 'syncInFrom', 'syncInFile'].map((k) => [k, here[k]]));
      await db.tx(STORES, (st) => {
        for (const s of STORES) st[s].clear();
        for (const s of DATA_STORES) for (const rec of data[s] || []) st[s].put(s === 'settings' ? { ...rec, ...own } : rec);
        for (const p of photos) st.photos.put({ id: p.id, blob: p.blob, createdAt: p.createdAt || Date.now(), ...(p.mod ? { _mod: p.mod } : {}) });
        for (const a of data.attachments) st.attachments.put({ ...a, blob: pdfs.get(a.id) || existing.get(a.id) || null });
      }, { track: false, sync: false });
      return { pdfsWaiting: data.attachments.filter((a) => !pdfs.has(a.id) && !existing.has(a.id)).length };
    },
  };
}

// ---------- Recipe bundles ----------

/**
 * Bundles add or update recipes. Rules:
 * - new id → added
 * - recipe she has edited → never overwritten (reported as skipped)
 * - same or newer revision already present → unchanged
 * - older revision present → updated (her personal notes live elsewhere and are kept)
 */
async function planBundle(json) {
  const bundleId = typeof json.bundleId === 'string' && /^[\w.:\-]{1,120}$/.test(json.bundleId) ? json.bundleId : 'bundle';
  const incoming = [];
  for (const raw of json.data?.recipes || []) {
    const r = clean.recipe(raw);
    if (!r.id || !r.name) continue;
    const blob = photoBlobFromDataUrl(raw.photo);
    incoming.push({ r: { ...r, origin: { bundleId, revision: r.revision }, editedByUser: false }, blob });
  }
  if (!incoming.length) throw new Error('Pakken inneheld ingen gyldige oppskrifter.');
  if (new Set(incoming.map((x) => x.r.id)).size !== incoming.length) throw new Error('Pakken er skadd: same oppskrift står der to gonger.');
  const added = [], updated = [], unchanged = [], skipped = [];
  for (const x of incoming) {
    const cur = await db.getRaw('recipes', x.r.id); // across rooms: an id taken in strikkestugu is never overwritten
    if (!cur) added.push(x);
    else if (cur.kind === 'knit' || atelierOf(cur) !== 'perler' || (cur.kind === 'technique') !== (x.r.kind === 'technique')) skipped.push(x);
    else if (cur.editedByUser) skipped.push(x);
    else if ((cur.revision || 1) >= x.r.revision) unchanged.push(x);
    else updated.push({ ...x, cur });
  }
  return {
    kind: 'bundle',
    summary: { name: json.name || 'Oppskriftspakke', added: added.map((x) => x.r.name), updated: updated.map((x) => x.r.name), unchanged: unchanged.length, skipped: skipped.map((x) => x.r.name) },
    apply: () => db.tx(['recipes', 'photos'], (st) => {
      for (const x of [...added, ...updated]) {
        const rec = { ...x.r, updatedAt: Date.now() };
        if (x.blob) { rec.photoId = `rp-${x.r.id}`; st.photos.put({ id: rec.photoId, blob: x.blob, createdAt: Date.now() }); }
        else if (x.cur?.photoId) rec.photoId = x.cur.photoId;
        st.recipes.put(rec);
      }
    }),
  };
}

// ---------- A copy of the app itself ----------

/** ZIP of every app file (the same list the offline cache uses). */
export async function downloadAppCopy() {
  const list = (self.APP_ASSETS || []).filter((a) => a !== './');
  const files = [];
  for (const path of list) {
    const res = await fetch(path, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`Kunne ikkje hente ${path}`);
    files.push({ name: `atelier/${path}`, data: new Uint8Array(await res.arrayBuffer()) });
  }
  files.push({ name: 'atelier/LES-MEG.txt', data: "Kopi av appen L'atelier de Bia.\nSjå docs/gjenoppretting.md i prosjektmappa for korleis han blir publisert på nytt.\nFor å teste lokalt: opne mappa i ein terminal og kjør «python3 -m http.server», gå til http://localhost:8000\n" });
  download(makeZip(files), `atelier-app-${new Date().toISOString().slice(0, 10)}.zip`);
}
