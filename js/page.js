// the few things on the page that aren't the world
(() => {
  const $ = id => document.getElementById(id);
  const make = (tag, props) => Object.assign(document.createElement(tag), props);

  // the platforms' buttons
  for (const { name, href } of PLATFORMS) {
    const a = make('a', { href, title: name, target: '_blank', rel: 'noopener', innerHTML: coin(name) });
    a.setAttribute('aria-label', name);
    a.dataset.name = name;
    $('links').append(a);
  }

  // the way on from the name
  $('onward').addEventListener('click', () => $('spotify').scrollIntoView({ behavior: 'smooth' }));

  // everything in the world again as plain controls, for keyboards and screen
  // readers (they come into view when tabbed to)
  const button = (textContent, onclick) => make('button', { type: 'button', textContent, onclick });
  SONGS.forEach((s, i) => $(`list-${s.on}`).append(
    button(s.title, () => i === Player.current ? Player.toggle() : Player.load(i)), ' '));
  PHOTOS.forEach(p => $('list-photos').append(
    make('a', { href: p.href, textContent: p.title, target: '_blank', rel: 'noopener' }), ' '));
  VIDEOS.forEach((v, i) => $('list-videos').append(button(v.title, () => watch(i)), ' '));

  // videos open up close, over the water
  const theatre = $('theatre'), screen = theatre.firstElementChild;
  function watch(i) {
    Player.pause();
    screen.replaceChildren(make('iframe', {
      src: `https://www.youtube.com/embed/${VIDEOS[i].id}?autoplay=1&rel=0&playsinline=1`,
      title: VIDEOS[i].title,
      allow: 'autoplay; fullscreen; encrypted-media; picture-in-picture',
    }));
    theatre.showModal();
  }
  theatre.addEventListener('click', () => theatre.close());
  theatre.addEventListener('close', () => screen.replaceChildren());
  addEventListener('watch', e => watch(e.detail));

  // have the player warm before anyone reaches a song, but not before they move
  for (const type of ['scroll', 'pointerdown', 'keydown']) addEventListener(type, Player.wake, { once: true, passive: true });

  // if the world couldn't be built (no webgl, an old browser, a blocked
  // library), show the same things as an ordinary page
  addEventListener('load', () => { if (!window.World) document.documentElement.classList.add('flat'); });
})();
