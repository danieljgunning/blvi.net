// the few things on the page that aren't the world
(() => {
  // no 3d here: show everything as an ordinary page instead
  const flat = !document.createElement('canvas').getContext('webgl2');
  document.documentElement.classList.toggle('flat', flat);

  const $ = id => document.getElementById(id);
  PLATFORMS.forEach(p => {
    const a = Object.assign(document.createElement('a'), { href: p.href, target: '_blank', rel: 'noopener', title: p.name, innerHTML: coin(p.name) });
    a.setAttribute('aria-label', p.name); a.dataset.name = p.name;
    $('links').append(a);
  });

  // the same things as plain controls, for keyboards and screen readers (and
  // they come into view when tabbed to)
  const list = (id, items, kind, run) => items.forEach((s, n) => {
    const i = kind === 'song' ? SONGS.indexOf(s) : n;
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: s.title });
    b.addEventListener('click', () => window.World ? World.act(kind, i) : run(i));
    $(id).append(b, ' ');
  });
  list('list-spotify', SONGS.filter(s => s.sp), 'song', i => Player.load(i));
  list('list-soundcloud', SONGS.filter(s => !s.sp), 'song', i => Player.load(i));
  list('list-photos', PHOTOS, 'photo', i => open(`https://www.instagram.com/${PHOTOS[i].kind}/${PHOTOS[i].code}/`, '_blank', 'noopener'));
  list('list-videos', VIDEOS, 'video', i => theatre(i));

  // videos open up close, over the water
  const th = $('theatre'), box = th.firstElementChild; let back = null;
  function theatre(i) {
    const v = VIDEOS[i]; Player.pause(); back = document.activeElement;
    const f = document.createElement('iframe');
    Object.assign(f, { src: `https://www.youtube.com/embed/${v.id}?autoplay=1&rel=0&playsinline=1`, title: v.title, allow: 'autoplay; fullscreen; encrypted-media; picture-in-picture', allowFullscreen: true });
    box.replaceChildren(f); th.classList.add('on'); th.querySelector('button').focus();
  }
  function close() { if (!th.classList.contains('on')) return; th.classList.remove('on'); box.replaceChildren(); back?.focus?.({ preventScroll: true }); }
  addEventListener('theatre', e => theatre(e.detail));
  th.addEventListener('click', close);
  addEventListener('keydown', e => { if (e.key === 'Escape') close(); });

  // have the player warm before anyone reaches a song
  addEventListener('load', () => setTimeout(Player.wake, 600));
})();
