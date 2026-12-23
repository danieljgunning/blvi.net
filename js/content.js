// everything the site shows. add to these lists and the world makes room.

// the platforms, in the order their buttons appear. `color` runs bottom-left to
// top-right when there's more than one; `glyph` is drawn on a 24-unit square and
// `size` is how much of the disc it fills.
window.PLATFORMS = [
  { name: 'spotify', href: 'https://open.spotify.com/artist/7HwF11ILY35YWfO8FTiOQg?si=qTFH5IwkQ3K8F3eNPmn7dA', color: ['#1db954'], size: 0.86,
    glyph: 'M12 0m5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z' },
  { name: 'soundcloud', href: 'https://soundcloud.com/blvi', color: ['#ff5500'], size: 0.62,
    glyph: 'M23.999 14.165c-.052 1.796-1.612 3.169-3.4 3.169h-8.18a.68.68 0 0 1-.675-.683V7.862a.747.747 0 0 1 .452-.724s.75-.513 2.333-.513a5.364 5.364 0 0 1 2.763.755 5.433 5.433 0 0 1 2.57 3.54c.282-.08.574-.121.868-.12.884 0 1.73.358 2.347.992s.948 1.49.922 2.373ZM10.721 8.421c.247 2.98.427 5.697 0 8.672a.264.264 0 0 1-.53 0c-.395-2.946-.22-5.718 0-8.672a.264.264 0 0 1 .53 0ZM9.072 9.448c.285 2.659.37 4.986-.006 7.655a.277.277 0 0 1-.55 0c-.331-2.63-.256-5.02 0-7.655a.277.277 0 0 1 .556 0Zm-1.663-.257c.27 2.726.39 5.171 0 7.904a.266.266 0 0 1-.532 0c-.38-2.69-.257-5.21 0-7.904a.266.266 0 0 1 .532 0Zm-1.647.77a26.108 26.108 0 0 1-.008 7.147.272.272 0 0 1-.542 0 27.955 27.955 0 0 1 0-7.147.275.275 0 0 1 .55 0Zm-1.67 1.769c.421 1.865.228 3.5-.029 5.388a.257.257 0 0 1-.514 0c-.21-1.858-.398-3.549 0-5.389a.272.272 0 0 1 .543 0Zm-1.655-.273c.388 1.897.26 3.508-.01 5.412-.026.28-.514.283-.54 0-.244-1.878-.347-3.54-.01-5.412a.283.283 0 0 1 .56 0Zm-1.668.911c.4 1.268.257 2.292-.026 3.572a.257.257 0 0 1-.514 0c-.241-1.262-.354-2.312-.023-3.572a.283.283 0 0 1 .563 0Z' },
  { name: 'instagram', href: 'https://instagram.com/danieljgunning', color: ['#fdc468', '#f0523d', '#d02c8c', '#7a3bd0'], size: 0.54,
    glyph: 'M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077' },
  { name: 'youtube', href: 'https://youtube.com/@danieljgunning', color: ['#ff0000'], size: 0.6,
    glyph: 'M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z' },
  { name: 'twitch', href: 'https://twitch.tv/blvi1', color: ['#9146ff'], size: 0.52,
    glyph: 'M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z' },
];
// the platform's mark: white on a grey disc, with its own colour underneath
window.coin = name => {
  const p = PLATFORMS.find(p => p.name === name), id = `g-${name}`, k = p.size;
  const stops = p.color.map((c, i) => `<stop offset="${i / (p.color.length - 1 || 1)}" stop-color="${c}"/>`).join('');
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><linearGradient id="${id}" x1="0" y1="1" x2="1" y2="0">${stops}</linearGradient><circle cx="12" cy="12" r="12" fill="url(#${id})"/><circle class="grey" cx="12" cy="12" r="12"/><path fill="#fff" transform="translate(${12 - 12 * k} ${12 - 12 * k}) scale(${k})" d="${p.glyph}"/></svg>`;
};

// songs with a spotify id (`sp`) stand in the spotify section and the rest in
// soundcloud's; keep the spotify ones first. a `slug` plays the full song from
// soundcloud.com/blvi/<slug>, and only songs without one play through spotify.
// artwork and loudness for soundcloud songs come from js/waves.js; `art` here
// overrides the artwork.
window.SONGS = [
  { slug: 'oh-dear',   title: 'oh dear',   sp: '6kRVg5ABdJq0xsf4NeJs1k', art: 'Album%20Covers/ohdear.jpg' },
  { slug: 'without',   title: 'without',   sp: '0EtqGR1ldAmSQ2ggU3VAQZ', art: 'Album%20Covers/without.JPG' },
  { slug: 'worth-it',  title: 'worth it',  sp: '3jA1dfRX5lcQ22i3cM3g6c', art: 'Album%20Covers/worthit.jpg' },
  { slug: 'skin-care', title: 'skin care', sp: '6GHMWx90X0d1jZeVjFw7Gi', art: 'Album%20Covers/skincare.jpg' },
  { title: 'renshaw lane', sp: '7MR542qEmj4I85qlc19m9V', art: 'Album%20Covers/renshawlane.jpg' },
  { title: 'world eater',  sp: '3gbhm4GgJFXw5ZRQIkcSWV', art: 'Album%20Covers/worldeater.jpg' },
  { slug: 'wannabe',         title: 'wannabe c418' },
  { slug: 'profound',        title: 'a profound change of heart' },
  { slug: 'heartbeat',       title: 'heart beat' },
  { slug: 'the-fly',         title: 'the fly' },
  { slug: 'innocence-remix', title: 'innocence (remix)' },
  { slug: 'alpha',           title: 'alpha' },
  { slug: 'fuckboy-remix',   title: 'fuckboy, by brakence (remix)' },
  { slug: 'allineed',        title: 'all i need' },
  { slug: 'blvi-2020',       title: 'music' },
  { slug: 'downtown',        title: 'downtown' },
  { slug: 'water',           title: 'water (under)' },
  { slug: 'keepurheadup',    title: 'keepurheadup' },
  { slug: 'hot',             title: 'up and away' },
  { slug: 'missyou',         title: 'missyou' },
  { slug: 'repair',          title: 'repair' },
  { slug: 'be-content',      title: 'be content' },
  { slug: 'asleep',          title: 'wake me up' },
  { slug: 'innocence',       title: 'innocence' },
  { slug: 'reason',          title: 'reason' },
  { slug: 'linger',          title: 'linger' },
];

// Instagram/<code>.jpg. `kind` is the post's own url segment; `ratio` is w/h.
window.PHOTOS = [
  { code: 'DUxCkUTkrqJ', kind: 'p',    title: 'fortitude valley', ratio: 1 },
  { code: 'DWLRgQJEWu5', kind: 'reel', title: 'the gorge',        ratio: 720 / 1280 },
  { code: 'DWCtK6NElIw', kind: 'reel', title: 'wildflowers',      ratio: 640 / 1136 },
  { code: 'DZkHNMFyiUL', kind: 'reel', title: 'skin care',        ratio: 720 / 1280 },
];
for (const p of PHOTOS) p.href = `https://www.instagram.com/${p.kind}/${p.code}/`;

// `art` names the thumbnail when maxresdefault doesn't exist (youtube only
// makes one for uploads it holds at 720p or above)
window.VIDEOS = [
  { id: 'umLGH_i_fzo', title: 'april 13th, 2020' },
  { id: 'uvdAAwGi_p8', title: 'may 23rd, 2020' },
  { id: 'mpsy-Klvk9s', title: 'i miss you (2020)', art: 'maxres1' },
];
