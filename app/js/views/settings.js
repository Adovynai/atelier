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
    s.updated.length ? `Oppdateres: ${s.updated.join(', ')}` : null,
    s.unchanged ? `${s.unchanged} er uendret` : null,
    s.skipped.length ? `Hoppes over fordi du har endret dem: ${s.skipped.join(', ')}` : null,
  ].filter(Boolean);
  if (!s.added.length && !s.updated.length) { alert(`«${s.name}»: ingenting nytt å legge til.\n\n${lines.join('\n')}`); return false; }
  return confirm(`Legge til fra «${s.name}»?\n\n${lines.join('\n')}\n\nDine notater, prosjekter og alt annet beholdes.`);
}

/** Show what a file contains and ask before writing anything. */
async function confirmImport(plan) {
  const s = plan.summary;
  if (plan.kind === 'bundle') return confirmBundle(plan);
  const counts = Object.entries(s.counts).map(([k, n]) => `${n} ${k}`).join(', ');
  const choice = await chooseDialog({
    title: 'Gjenopprette sikkerhetskopi?',
    options: [
      { value: 'copy', label: 'Lagre en kopi først', hint: 'Anbefalt: tar vare på det som ligger i appen nå, og gjenoppretter deretter' },
      { value: 'restore', label: 'Gjenopprett uten kopi', hint: `Erstatter alt med kopien${s.exportedAt ? ` fra ${new Date(s.exportedAt).toLocaleDateString('nb-NO')}` : ''}: ${counts}` },
    ],
  });
  if (!choice) return false;
  if (choice === 'copy') await exportBackup({ includePdfs: (await getSettings()).backupPdfs });
  if (s.pdfsMissing) alert(`${s.pdfsMissing === 1 ? "Én PDF" : `${s.pdfsMissing} PDF-er`} var ikke med i kopien. Oppskriftene husker hvilken fil de hører til – legg PDF-en til igjen fra en av dem, så kobles alle på nytt.`);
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
  const cap = h('input', { type: 'number', min: 0, step: 'any', inputmode: 'decimal', value: s.tubeCapacity, placeholder: 'f.eks. 20' });
  const fileIn = h('input', { type: 'file', accept: '.zip,.json,application/zip,application/json', class: 'hidden' });
  const status = h('p', { class: 'muted small', role: 'status' });

  fileIn.addEventListener('change', async () => {
    const f = fileIn.files[0];
    fileIn.value = '';
    if (!f) return;
    try {
      status.textContent = 'Leser filen …';
      const plan = await readImportFile(f);
      status.textContent = '';
      if (!(await confirmImport(plan))) return;
      status.textContent = 'Lagrer …';
      await plan.apply();
      alert(plan.kind === 'bundle' ? 'Oppskriftene er lagt til.' : 'Sikkerhetskopien er gjenopprettet.');
      render(root);
    } catch (err) {
      status.textContent = '';
      alert('Importen ble ikke gjennomført, og ingenting er endret.\n\n' + err.message);
    }
  });

  const last = s.lastExport ? new Date(s.lastExport).toLocaleDateString('nb-NO') : 'aldri';
  const changed = s.lastChangeAt && s.lastChangeAt > (s.lastExport || 0);

  mount(root,
    pageHeader('Innstillinger'),

    h('section', { class: 'card' },
      h('h2', {}, 'Sikkerhetskopi'),
      h('p', {}, `Sist eksportert: ${last}.`, changed ? ' Det er gjort endringer siden.' : ''),
      h('p', { class: 'muted small' }, 'Alt lagres bare på denne telefonen. Kopien er en ZIP-fil med alle data og bildene som vanlige bildefiler. Lagre den der den også finnes utenfor telefonen, f.eks. i iCloud Drive eller Google Disk.'),
      h('div', { class: 'row' },
        h('button', { class: 'primary', onclick: async () => { status.textContent = 'Lager kopi …'; try { const r = await exportBackup({ includePdfs: pdfBox.checked }); status.textContent = `Kopi laget (${r.photos} bilder${r.pdfs ? `, ${r.pdfs} PDF-er` : ''}).`; render(root); } catch (e) { status.textContent = 'Kunne ikke lage kopi: ' + e.message; } } }, 'Eksporter sikkerhetskopi'),
        h('button', { onclick: () => fileIn.click() }, 'Gjenopprett sikkerhetskopi …')),
      atts.length ? h('label', { class: 'check-field' }, pdfBox, h('span', {}, `Ta med mønster-PDF-ene (${mb(pdfBytes)})`)) : null,
      atts.length ? h('p', { class: 'muted small' }, 'PDF-ene kan alltid legges ved igjen fra originalfilene, så de er ikke med som standard. Bilder og dagbok er alltid med.') : null,
      h('p', { class: 'muted small' }, 'Gjenoppretting erstatter alt i appen med innholdet i kopien. Du får se hva kopien inneholder, og kan lagre en kopi av det som er her nå, før noe endres. Nye oppskrifter fra fil legges til under Oppskrifter → «+ Ny».'),
      status, fileIn),

    h('section', { class: 'card' },
      h('h2', {}, 'Perlerør'),
      h('label', {}, h('span', {}, 'Et fullt rør rommer ca. (gram)'), cap),
      h('p', { class: 'muted small' }, 'Valgfritt. Vei et fullt rør med 2 mm perler (trekk fra vekten av et tomt rør). Da kan appen anslå hvor mye som er igjen ut fra «Full / Halv / Lite», uten at du må veie hvert rør.'),
      h('details', { class: 'grid-settings' },
        h('summary', {}, 'Rutenettets størrelse'),
        h('p', { class: 'muted small' }, 'Tilpass til arbeidsstasjonen. Radene har bokstaver (A, B …), kolonnene tall.'),
        h('div', { class: 'row' }, h('label', {}, h('span', {}, 'Rader'), rows), h('label', {}, h('span', {}, 'Kolonner'), cols))),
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
      h('h2', {}, 'Utseende'),
      h('label', {}, h('span', {}, 'Tekststørrelse i oppskrifter og arbeidsmodus'),
        h('select', { onchange: async (e) => applyLook(await saveSettings({ textSize: e.target.value })) },
          Object.entries(TEXT_SIZES).map(([k, l]) => h('option', { value: k, selected: k === s.textSize }, l)))),
      h('label', { class: 'check-field' },
        h('input', { type: 'checkbox', checked: s.seasonal, onchange: async (e) => applyLook(await saveSettings({ seasonal: e.target.checked })) }),
        h('span', {}, 'Årstidspreg (en liten tegning og litt endret farge gjennom året)'))),

    h('section', { class: 'card' },
      h('h2', {}, 'Om appen'),
      h('p', { class: 'muted small' },
        'Appen fungerer uten nett og har ingen konto. ',
        persisted === true ? 'Lagringen er merket som varig.'
          : persisted === false ? 'Lagringen er ikke merket som varig – bruk appen fra hjemskjermen og ta sikkerhetskopi jevnlig.' : '',
        est?.usage ? ` Bruker ca. ${mb(est.usage)}${pdfBytes ? ` (PDF-er ${mb(pdfBytes)})` : ''}.` : ''),
      h('button', { onclick: async () => { try { await downloadAppCopy(); } catch (e) { alert(e.message); } } }, 'Last ned en kopi av appen')),
  );
}
