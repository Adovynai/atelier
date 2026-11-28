// App settings (one record) and small shared lookups.
import { db } from './db.js';

const DEFAULTS = {
  id: 'app', rows: 6, cols: 10,
  lastExport: null, firstUse: null, lastChangeAt: null,
  cmPerGram: 13, beadsPerCm: 8,
  tubeCapacity: '', // grams of 2 mm beads in a full tube; '' = not calibrated
};

export async function getSettings() {
  return { ...DEFAULTS, ...(await db.get('settings', 'app')) };
}

export async function saveSettings(patch) {
  const s = { ...(await getSettings()), ...patch, id: 'app' };
  await db.put('settings', s);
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
