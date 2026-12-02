// «Teknikkheftet»: technique pages are recipes with kind 'technique'. The app
// only creates empty pages with names (no instructions are invented); verified
// text arrives through a recipe pack with the same ids, or she writes her own.
// Her notes live in the notes store and are never touched by imports.
import { db } from './db.js';
import { getSettings, saveSettings } from './store.js';

export const TECHNIQUE_SEEDS = [
  ['tk-grunnramme', 'Grunnramme'],
  ['tk-lokkesett', 'Løkker og løkkesett'],
  ['tk-runder', 'Løkker med rundar'],
  ['tk-forsterkning', 'Forsterking'],
  ['tk-montering', 'Montering og feste til stilken'],
  ['tk-stilk', 'Stilk: floristtape og brodergarn'],
];

export const isTechnique = (r) => r?.kind === 'technique' || !!r?.reference;

/** Create the empty technique pages once. Deleted pages are not recreated. */
export async function ensureTechniques() {
  const s = await getSettings();
  if (s.techniquesSeeded) return;
  const existing = new Set((await db.allRaw('recipes')).map((r) => r.id));
  await db.tx(['recipes'], (st) => {
    for (const [id, name] of TECHNIQUE_SEEDS) {
      if (existing.has(id)) continue;
      st.recipes.put({
        id, name, kind: 'technique', placeholder: true, collection: 'Teknikkheftet', steps: '', revision: 1,
        origin: { bundleId: 'atelier', revision: 1 }, editedByUser: false, updatedAt: Date.now(),
      });
    }
  }, { sync: false }); // the same placeholders on every device: no change time, so syncing never trades them back and forth
  await saveSettings({ techniquesSeeded: true });
}
