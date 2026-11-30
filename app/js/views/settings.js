import { h, mount, pageHeader, chooseDialog, toast, alertDialog, confirmDialog, errText } from '../ui.js';
import { getSettings, saveSettings, applyLook, TEXT_SIZES } from '../store.js';
import { db } from '../db.js';
import { mb } from '../attachments.js';
import { exportBackup, readImportFile, downloadAppCopy, markBackupSaved } from '../backup.js';
import { TUBE_GRAMS } from '../model.js';

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(n) ? Math.round(n) : lo));

/** Recipe file: say what will be added, ask before writing. Resolves true to go ahead. */
export async function confirmBundle(plan) {
  const s = plan.summary;
  const lines = [
    s.added.length ? `Nye: ${s.added.join(', ')}` : null,
    s.updated.length ? `Blir oppdaterte: ${s.updated.join(', ')}` : null,
    s.unchanged ? `${s.unchanged} er uendra` : null,
    s.skipped.length ? `Blir hoppa over (du har endra dei, eller id-en er i bruk): ${s.skipped.join(', ')}` : null,
  ].filter(Boolean);
  if (!s.added.length && !s.updated.length) { await alertDialog(`«${s.name}»: ingenting nytt å legge til.\n\n${lines.join('\n')}`); return false; }
  return confirmDialog(`Legge til frå «${s.name}»?\n\n${lines.join('\n')}\n\nDine notat, prosjekt og alt anna blir verande.`, { ok: 'Legg til' });
}

/**
 * The browser can't know whether the file was saved, so ask. Only a yes quiets the reminder.
 * Resolves true when she says it is saved.
 */
export async function askSaved() {
  const ok = await confirmDialog('Kopien er laga. Fekk du lagra fila – til dømes i Filer, iCloud Drive eller Google Disk?', { title: 'Lagra?', ok: 'Ja, han er lagra', cancel: 'Nei, ikkje enno' });
  if (ok) await markBackupSaved();
  return ok;
}

const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;

/** Show what a file contains and ask before writing anything. */
async function confirmImport(plan) {
  const s = plan.summary;
  if (plan.kind === 'bundle') return confirmBundle(plan);
  if (s.empty && !(await confirmDialog('Kopien er tom: han inneheld ingen oppskrifter, prosjekt, perler, garn eller dagbokinnlegg.\n\nVil du verkeleg erstatte alt i appen med ein tom kopi?', { title: 'Tom kopi', ok: 'Ja, erstatt med tom kopi', cancel: 'Avbryt', danger: true }))) return false;
  // What is not quite whole in the file: say so before anything is replaced.
  const gaps = [
    s.photosMissing ? `${n(s.photosMissing, 'bilete', 'bilete')} manglar eller er skadd${s.photosMissing === 1 ? '' : 'e'} i kopien.` : '',
    s.pdfsDamaged ? `${n(s.pdfsDamaged, 'PDF', 'PDF-ar')} i kopien er skadd${s.pdfsDamaged === 1 ? '' : 'e'}; oppskriftene ventar på at du legg ${s.pdfsDamaged === 1 ? 'han' : 'dei'} ved att.` : '',
    s.dropped ? `${n(s.dropped, 'oppføring', 'oppføringar')} kunne ikkje lesast og blir hoppa over.` : '',
    s.cut ? `${n(s.cut, 'tekst', 'tekstar')} er lengre enn appen tek imot og blir korta.` : '',
  ].filter(Boolean);
  if (gaps.length && !(await confirmDialog(`Kopien er ikkje heilt fullstendig:\n\n${gaps.join('\n')}\n\nResten kan hentast fram som vanleg.`, { title: 'Hente fram likevel?', ok: 'Hent fram likevel', cancel: 'Avbryt' }))) return false;
  const ONE = { oppskrifter: 'oppskrift', perler: 'perle', inspirasjonar: 'inspirasjon', pinnar: 'pinne', 'PDF-ar': 'PDF' };
  const counts = Object.entries(s.counts).map(([k, v]) => `${v} ${v === 1 ? ONE[k] || k : k}`).join(', ');
  const choice = await chooseDialog({
    title: 'Hente fram tryggleikskopi?',
    options: [
      { value: 'copy', label: 'Lagre ein kopi først', hint: 'Tilrådd: tek vare på alt som ligg i appen no (òg PDF-ane), og hentar fram deretter' },
      { value: 'restore', label: 'Gjenopprett utan kopi', hint: `Erstattar alt med kopien${s.exportedAt ? ` frå ${new Date(s.exportedAt).toLocaleDateString(['nn-NO', 'nb-NO'])}` : ''}: ${counts}` },
    ],
  });
  if (!choice) return false;
  if (choice === 'copy') {
    // A safety copy is only worth something if it is complete and actually saved.
    await exportBackup({ includePdfs: true });
    if (!(await askSaved()) && !(await confirmDialog('Utan ein lagra kopi kan ikkje det som ligg i appen no, hentast fram att.', { title: 'Halde fram?', ok: 'Hent fram likevel', cancel: 'Avbryt', danger: true }))) return false;
  }
  return true;
}

