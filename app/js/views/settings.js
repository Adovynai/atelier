import { h, mount, pageHeader, chooseDialog } from '../ui.js';
import { getSettings, saveSettings, applyLook, TEXT_SIZES } from '../store.js';
import { db } from '../db.js';
import { mb } from '../attachments.js';
import { exportBackup, readImportFile, downloadAppCopy } from '../backup.js';

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(n) ? Math.round(n) : lo));

/** Recipe file: say what will be added, ask before writing. Resolves true to go ahead. */
export function confirmBundle(plan) {
  const s = plan.summary;
  const lines = [
    s.added.length ? `Nye: ${s.added.join(', ')}` : null,
    s.updated.length ? `Blir oppdaterte: ${s.updated.join(', ')}` : null,
    s.unchanged ? `${s.unchanged} er uendret` : null,
    s.skipped.length ? `Blir hoppa over fordi du har endra dei: ${s.skipped.join(', ')}` : null,
  ].filter(Boolean);
  if (!s.added.length && !s.updated.length) { alert(`«${s.name}»: ingenting nytt å legge til.\n\n${lines.join('\n')}`); return false; }
  return confirm(`Legge til frå «${s.name}»?\n\n${lines.join('\n')}\n\nDine notat, prosjekt og alt anna blir verande.`);
}

/** Show what a file contains and ask before writing anything. */
async function confirmImport(plan) {
  const s = plan.summary;
  if (plan.kind === 'bundle') return confirmBundle(plan);
  const counts = Object.entries(s.counts).map(([k, n]) => `${n} ${k}`).join(', ');
  const choice = await chooseDialog({
    title: 'Hente fram tryggleikskopi?',
    options: [
      { value: 'copy', label: 'Lagre ein kopi først', hint: 'Tilrådd: tek vare på det som ligg i appen no, og hentar fram deretter' },
      { value: 'restore', label: 'Gjenopprett utan kopi', hint: `Erstattar alt med kopien${s.exportedAt ? ` frå ${new Date(s.exportedAt).toLocaleDateString('nn-NO')}` : ''}: ${counts}` },
    ],
  });
  if (!choice) return false;
  if (choice === 'copy') await exportBackup({ includePdfs: (await getSettings()).backupPdfs });
  if (s.pdfsMissing) alert(`${s.pdfsMissing === 1 ? "Én PDF" : `${s.pdfsMissing} PDF-er`} var ikkje med i kopien. Oppskriftene hugsar kva fil dei høyrer til – legg PDF-en til att frå ein av dei, så blir alle kopla på nytt.`);
  return true;
}

