// Original pattern PDFs, stored as Blobs on the phone only. One record per file
// (identified by its SHA-256 hash, so the same PDF is never stored twice); the
// record lists which recipes use it. Recipe bundles never touch these links.
import { db } from './db.js';
import { download } from './ui.js';

async function sha256(blob) {
  const buf = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const isPdf = async (file) => {
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  return String.fromCharCode(...head) === '%PDF-';
};

/** The attachment for a recipe (with or without the PDF present), or null. */
export async function attachmentFor(recipeId) {
  return (await db.all('attachments')).find((a) => a.recipeIds?.includes(recipeId)) || null;
}

/**
 * Store a PDF and link it to the given recipes. If the same file is already
 * stored (or waiting after a restore without PDFs), its links are kept and extended.
 */
export async function attachPdf(file, recipeIds) {
  if (!(await isPdf(file))) throw new Error('Fila er ikkje ein PDF.');
  const id = `pdf-${(await sha256(file)).slice(0, 24)}`;
  const all = await db.all('attachments');
  const cur = all.find((a) => a.id === id);
  await db.tx(['attachments'], (st) => {
    // A recipe has at most one attachment: move it from any other file.
    for (const a of all) {
      if (a.id === id) continue;
      const left = (a.recipeIds || []).filter((r) => !recipeIds.includes(r));
      if (left.length !== (a.recipeIds || []).length) st.attachments.put({ ...a, recipeIds: left });
    }
    st.attachments.put({
      id, name: file.name || cur?.name || 'mønster.pdf', size: file.size, type: 'application/pdf',
      blob: file, recipeIds: [...new Set([...(cur?.recipeIds || []), ...recipeIds])], createdAt: cur?.createdAt || Date.now(),
    });
  });
  return id;
}

/** Unlink a recipe; the PDF itself is deleted when no recipe uses it any more. */
export async function detach(recipeId) {
  for (const a of await db.all('attachments')) {
    if (!a.recipeIds?.includes(recipeId)) continue;
    const left = a.recipeIds.filter((r) => r !== recipeId);
    if (left.length) await db.put('attachments', { ...a, recipeIds: left });
    else await db.del('attachments', a.id);
  }
}

export const mb = (bytes) => `${(bytes / 1048576).toFixed(1).replace('.', ',')} MB`;

/**
 * Open the PDF in the browser's own viewer (a new tab; «#page=» is honoured by
 * most desktop viewers and ignored elsewhere). If the browser blocks the new
 * window, the file is downloaded instead.
 */
export function openPdf(a, page) {
  const url = URL.createObjectURL(a.blob);
  const w = window.open(page ? `${url}#page=${page}` : url, '_blank');
  if (!w) download(a.blob, a.name);
  setTimeout(() => URL.revokeObjectURL(url), 5 * 60000);
}

/** Hand the PDF to another app (Bøker, Filer, Acrobat …) through the share sheet. */
export async function sharePdf(a) {
  const file = new File([a.blob], a.name, { type: 'application/pdf' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: a.name }); return true; } catch (e) { if (e?.name === 'AbortError') return false; }
  }
  download(a.blob, a.name);
  return true;
}
export const canSharePdf = () => !!navigator.canShare?.({ files: [new File(['%PDF-'], 'x.pdf', { type: 'application/pdf' })] });

/** First page number in a pages text like "12–15" or "s. 4". */
export const firstPage = (pages = '') => (/(\d+)/.exec(pages) || [])[1] || null;
