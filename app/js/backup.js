// Backups (ZIP: data.json + photos as .jpg files), restore, recipe bundles,
// and a downloadable copy of the app itself.
import { db, STORES, SCHEMA_VERSION } from './db.js';
import { makeZip, readZip } from './zip.js';
import { cleanStores, clean, photoBlobFromDataUrl, upgradeLegacyBackup } from './sanitize.js';
import { saveSettings } from './store.js';

const DATA_STORES = STORES.filter((s) => s !== 'photos');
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

export async function exportBackup() {
  const data = {};
  for (const s of DATA_STORES) data[s] = await db.all(s);
  const photos = await db.all('photos');
  const files = [];
  const index = [];
  for (const p of photos) {
    const name = `bilder/${p.id}.${ext(p.blob.type)}`;
    files.push({ name, data: new Uint8Array(await p.blob.arrayBuffer()) });
    index.push({ id: p.id, file: name, type: p.blob.type || 'image/jpeg', createdAt: p.createdAt });
  }
  const exportedAt = new Date().toISOString();
  const manifest = { app: 'beadwork', kind: 'backup', schemaVersion: SCHEMA_VERSION, exportedAt, data, photos: index };
  files.unshift({ name: 'data.json', data: JSON.stringify(manifest) });
  files.push({ name: 'LES-MEG.txt', data: "Sikkerhetskopi fra L'atelier de Bia.\nGjenopprett i appen: Innstillinger → «Importer fil …».\nBildene ligger i mappen «bilder» og kan åpnes uten appen.\n" });
  download(makeZip(files), `atelier-sikkerhetskopi-${exportedAt.slice(0, 10)}.zip`);
  await saveSettings({ lastExport: Date.now() });
  return { photos: photos.length };
}

// ---------- Reading a file ----------

/**
 * Read and validate a file without writing anything.
 * Returns a plan: { kind: 'backup'|'bundle', summary, apply() }.
 */
export async function readImportFile(file) {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (isZip) return planBackupFromZip(buf);
  let json;
  try { json = JSON.parse(new TextDecoder().decode(buf)); } catch { throw new Error('Filen kunne ikke leses (verken ZIP eller JSON).'); }
  if (!json || json.app !== 'beadwork') throw new Error("Dette er ikke en fil fra L'atelier de Bia.");
  if (json.kind === 'bundle') return planBundle(json);
  return planLegacyBackup(json);
}

function planBackupFromZip(buf) {
  const files = readZip(buf);
  const manifestBytes = files.get('data.json');
  if (!manifestBytes) throw new Error('Sikkerhetskopien mangler data.json.');
  const json = JSON.parse(new TextDecoder().decode(manifestBytes));
  if (json.app !== 'beadwork' || json.kind !== 'backup') throw new Error('Filen er ikke en sikkerhetskopi fra appen.');
  if ((json.schemaVersion || 0) > SCHEMA_VERSION) throw new Error('Sikkerhetskopien er laget av en nyere versjon av appen. Oppdater appen først.');
  const photos = [];
  for (const p of json.photos || []) {
    const data = files.get(p.file);
    if (!data || !/^image\/(jpeg|png|webp)$/.test(p.type || 'image/jpeg') || !/^[\w.:\-]{1,120}$/.test(p.id)) continue;
    photos.push({ id: p.id, blob: new Blob([data.slice()], { type: p.type || 'image/jpeg' }), createdAt: p.createdAt });
  }
  return planRestore(json.data, photos, json.exportedAt);
}

function planLegacyBackup(json) {
  if (!json.data) throw new Error('Filen mangler innhold.');
  const { data, photos } = upgradeLegacyBackup(json);
  return planRestore(data, photos, json.exportedAt);
}

function planRestore(rawData, photos, exportedAt) {
  const { data, dropped } = cleanStores(rawData);
  // Drop photo references that point nowhere.
  const photoIds = new Set(photos.map((p) => p.id));
  for (const j of data.journal) j.photoIds = j.photoIds.filter((id) => photoIds.has(id));
  for (const r of data.recipes) if (r.photoId && !photoIds.has(r.photoId)) delete r.photoId;
  const summary = {
    exportedAt,
    counts: {
      'dagbokinnlegg': data.journal.length, 'bilder': photos.length, 'oppskrifter': data.recipes.length,
      'prosjekter': data.projects.length, 'perler': data.beads.length, 'utstyr': data.supplies.length,
    },
    dropped,
  };
  return {
    kind: 'backup',
    summary,
    // Everything in one transaction: either the whole backup is restored, or nothing changes.
    apply: () => db.tx(STORES, (st) => {
      for (const s of STORES) st[s].clear();
      for (const s of DATA_STORES) for (const rec of data[s]) st[s].put(rec);
      for (const p of photos) st.photos.put({ id: p.id, blob: p.blob, createdAt: p.createdAt || Date.now() });
    }),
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
  if (!incoming.length) throw new Error('Pakken inneholder ingen gyldige oppskrifter.');
  const added = [], updated = [], unchanged = [], skipped = [];
  for (const x of incoming) {
    const cur = await db.get('recipes', x.r.id);
    if (!cur) added.push(x);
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
    if (!res.ok) throw new Error(`Kunne ikke hente ${path}`);
    files.push({ name: `atelier/${path}`, data: new Uint8Array(await res.arrayBuffer()) });
  }
  files.push({ name: 'atelier/LES-MEG.txt', data: "Kopi av appen L'atelier de Bia.\nSe docs/gjenoppretting.md i prosjektmappen for hvordan den publiseres på nytt.\nFor å teste lokalt: åpne mappen i en terminal og kjør «python3 -m http.server», gå til http://localhost:8000\n" });
  download(makeZip(files), `atelier-app-${new Date().toISOString().slice(0, 10)}.zip`);
}
