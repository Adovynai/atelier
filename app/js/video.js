// Video links on recipe and technique pages: YouTube and Vimeo play inside the page, but the
// player (and every request to those sites) only loads when she taps. Other links stay links.
import { h } from './ui.js';

/** "90", "1m30s", "1h2m3s" -> seconds (0 when unreadable). */
function seconds(t) {
  if (!t) return 0;
  if (/^\d+$/.test(t)) return +t;
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t);
  return m ? (+(m[1] || 0)) * 3600 + (+(m[2] || 0)) * 60 + (+(m[3] || 0)) : 0;
}

/** Player address for a YouTube or Vimeo link, or null when it can't be embedded. */
export function embedUrl(link) {
  let u;
  try { u = new URL(link); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.replace(/^(www\.|m\.|music\.)/, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.split('/')[1];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else { const m = /^\/(?:embed|shorts|live|v)\/([^/?#]+)/.exec(u.pathname); id = m?.[1]; }
  }
  if (id && /^[\w-]{6,20}$/.test(id)) {
    const start = seconds(u.searchParams.get('t') || u.searchParams.get('start'));
    return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0${start ? `&start=${start}` : ''}`;
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const m = /^\/(?:video\/)?(\d{5,12})(?:\/([0-9a-f]{6,20}))?/.exec(u.pathname);
    if (m) {
      const hash = m[2] || u.searchParams.get('h');
      return `https://player.vimeo.com/video/${m[1]}?autoplay=1${hash && /^[0-9a-f]+$/.test(hash) ? `&h=${hash}` : ''}`;
    }
  }
  return null;
}

/** A 16:9 box with a play button; the tap swaps in the player. Null when the link can't be embedded. */
export function videoPlayer(link, title = 'Video') {
  const src = embedUrl(link);
  if (!src) return null;
  const box = h('div', { class: 'video-box' });
  const note = h('p', { class: 'video-note small', hidden: true }, 'Videoen treng nett. Prøv igjen når telefonen er tilkopla.');
  const play = h('button', { type: 'button', class: 'video-play', 'aria-label': `Spel av videoen: ${title}`, onclick: () => {
    if (navigator.onLine === false) { note.hidden = false; return; }
    box.replaceChildren(h('iframe', {
      src, title,
      allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen',
      allowfullscreen: true,
      // YouTube refuses embeds that arrive without the site's origin.
      referrerpolicy: 'strict-origin-when-cross-origin',
    }));
  } }, h('span', { class: 'video-triangle', 'aria-hidden': 'true' }, '▶'), h('span', {}, 'Spel av videoen'));
  box.append(play);
  return h('div', { class: 'video-wrap' }, box, note);
}
