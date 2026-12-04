// «Sjekk telefonen»: a quick check of what the app depends on, on the phone it runs on.
// Leaves nothing behind (the test photo is written and deleted in untracked transactions).
import { db, blobsStoredAsBlobs } from './db.js';
import { getSettings } from './store.js';
import { downscale } from './ui.js';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR42mP4z8AARIQBQ0IAABkqAvnU8mK9AAAAAElFTkSuQmCC';

const ok = (label, detail = '') => ({ state: 'ok', label, detail });
const warn = (label, detail) => ({ state: 'warn', label, detail });
const bad = (label, detail) => ({ state: 'bad', label, detail });

async function step(label, fn) {
  try { return await fn(); } catch (err) { return bad(label, String(err?.message || err)); }
}

export async function runSelfTest() {
  const out = [];
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  out.push(await step('Versjon', async () => {
    const keys = (await caches.keys()).filter((k) => k.startsWith('atelier-'));
    return ok('Versjon', keys.join(', ') || 'ikkje lagra for fråkopla bruk enno');
  }));
  out.push(standalone ? ok('Opna frå heimeskjermen')
    : ios ? bad('Opna i Safari, ikkje frå heimeskjermen', 'Data i Safari og i appen på heimeskjermen er skilde. Bruk appen frå heimeskjermen.')
      : warn('Opna i nettlesaren', 'Installer appen frå menyen for å få han som eigen app.'));
  out.push(await step('Fråkopla bruk', async () => {
    if (!('serviceWorker' in navigator)) return bad('Fråkopla bruk', 'Nettlesaren støttar det ikkje.');
    if (!navigator.serviceWorker.controller) return warn('Fråkopla bruk', 'Ikkje klar enno. Lukk appen heilt, opne han att og sjekk på nytt.');
    const key = (await caches.keys()).find((k) => k.startsWith('atelier-'));
    const cache = key && await caches.open(key);
    const missing = [];
    for (const a of self.APP_ASSETS || []) if (!(await cache.match(a, { ignoreSearch: true }))) missing.push(a);
    return missing.length ? bad('Fråkopla bruk', `${missing.length} filer manglar: ${missing.slice(0, 3).join(', ')}`) : ok('Fråkopla bruk', `${(self.APP_ASSETS || []).length} filer lagra`);
  }));
  out.push(await step('Lagring av bilete', async () => {
    const blob = new Blob([Uint8Array.from(atob(PNG), (c) => c.charCodeAt(0))], { type: 'image/png' });
    const id = '__selftest';
    await db.tx(['photos'], (st) => st.photos.put({ id, blob, createdAt: Date.now() }), { track: false });
    const back = await db.getRaw('photos', id);
    const same = back?.blob instanceof Blob && back.blob.size === blob.size;
    await db.tx(['photos'], (st) => st.photos.delete(id), { track: false });
    if (!same) return bad('Lagring av bilete', 'Biletet kom ikkje att likt.');
    return blobsStoredAsBlobs() ? ok('Lagring av bilete')
      : warn('Lagring av bilete', 'Nettlesaren tek ikkje imot bilete som filer (privat nettlesing?). Dei blir lagra som rådata i staden, som brukar meir minne.');
  }));
  out.push(await step('Bilete blir gjort mindre', async () => {
    const c = document.createElement('canvas'); c.width = 3000; c.height = 2000;
    c.getContext('2d').fillRect(0, 0, 10, 10);
    const big = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.8));
    const small = await downscale(new File([big], 'test.jpg', { type: 'image/jpeg' }));
    const bmp = await createImageBitmap(small);
    const w = bmp.width; bmp.close?.();
    return w === 1280 ? ok('Bilete blir gjort mindre', `${(big.size / 1024).toFixed(0)} kB → ${(small.size / 1024).toFixed(0)} kB`) : warn('Bilete blir gjort mindre', `breidd ${w}`);
  }));
  out.push(await step('Varig lagring', async () => {
    const p = await navigator.storage?.persisted?.();
    return p ? ok('Varig lagring', 'Telefonen har lova å halde på dataa.')
      : warn('Varig lagring', standalone ? 'Ikkje lova. Ta tryggleikskopi jamleg.' : 'Ikkje lova – opne appen frå heimeskjermen.');
  }));
  out.push(await step('Plass', async () => {
    const e = await navigator.storage?.estimate?.();
    if (!e?.quota) return warn('Plass', 'Telefonen oppgir ikkje plass.');
    const mb = (n) => `${(n / 1048576).toLocaleString(['nn-NO', 'nb-NO'], { maximumFractionDigits: n > 1e8 ? 0 : 1 })} MB`;
    return e.quota - e.usage < 200 * 1048576 ? warn('Plass', `Brukar ${mb(e.usage)}, berre ${mb(e.quota - e.usage)} ledig`) : ok('Plass', `Brukar ${mb(e.usage)} av ${mb(e.quota)}`);
  }));
  out.push(await step('Tryggleikskopi', async () => {
    const s = await getSettings();
    if (!s.lastExport) return warn('Tryggleikskopi', 'Ingen kopi er lagra enno.');
    const days = Math.floor((Date.now() - s.lastExport) / 86400000);
    return days > 30 ? warn('Tryggleikskopi', `Siste for ${days} dagar sidan.`) : ok('Tryggleikskopi', days ? `for ${days} dagar sidan` : 'i dag');
  }));
  out.push('wakeLock' in navigator ? ok('Hald skjermen på') : warn('Hald skjermen på', 'Ikkje støtta her (krev iOS 18.4 eller nyare frå heimeskjermen).'));
  out.push(navigator.canShare?.({ files: [new File(['x'], 'x.zip', { type: 'application/zip' })] }) ? ok('Dele filer (synk-fila)') : warn('Dele filer (synk-fila)', 'Synk-fila blir lasta ned i staden for delt. (Tryggleikskopien blir alltid lasta ned.)'));
  return out;
}

/** Plain text of the result, for sending to whoever helps. */
export const selfTestText = (rows) => rows.map((r) => `${r.state === 'ok' ? '✓' : r.state === 'warn' ? '!' : '✗'} ${r.label}${r.detail ? ` – ${r.detail}` : ''}`).join('\n')
  + `\n\n${navigator.userAgent}`;
