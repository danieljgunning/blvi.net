// everything the site shows. add to these lists and the world makes room.

// songs with a `slug` play in full from soundcloud.com/blvi/<slug>. ones with
// only `sp` (a spotify track id) play spotify's preview. artwork and loudness
// for soundcloud songs come from js/waves.js; `art` here overrides the artwork.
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
  { code: 'DTrzA8IkrRO', kind: 'p',    title: 'coffs harbour',    ratio: 1 },
  { code: 'DWCtK6NElIw', kind: 'reel', title: 'wildflowers',      ratio: 640 / 1136 },
  { code: 'DZkHNMFyiUL', kind: 'reel', title: 'skin care',        ratio: 720 / 1280 },
];

// `art` names the thumbnail when maxresdefault doesn't exist (youtube only
// makes one for uploads it holds at 720p or above)
window.VIDEOS = [
  { id: 'umLGH_i_fzo', title: 'april 13th, 2020' },
  { id: 'uvdAAwGi_p8', title: 'may 23rd, 2020' },
  { id: 'mpsy-Klvk9s', title: 'i miss you (2020)', art: 'maxres1' },
];