export async function render(root) {
  const s = await getSettings();
  const persisted = (await navigator.storage?.persisted?.()) ?? null;
  const atts = (await db.all('attachments')).filter((a) => a.blob);
  const pdfBytes = atts.reduce((n, a) => n + (a.size || 0), 0);
  const est = await navigator.storage?.estimate?.().catch(() => null);
  const pdfBox = h('input', { type: 'checkbox', checked: s.backupPdfs, onchange: (e) => saveSettings({ backupPdfs: e.target.checked }) });

  const rows = h('input', { type: 'number', min: 1, max: 26, value: s.rows, inputmode: 'numeric' });
  const cols = h('input', { type: 'number', min: 1, max: 30, value: s.cols, inputmode: 'numeric' });
  const cap = h('input', { type: 'number', min: 0, step: 'any', inputmode: 'decimal', value: s.tubeCapacity, placeholder: 't.d. 20' });
  const fileIn = h('input', { type: 'file', accept: '.zip,.json,application/zip,application/json', class: 'hidden' });
  const status = h('p', { class: 'muted small', role: 'status' });

  fileIn.addEventListener('change', async () => {
    const f = fileIn.files[0];
    fileIn.value = '';
    if (!f) return;
    try {
      status.textContent = 'Les fila …';
      const plan = await readImportFile(f);
      status.textContent = '';
      if (!(await confirmImport(plan))) return;
      status.textContent = 'Lagrar …';
      await plan.apply();
      alert(plan.kind === 'bundle' ? 'Oppskriftene er lagde til.' : 'Tryggleikskopien er henta fram.');
      // A restored backup brings its own settings (room, text size …): start fresh with them.
      if (plan.kind !== 'bundle') { location.hash = '#/'; location.reload(); return; }
      render(root);
    } catch (err) {
      status.textContent = '';
      alert('Importen vart ikkje gjennomført, og ingenting er endra.\n\n' + err.message);
    }
  });

  const last = s.lastExport ? new Date(s.lastExport).toLocaleDateString('nn-NO') : 'aldri';
  const changed = s.lastChangeAt && s.lastChangeAt > (s.lastExport || 0);

  mount(root,
    pageHeader('Innstillingar'),

    h('section', { class: 'card' },
      h('h2', {}, 'Tryggleikskopi'),
      h('p', {}, `Sist eksportert: ${last}.`, changed ? ' Det er gjort endringar sidan.' : ''),
      h('p', { class: 'muted small' }, 'Alt blir lagra berre på denne telefonen. Kopien er ei ZIP-fil med alle data og bileta som vanlege biletfiler. Lagre den der den òg finst utanfor telefonen, t.d. i iCloud Drive eller Google Disk.'),
      h('div', { class: 'row' },
        h('button', { class: 'primary', onclick: async () => { status.textContent = 'Lagar kopi …'; try { const r = await exportBackup({ includePdfs: pdfBox.checked }); status.textContent = `Kopi laga (${r.photos} bilete${r.pdfs ? `, ${r.pdfs} PDF-er` : ''}).`; render(root); } catch (e) { status.textContent = 'Kunne ikkje lage kopi: ' + e.message; } } }, 'Eksporter tryggleikskopi'),
        h('button', { onclick: () => fileIn.click() }, 'Hent fram tryggleikskopi …')),
      atts.length ? h('label', { class: 'check-field' }, pdfBox, h('span', {}, `Ta med mønster-PDF-ane (${mb(pdfBytes)})`)) : null,
      atts.length ? h('p', { class: 'muted small' }, 'PDF-ane kan alltid leggjast ved att frå originalfilene, så dei er ikkje med som standard. Bilete og dagbok er alltid med.') : null,
      h('p', { class: 'muted small' }, 'Å hente fram ein kopi erstattar alt i appen med innhaldet i kopien. Du får sjå kva kopien inneheld, og kan lagre ein kopi av det som er her no, før noko blir endra. Nye oppskrifter frå fil blir lagde til under Oppskrifter → «+ Ny».'),
      status, fileIn),

    h('section', { class: 'card' },
      h('h2', {}, 'Perlerør'),
      h('label', {}, h('span', {}, 'Eit fullt rør rommar ca. (gram)'), cap),
      h('p', { class: 'muted small' }, 'Valfritt. Veg eit fullt rør med 2 mm perler (trekk frå vekta av eit tomt rør). Då kan appen rekne ut kor mykje som er att ut frå «Full / Halv / Lite», utan at du må vege kvart rør.'),
      h('details', { class: 'grid-settings' },
        h('summary', {}, 'Storleiken på rutenettet'),
        h('p', { class: 'muted small' }, 'Tilpass til arbeidsstasjonen. Radene har bokstavar (A, B …), kolonnane tal.'),
        h('div', { class: 'row' }, h('label', {}, h('span', {}, 'Rader'), rows), h('label', {}, h('span', {}, 'Kolonnar'), cols))),
      h('button', {
        class: 'primary',
        onclick: async () => {
          const c = parseFloat(String(cap.value).replace(',', '.'));
          await saveSettings({ rows: clamp(+rows.value, 1, 26), cols: clamp(+cols.value, 1, 30), tubeCapacity: c > 0 ? c : '' });
          status.textContent = '';
          render(root);
        },
      }, 'Lagre')),

    h('section', { class: 'card' },
      h('h2', {}, 'Utsjånad'),
      h('label', {}, h('span', {}, 'Tekststorleik i oppskrifter og arbeidsmodus'),
        h('select', { onchange: async (e) => applyLook(await saveSettings({ textSize: e.target.value })) },
          Object.entries(TEXT_SIZES).map(([k, l]) => h('option', { value: k, selected: k === s.textSize }, l)))),
      h('label', { class: 'check-field' },
        h('input', { type: 'checkbox', checked: s.seasonal, onchange: async (e) => applyLook(await saveSettings({ seasonal: e.target.checked })) }),
        h('span', {}, 'Årstidspreg (ei lita teikning og litt endra farge gjennom året)'))),

    h('section', { class: 'card' },
      h('h2', {}, 'Om appen'),
      h('p', { class: 'muted small' },
        'Appen fungerer utan nett og har ingen konto. ',
        persisted === true ? 'Lagringa er merkt som varig.'
          : persisted === false ? 'Lagringa er ikkje merkt som varig – bruk appen frå heimeskjermen og ta tryggleikskopi jamleg.' : '',
        est?.usage ? ` Brukar ca. ${mb(est.usage)}${pdfBytes ? ` (PDF-er ${mb(pdfBytes)})` : ''}.` : ''),
      h('button', { onclick: async () => { try { await downloadAppCopy(); } catch (e) { alert(e.message); } } }, 'Last ned ein kopi av appen')),
  );
}
