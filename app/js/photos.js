// Photos are Blobs in their own store; records only hold photo ids.
import { h } from './ui.js';
import { db, uid } from './db.js';

/** Save a Blob, return its id. */
export async function savePhoto(blob, id = `ph-${uid()}`) {
  await db.put('photos', { id, blob, createdAt: Date.now() });
  return id;
}

export async function deletePhotos(ids = []) {
  for (const id of ids) { invalidate(id); await db.del('photos', id); }
}

/**
 * A photo change that is saved together with the record pointing to it:
 *   const ch = photoChange(blob, [oldId]);   // blob prepared (downscaled) beforehand
 *   await db.put('journal', { ...e, photoIds: [ch.id] }, ch);
 * The new photo, the record and the removal of the old photo are one transaction:
 * if anything fails, the old photo and the old record are still there.
 */
export function photoChange(blob, remove = []) {
  const id = blob ? `ph-${uid()}` : null;
  const gone = remove.filter(Boolean);
  return {
    id, with: ['photos'],
    also: (st) => {
      if (blob) st.photos.put({ id, blob, createdAt: Date.now() });
      for (const r of gone) st.photos.delete(r);
      gone.forEach(invalidate);
    },
  };
}

// Object URLs for photos on screen. Bounded: the oldest are let go when the list grows,
// unless an image on the page still shows them.
const urls = new Map();
const MAX_URLS = 120;
export async function photoURL(id) {
  if (!id) return null;
  if (urls.has(id)) { const u = urls.get(id); urls.delete(id); urls.set(id, u); return u; } // most recent last
  const rec = await db.get('photos', id);
  if (!rec?.blob) return null;
  const u = URL.createObjectURL(rec.blob);
  urls.set(id, u);
  if (urls.size > MAX_URLS) {
    for (const [k, v] of urls) {
      if (urls.size <= MAX_URLS) break;
      if (document.querySelector(`img[src="${CSS.escape(v)}"]`)) continue;
      URL.revokeObjectURL(v); urls.delete(k);
    }
  }
  return u;
}
function invalidate(id) {
  const u = urls.get(id);
  if (u) { URL.revokeObjectURL(u); urls.delete(id); }
}

// Load images only when they come near the screen, so long lists stay light.
const io = 'IntersectionObserver' in window
  ? new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { io.unobserve(e.target); load(e.target); }
    }, { rootMargin: '600px 0px' })
  : null;
async function load(img) {
  const u = await photoURL(img.dataset.photo);
  if (u) img.src = u;
}

/** <img> that fills itself from the photo store when visible. */
export function photoImg(id, attrs = {}) {
  const img = h('img', { alt: '', ...attrs, 'data-photo': id });
  if (io) io.observe(img); else load(img);
  return img;
}
