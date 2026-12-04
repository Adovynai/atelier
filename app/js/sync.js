// «Synkroniser»: keeps the phone and the Mac the same through a file in iCloud Drive.
// No server and no account: each device saves its data as a sync file (a complete backup with
// change times), and the other device merges that file into its own data.
//
// Merge rule, per record: the newest version wins – the record here, the record in the file,
// or a deletion (tombstone) from either side. Records changed before sync existed have time 0,
// so on the first sync nothing is overwritten, only added. A PDF already here is kept when the
// file only has its link (sync files carry only PDFs that are new since the last sync).
import { db, STORES, SYNCED } from './db.js';
import { buildBackup, parseBackupZip } from './backup.js';
import { cleanStores } from './sanitize.js';
import { getSettings, saveSettings } from './store.js';
import { loadColourChoices } from './model.js';

const isTouch = () => navigator.maxTouchPoints > 1 || /iPhone|iPad|Android/.test(navigator.userAgent);

/** A name for this device, used in file names and «henta frå …». */
export function guessDeviceName() {
  if (/iPhone/.test(navigator.userAgent)) return 'Telefonen';
  if (/iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'iPaden';
  if (/Macintosh|Mac OS X/.test(navigator.userAgent)) return 'Mac-en';
  return 'Denne eininga';
}
export async function deviceName() { return (await getSettings()).deviceName || guessDeviceName(); }

const slug = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/å/g, 'a').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'eining';
const stamp = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;

/**
 * Builds this device's sync file. PDFs: only those changed since this device last saved a sync
 * file (or all, when asked), so the file stays small; photos always (they are small).
 * Returns { file, name, ... } – the caller hands `file` to the share sheet or downloads it.
 */
export async function buildSyncFile({ allPdfs = false } = {}) {
  const s = await getSettings();
  const device = s.deviceName || guessDeviceName();
  const since = allPdfs ? 0 : s.syncOutAt || 0;
  const r = await buildBackup({ includePdfs: (a) => !since || (a._mod || 0) > since || (a.createdAt || 0) > since, sync: { device, at: Date.now() } });
  const name = `atelier-synk-${slug(device)}-${stamp(new Date())}.zip`;
  return { ...r, name, device, file: new File([r.zip], name, { type: 'application/zip' }) };
}

/**
 * Hands the sync file over: the share sheet on a phone («Lagre i Filer» → iCloud Drive),
 * a download on a computer (Safari's download folder can be set to iCloud Drive).
 * Must be called straight from a tap: the share sheet needs it.
 * Resolves 'shared' | 'downloaded' | 'cancelled'.
 */
export async function deliverSyncFile(built) {
  if (isTouch() && navigator.canShare?.({ files: [built.file] })) {
    try { await navigator.share({ files: [built.file], title: built.name }); return 'shared'; } catch (e) { if (e?.name === 'AbortError') return 'cancelled'; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(built.zip); a.download = built.name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return 'downloaded';
}

/** She has said the file is saved: it counts as a backup too. */
export async function markSyncSaved() { const now = Date.now(); await saveSettings({ syncOutAt: now, lastExport: now }); }

/** Read a chosen sync file and work out what merging it would change (nothing is written yet). */
export async function planSync(file) {
  const buf = await file.arrayBuffer();
  const head = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  if (head[0] !== 0x50 || head[1] !== 0x4b) throw new Error('Dette er ikkje ei synk-fil (vel fila som heiter «atelier-synk-…»).');
  const parsed = parseBackupZip(buf, file);
  const sync = parsed.json.sync;
  if (!sync) throw new Error('Dette er ein vanleg tryggleikskopi, ikkje ei synk-fil. Tryggleikskopiar blir henta fram under «Hent fram tryggleikskopi».');
  const incoming = cleanStores(parsed.json.data).data;
  incoming.photos = parsed.photos.map((p) => ({ id: p.id, blob: p.blob, createdAt: p.createdAt || 0, ...(p.mod ? { _mod: p.mod } : {}) }));

  const local = await db.snapshot([...SYNCED, 'tombstones']);
  const time = (r) => (r && r._mod) || 0;
  const tombs = new Map();
  for (const t of [...(local.tombstones || []), ...(incoming.tombstones || [])]) if (!tombs.has(t.id) || tombs.get(t.id).at < t.at) tombs.set(t.id, t);
  const localTombs = new Map((local.tombstones || []).map((t) => [t.id, t]));

  const puts = []; const dels = []; const counts = { nye: 0, endra: 0, sletta: 0 };
  for (const store of SYNCED) {
    const here = new Map((local[store] || []).map((r) => [r.id, r]));
    const there = new Map((incoming[store] || []).map((r) => [r.id, r]));
    for (const id of new Set([...here.keys(), ...there.keys()])) {
      const lr = here.get(id), ir = there.get(id), gone = tombs.get(`${store}:${id}`)?.at || 0;
      if (ir && time(ir) > Math.max(lr ? time(lr) : -1, gone)) {
        if (store === 'attachments') { const pdf = parsed.pdfs.get(id) || lr?.blob || null; const { file: _f, ...meta } = ir; puts.push({ store, rec: { ...meta, blob: pdf } }); }
        else puts.push({ store, rec: ir });
        if (lr) counts.endra++; else counts.nye++;
      } else if (ir && !lr && !gone && time(ir) === 0) {
        // Never changed since sync came in, and not here: it was added before syncing began.
        if (store === 'attachments') { const { file: _f, ...meta } = ir; puts.push({ store, rec: { ...meta, blob: parsed.pdfs.get(id) || null } }); }
        else puts.push({ store, rec: ir });
        counts.nye++;
      } else if (lr && gone > time(lr)) {
        dels.push({ store, id });
        counts.sletta++;
      } else if (store === 'attachments' && lr && !lr.blob && parsed.pdfs.get(id)) {
        puts.push({ store, rec: { ...lr, blob: parsed.pdfs.get(id) } }); // the PDF this device was waiting for
        counts.endra++;
      }
    }
  }
  const newTombs = [...tombs.values()].filter((t) => !localTombs.has(t.id) || localTombs.get(t.id).at < t.at);
  const colourChoices = incoming.settings?.[0]?.colourChoices || {};
  return {
    from: sync.device || 'den andre eininga', at: sync.at || Date.parse(parsed.json.exportedAt) || 0, file: file.name, counts,
    apply: async () => {
      await db.tx([...SYNCED, 'tombstones'], (st) => {
        for (const p of puts) st[p.store].put(p.rec);
        for (const d of dels) st[d.store].delete(d.id);
        for (const t of newTombs) st.tombstones.put(t);
      }, { track: false, sync: false });
      // Colour choices she made on the other device are added; her choices here win.
      const s = await getSettings();
      await saveSettings({ colourChoices: { ...colourChoices, ...(s.colourChoices || {}) }, syncInAt: Date.now(), syncInFrom: sync.device || '', syncInFile: file.name });
      await loadColourChoices().catch(() => {});
    },
  };
}

/** Is this device's data newer than its last sync file? (for the reminder on the sync card) */
export async function unsyncedChanges() {
  const s = await getSettings();
  return !!s.lastChangeAt && (!s.syncOutAt || s.lastChangeAt > s.syncOutAt);
}

export { STORES };