/** «Sjekk telefonen»: what the app depends on, checked on this phone, with a copyable result. */
function selfTestBlock() {
  const box = h('div', { class: 'selftest' });
  const run = async () => {
    mount(box, h('p', { class: 'muted small' }, 'Sjekkar …'));
    const { runSelfTest, selfTestText } = await import('../selftest.js');
    const rows = await runSelfTest();
    const text = selfTestText(rows);
    mount(box,
      h('ul', { class: 'selftest-list' }, rows.map((r) => h('li', { class: r.state },
        h('span', { class: 'selftest-mark', 'aria-hidden': 'true' }, r.state === 'ok' ? '✓' : r.state === 'warn' ? '!' : '✗'),
        h('span', {}, h('strong', {}, r.label), r.detail ? h('span', { class: 'small muted' }, ` – ${r.detail}`) : null)))),
      h('div', { class: 'row' },
        h('button', { class: 'link', onclick: async () => {
          try { if (navigator.share) await navigator.share({ title: 'Sjekk av appen', text }); else { await navigator.clipboard.writeText(text); toast('Kopiert.'); } } catch { /* cancelled */ }
        } }, navigator.share ? 'Del resultatet' : 'Kopier resultatet'),
        h('button', { class: 'link', onclick: run }, 'Sjekk på nytt')));
  };
  return h('div', {}, h('button', { onclick: run }, 'Sjekk telefonen'), box);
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
      const res = await plan.apply();
      const waiting = res?.pdfsWaiting ? `\n\n${res.pdfsWaiting === 1 ? 'Éin PDF' : `${res.pdfsWaiting} PDF-ar`} var ikkje med i kopien. Oppskriftene hugsar kva fil dei høyrer til – legg PDF-en til att frå ein av dei, så blir alle kopla på nytt.` : '';
      await alertDialog(plan.kind === 'bundle' ? 'Oppskriftene er lagde til.' : 'Tryggleikskopien er henta fram.' + waiting);
      // A restored backup brings its own settings (room, text size …): start fresh with them.
      if (plan.kind !== 'bundle') { location.hash = '#/'; location.reload(); return; }
      render(root);
    } catch (err) {
      status.textContent = '';
      await alertDialog('Importen vart ikkje gjennomført, og ingenting er endra.\n\n' + errText(err));
    }
  });

  const last = s.lastExport ? new Date(s.lastExport).toLocaleDateString(['nn-NO', 'nb-NO']) : 'aldri';
  const changed = s.lastChangeAt && s.lastChangeAt > (s.lastExport || 0);

  mount(root,
    pageHeader('Innstillingar'),

    h('section', { class: 'card' },
      h('h2', {}, 'Tryggleikskopi'),
      h('p', {}, `Sist eksportert: ${last}.`, changed ? ' Det er gjort endringar sidan.' : ''),
      h('p', { class: 'muted small' }, 'Alt blir lagra berre på denne telefonen. Kopien er ei ZIP-fil med alle data og bileta som vanlege biletfiler. Lagre den der den òg finst utanfor telefonen, t.d. i iCloud Drive eller Google Disk.'),
      h('div', { class: 'row' },
        h('button', { class: 'primary', onclick: async () => {
          status.textContent = 'Lagar kopi …';
          try {
            const r = await exportBackup({ includePdfs: pdfBox.checked });
            status.textContent = `Kopi laga: ${r.photos} bilete${r.pdfs ? `, ${r.pdfs} PDF-ar` : ''}, ${mb(r.bytes)}.`;
            await askSaved();
            render(root);
          } catch (e) { status.textContent = ''; await alertDialog('Kopien vart ikkje laga.\n\n' + (e?.message || e) + (/quota|memory|minne/i.test(String(e?.message)) ? '\n\nPrøv utan PDF-ane.' : '')); }
        } }, 'Eksporter tryggleikskopi'),
        h('button', { onclick: () => fileIn.click() }, 'Hent fram tryggleikskopi …')),
      atts.length ? h('label', { class: 'check-field' }, pdfBox, h('span', {}, `Ta med mønster-PDF-ane (${mb(pdfBytes)})`)) : null,
      atts.length ? h('p', { class: 'muted small' }, 'PDF-ane kan alltid leggjast ved att frå originalfilene, så dei er ikkje med som standard. Bilete og dagbok er alltid med.') : null,
      h('p', { class: 'muted small' }, 'Å hente fram ein kopi erstattar alt i appen med innhaldet i kopien. Du får sjå kva kopien inneheld, og kan lagre ein kopi av det som er her no, før noko blir endra. Nye oppskrifter frå fil blir lagde til under Oppskrifter → «+ Ny».'),
      status, fileIn),

    h('section', { class: 'card' },
      h('h2', {}, 'Perlerør'),
      h('p', { class: 'muted small' }, `Eit fullt rør rommar ${TUBE_GRAMS} g 11/0-perler. Appen reknar ut kor mykje som er att ut frå «Full / Halv / Lite».`),
      h('details', { class: 'grid-settings' },
        h('summary', {}, 'Storleiken på rutenettet'),
        h('p', { class: 'muted small' }, 'Tilpass til arbeidsstasjonen. Radene har bokstavar (A, B …), kolonnane tal.'),
        h('div', { class: 'row' }, h('label', {}, h('span', {}, 'Rader'), rows), h('label', {}, h('span', {}, 'Kolonnar'), cols))),
      h('button', {
        class: 'primary',
        onclick: async () => {
          await saveSettings({ rows: clamp(+rows.value, 1, 26), cols: clamp(+cols.value, 1, 30) });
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
        persisted === true ? 'Telefonen har lova å ikkje rydde bort dataa til appen. Tryggleikskopien er likevel den einaste vegen tilbake om telefonen blir borte.'
          : persisted === false ? 'Telefonen har ikkje lova å halde på dataa til appen. Bruk appen frå heimeskjermen og ta tryggleikskopi jamleg.' : '',
        est?.usage ? ` Brukar ca. ${mb(est.usage)}${pdfBytes ? ` (PDF-ar ${mb(pdfBytes)})` : ''}${est.quota ? ` av om lag ${mb(est.quota)} ledig for appen` : ''}.` : ''),
      persisted === false && navigator.storage?.persist ? h('button', { class: 'link', onclick: async () => { const ok = await navigator.storage.persist(); toast(ok ? 'Telefonen held no på dataa.' : 'Telefonen sa nei. Ta tryggleikskopi jamleg.'); render(root); } }, 'Be telefonen halde på dataa') : null,
      h('button', { onclick: async () => { try { await downloadAppCopy(); } catch (e) { await alertDialog(errText(e)); } } }, 'Last ned ein kopi av appen'),
      selfTestBlock()),
  );
}
