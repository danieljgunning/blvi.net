// the few things on the page that aren't the world
(() => {
  // no 3d here: show everything as an ordinary page instead
  const flat = !document.createElement('canvas').getContext('webgl2');
  document.documentElement.classList.toggle('flat', flat);

  const $ = id => document.getElementById(id);
  const LINKS = [
    ['spotify', 'https://open.spotify.com/artist/7HwF11ILY35YWfO8FTiOQg?si=qTFH5IwkQ3K8F3eNPmn7dA'],
    ['soundcloud', 'https://soundcloud.com/blvi'],
    ['instagram', 'https://instagram.com/danieljgunning'],
    ['youtube', 'https://youtube.com/@danieljgunning'],
    ['twitch', 'https://twitch.tv/blvi1'],
    ['shop', 'https://shop.blvi.net', 'shopify'],
  ];
  document.querySelectorAll('[data-icons]').forEach(box => LINKS.forEach(([name, href, icon]) => {
    const a = Object.assign(document.createElement('a'), { href, target: '_blank', rel: 'noopener', title: name });
    a.setAttribute('aria-label', name);
    a.style.setProperty('--i', `url("../Icons/mono/${icon || name}.png")`); a.append(document.createElement('i'));
    box.append(a);
  }));

  // the same things as plain controls, for keyboards and screen readers (and
  // they come into view when tabbed to)
  const list = (id, items, kind, run) => items.forEach((s, i) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: s.title });
    b.addEventListener('click', () => window.World ? World.act(kind, i) : run(i));
    $(id).append(b, ' ');
  });
  list('list-songs', SONGS, 'song', i => Player.load(i));
  list('list-photos', PHOTOS, 'photo', i => open(`https://www.instagram.com/${PHOTOS[i].kind}/${PHOTOS[i].code}/`, '_blank', 'noopener'));
  list('list-videos', VIDEOS, 'video', i => theatre(i));

  const nav = [...document.querySelectorAll('nav a')];
  nav.forEach(a => a.addEventListener('click', e => { if (window.World) { e.preventDefault(); World.goto(a.hash.slice(1)); } }));
  const here = () => {
    const y = scrollY + innerHeight * 0.5; let id = 'top';
    document.querySelectorAll('#page > section').forEach(s => { if (s.offsetTop <= y) id = s.id; });
    nav.forEach(a => a.classList.toggle('here', a.hash === '#' + id));
  };
  addEventListener('scroll', here, { passive: true });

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
