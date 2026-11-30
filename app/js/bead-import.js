// «+ Ny oppskrift» in the bead room: recipes from a file or pasted text (a recipe pack, or the
// answer from ChatGPT/Claude to BEAD_PROMPT), or typed in. Mirrors knit-import.js.
// Everything goes through the recipe-pack path (readImportFile → planBundle): the same checks,
// the same summary before anything is saved, and her edited recipes are never overwritten.
import { uid, slugRole } from './db.js';
import { extractJson } from './knit-import.js';
import { readImportFile } from './backup.js';
import { TECHNIQUE_SEEDS } from './techniques.js';

export const BEAD_PROMPT = `Les perleoppskrifta eg legg ved (PDF eller bilete) og gjer ho om til JSON for appen «L'atelier de Bia» (franske perleblomar).
Svar berre med JSON, utan forklaring. Lag ei nedlastbar .json-fil viss du kan. Formatet:

{
  "type": "perleoppskrift",
  "recipes": [
    {
      "name": "Lavendel",
      "collection": "Henri Purnell – Nybyrjarguiden",
      "level": "beginner",
      "yields": "1 stilk",
      "technique": "Løkkesett, perlesekvens",
      "source": "The Complete Beginner Guide, s. 16–20",
      "sourceFile": "complete-beginner-guide.pdf",
      "video": "https://youtu.be/…",
      "materials": [ { "label": "lavendel", "gramsPerUnit": 10 }, { "label": "grøn", "gramsPerUnit": 7 } ],
      "supplyNeeds": [ { "category": "wire", "spec": "0,4 mm", "label": "0,4 mm myrtetråd" }, { "category": "tape", "spec": "", "label": "Floristtape" } ],
      "components": [
        {
          "name": "Knopptrådar",
          "qtyPerUnit": 2,
          "colours": ["lavendel", "grøn"],
          "facts": ["60 cm tråd med stopparløkke", "5 knoppar per tråd"],
          "instructions": "• Klipp 60 cm tråd og lag ei lita stopparløkke i enden.\\n• Tre inn 5 × (1 grøn, 15 lavendel, 1 grøn).",
          "pages": "16–17",
          "warning": "",
          "techniques": ["tk-lokkesett"]
        }
      ],
      "warnings": []
    }
  ]
}

Reglar:
- Éi oppføring i recipes per blome/oppskrift. Har PDF-en fleire oppskrifter, ta med alle.
- level er éin av: beginner, intermediate, advanced.
- materials: éi oppføring per perlefarge, med fargenamnet på nynorsk (kvit, grøn, raud, gul, rosa, lilla, blå, svart, brun …, gjerne med «lys», «mørk», «matt», «perlemor»). gramsPerUnit er gram per ferdig blome (per «yields»). Utelat gram du ikkje finn.
- components: delane i den rekkjefølgja dei blir laga (t.d. Kronblad, Blad, Midte, Montering). qtyPerUnit er kor mange av delen som trengst til éin blome. colours er fargane frå materials som delen brukar.
- facts: dei viktigaste tala for delen (trådlengd, tal på perler, tal på rundar), korte.
- instructions: framgangsmåten for delen, kortfatta på nynorsk, eitt steg per linje med «• » først. Behald alle tal nøyaktig slik oppskrifta har dei.
- pages: sidetala i PDF-en der delen står. warning: berre om noko i oppskrifta er uklart eller ser feil ut.
- supplyNeeds: tråd, stilktråd og anna utstyr. category er éin av: wire (perletråd), stem (stilktråd), floss (brodergarn), tape (floristtape), thread, needle, findings, tool, other. spec er tjukkleik eller storleik.
- techniques: berre desse id-ane, når delen brukar teknikken: ${TECHNIQUE_SEEDS.map(([id, name]) => `${id} (${name})`).join(', ')}.
- sourceFile: filnamnet på PDF-en, likt for alle oppskriftene frå same fil.
- Bruk punktum som desimalteikn i tal (0.5). Utelat felt du ikkje finn.`;

