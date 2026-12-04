// App settings (one record) and small shared lookups. Personal state such as
// favourites, recently viewed recipes, reading positions and text size lives
// here too: recipe bundles never write to settings, so updates can't touch it.
import { db, setAtelier } from './db.js';

const DEFAULTS = {
  id: 'app', rows: 6, cols: 10,
  lastExport: null, firstUse: null, lastChangeAt: null,
  cmPerGram: 13, beadsPerCm: 8,
  tubeCapacity: '', // grams of 2 mm beads in a full tube; '' = not calibrated
  favorites: [],    // recipe ids
  recent: [],       // recipe ids, newest first (max 6)
  readPos: {},      // recipeId -> component id last opened; 'w-<recipeId>' -> component in Arbeidsmodus
  textSize: 'normal', // normal | stor | ekstra
  seasonal: true,
  techniquesSeeded: false,
  backupPdfs: false,
  lastAtelier: 'perler', // the room she was in last time
  showBoth: false,       // no longer used: the room switch is always shown (kept so old backups stay valid)
};

function withDefaults(stored) {
  const s = { ...DEFAULTS, ...(stored || {}) };
  s.favorites = Array.isArray(s.favorites) ? s.favorites : [];
  s.recent = Array.isArray(s.recent) ? s.recent : [];
  s.readPos = s.readPos && typeof s.readPos === 'object' ? s.readPos : {};
  return s;
}

export async function getSettings() {
  return withDefaults(await db.get('settings', 'app'));
}

/**
 * Read and write in one transaction, so a change stamp (lastChangeAt) written by another save
 * in between is not put back to its old value.
 */
export async function saveSettings(patch) {
  let s = null;
  await db.tx(['settings'], (st) => {
    const g = st.settings.get('app');
    g.onsuccess = () => { s = { ...withDefaults(g.result), ...patch, id: 'app' }; st.settings.put(s); };
  });
  return s;
}

export const tubeLabel = (r, c) => String.fromCharCode(65 + r) + (c + 1);

/**
 * Backup reminder: something changed since the last export, and the last export
 * (or first use) is more than 14 days ago.
 */
export async function backupOverdue() {
  let s = await getSettings();
  if (!s.firstUse) s = await saveSettings({ firstUse: Date.now() });
  const changed = s.lastChangeAt && s.lastChangeAt > (s.lastExport || 0);
  return !!changed && Date.now() - (s.lastExport || s.firstUse) > 14 * 86400000;
}

// ---------- Personal state ----------

export async function toggleFavorite(id) {
  const s = await getSettings();
  const on = !s.favorites.includes(id);
  await saveSettings({ favorites: on ? [id, ...s.favorites] : s.favorites.filter((x) => x !== id) });
  return on;
}

export async function pushRecent(id) {
  const s = await getSettings();
  if (s.recent[0] === id) return;
  await saveSettings({ recent: [id, ...s.recent.filter((x) => x !== id)].slice(0, 6) });
}

/** Remember (or with null forget) where she was in a recipe. Keeps at most 60 positions. */
export async function setReadPos(key, compId) {
  const s = await getSettings();
  const rp = { ...s.readPos };
  if (compId) { delete rp[key]; rp[key] = compId; } else delete rp[key];
  const keys = Object.keys(rp);
  for (const k of keys.slice(0, Math.max(0, keys.length - 60))) delete rp[k];
  await saveSettings({ readPos: rp });
}

export const TEXT_SIZES = { normal: 'Normal', stor: 'Stor', ekstra: 'Ekstra stor' };

/** Apply instruction text size and season to the document (called at start and after changes). */
export function applyLook(s) {
  const root = document.documentElement;
  root.dataset.atelier = s.lastAtelier === 'strikk' ? 'strikk' : 'perler';
  root.lang = 'nn';
  root.dataset.text = s.textSize in TEXT_SIZES ? s.textSize : 'normal';
  if (s.seasonal) root.dataset.season = seasonOf(new Date()); else delete root.dataset.season;
}

/** Northern-hemisphere meteorological seasons. */
export function seasonOf(d) {
  const m = d.getMonth();
  return m >= 2 && m <= 4 ? 'spring' : m >= 5 && m <= 7 ? 'summer' : m >= 8 && m <= 10 ? 'autumn' : 'winter';
}

/** Cycle the instruction text size; returns the new label. */
export async function cycleTextSize() {
  const s = await getSettings();
  const order = Object.keys(TEXT_SIZES);
  const next = order[(order.indexOf(s.textSize) + 1) % order.length];
  applyLook(await saveSettings({ textSize: next }));
  return TEXT_SIZES[next];
}

/** Switch room: remembered for next time; the page is drawn again by the caller. */
export async function switchAtelier(id) {
  const s = await saveSettings({ lastAtelier: id === 'strikk' ? 'strikk' : 'perler' });
  setAtelier(s.lastAtelier);
  applyLook(s);
  return s.lastAtelier;
}
