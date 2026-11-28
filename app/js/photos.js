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

const urls = new Map();
export async function photoURL(id) {
  if (!id) return null;
  if (urls.has(id)) return urls.get(id);
  const rec = await db.get('photos', id);
  if (!rec?.blob) return null;
  const u = URL.createObjectURL(rec.blob);
  urls.set(id, u);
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