const list = (v) => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]);
const LEVELS = { beginner: 'beginner', nybyrjar: 'beginner', nybegynner: 'beginner', lett: 'beginner', intermediate: 'intermediate', middels: 'intermediate', advanced: 'advanced', viderekomen: 'advanced', viderekommen: 'advanced', vanskeleg: 'advanced' };
const TECH_IDS = new Set(TECHNIQUE_SEEDS.map(([id]) => id));

const isKnit = (o) => /strikk|knit/i.test(o?.type || '') || (Array.isArray(o?.sizes) && (o?.sections || o?.yarns));
const isYarn = (o) => /garn|yarn/i.test(o?.type || '') || (o?.ballGrams && !o?.components);
const looksLikeRecipe = (o) => o && typeof o === 'object' && o.name && (o.materials || o.components || o.steps);

/** One recipe from the AI answer, in the shape recipe packs use (cleaned again on import). */
function toRecipe(o) {
  const materials = list(o.materials).map((m) => (typeof m === 'string' ? { label: m } : m)).filter((m) => m && (m.label || m.color))
    .map((m) => ({ role: slugRole(String(m.label || m.color)), label: String(m.label || m.color), color: String(m.color || m.label), gramsPerUnit: Number(String(m.gramsPerUnit ?? m.grams ?? 0).replace(',', '.')) || 0 }));
  const roles = new Set(materials.map((m) => m.role));
  const used = new Set();
  const components = list(o.components).filter((c) => c && c.name).map((c) => {
    let cid = slugRole(String(c.name)) || 'del';
    while (used.has(cid)) cid += '-2';
    used.add(cid);
    return {
      id: cid, name: String(c.name), qtyPerUnit: Math.max(1, Math.round(Number(c.qtyPerUnit ?? c.qty ?? 1)) || 1),
      roles: list(c.colours ?? c.colors ?? c.roles).map((x) => slugRole(String(x))).filter((r) => roles.has(r)),
      facts: list(c.facts).map(String), instructions: String(c.instructions || ''), pages: String(c.pages || ''), warning: String(c.warning || ''),
      techniques: list(c.techniques).map(String).filter((t) => TECH_IDS.has(t)),
    };
  });
  return {
    id: `r-${uid()}`, name: String(o.name), collection: String(o.collection || ''), level: LEVELS[String(o.level || '').toLowerCase()] || '',
    yields: String(o.yields || ''), technique: String(o.technique || ''), source: String(o.source || ''), sourceFile: o.sourceFile ? String(o.sourceFile) : undefined,
    video: String(o.video || ''), materials, components, supplyNeeds: list(o.supplyNeeds), warnings: list(o.warnings).map(String),
    steps: components.length ? '' : String(o.steps || ''), revision: 1,
  };
}

/**
 * Text (a file's content or a pasted answer) → an import plan, the same kind recipe packs give.
 * Accepts a recipe pack as it is, or the answer to BEAD_PROMPT (one recipe, a list, or { recipes }).
 */
export async function beadPlanFromText(text) {
  const data = extractJson(text, 80_000_000); // recipe packs carry their photos
  if (data?.app === 'beadwork') {
    if (data.kind !== 'bundle') throw new Error('Dette er ein tryggleikskopi, ikkje oppskrifter. Tryggleikskopiar blir henta fram under Innstillingar.');
    return readImportFile(new File([text], 'oppskrifter.json', { type: 'application/json' }));
  }
  const items = Array.isArray(data) ? data : data?.recipes || data?.oppskrifter || [data];
  if (items.some(isKnit)) throw new Error('Dette er eit strikkemønster. Byt til strikkestugu og legg det inn under Mønster.');
  if (items.some(isYarn)) throw new Error('Dette ser ut som ein garnbanderole, ikkje ei perleoppskrift.');
  const recipes = items.filter(looksLikeRecipe).slice(0, 100).map(toRecipe);
  if (!recipes.length) throw new Error('Fann inga perleoppskrift i teksten (manglar namn, fargar eller delar).');
  const bundle = { app: 'beadwork', kind: 'bundle', schemaVersion: 6, bundleId: 'eigne', name: recipes.length === 1 ? recipes[0].name : 'Oppskrifter frå fil', data: { recipes } };
  const plan = await readImportFile(new File([JSON.stringify(bundle)], 'oppskrifter.json', { type: 'application/json' }));
  plan.ids = recipes.map((r) => r.id);
  return plan;
}
