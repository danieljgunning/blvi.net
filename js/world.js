// the world: one long stretch of still water, from sunset through the night to
// sunrise. scrolling moves you forward over it. everything on the page stands
// somewhere along the way.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const TOUCH = matchMedia('(hover: none)').matches;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);
const rand = i => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

// ── where things stand, by distance travelled (z runs negative) ──
const GAP = 2.7;
const ONSP = SONGS.filter(s => s.sp).length;           // how many stand under spotify
// each platform's stretch opens with its mark (`gate`), then its things
const SPG = -27, SP0 = SPG - 8;
const SCG = SP0 - ONSP * GAP - 9, SC0 = SCG - 8, SONGN = SC0 - (SONGS.length - ONSP) * GAP;
const SKYZ = SONGN - 16;                               // open water, the constellation
const IGG = SKYZ - 26, PHOTO0 = IGG - 9, PHOTON = PHOTO0 - PHOTOS.length * 7.5;
const YTG = PHOTON - 7, VIDEO0 = YTG - 10, VIDEON = VIDEO0 - VIDEOS.length * 9;
const END = VIDEON - 26;                               // where you come to rest
const pathX = z => Math.sin(z * 0.045) * 1.9 * clamp(-z / 20) * clamp((z - END) / 24);

// ── the sky, hour by hour. [distance, horizon, low, middle, top, cloud light,
// cloud shade, stars, haze brightness] ──
const HOURS = [
  [0,           '#ff9a4d', '#c4523f', '#54335f', '#121738', '#ff8a52', '#33203f', 0.0],
  [-22,         '#e8744a', '#9c3f55', '#3a2a5c', '#0d1230', '#dd6455', '#241b3a', 0.15],
  [SONGN * .55, '#86456f', '#3b2f68', '#151b48', '#060822', '#6d3f78', '#121331', 0.65],
  [SONGN,       '#2c5779', '#16325c', '#091636', '#020510', '#34597f', '#091228', 1],
  [PHOTO0,      '#336880', '#183a60', '#0a1a3c', '#030816', '#406b8a', '#0b1830', 1],
  [PHOTON,      '#d4837f', '#70598f', '#27376f', '#0b1538', '#c07b92', '#29264f', 0.45],
  [VIDEON,      '#ffab82', '#c97f93', '#51659f', '#1b3069', '#ffa58c', '#574c7c', 0.05],
  [END,         '#ffd093', '#f7a184', '#7893c0', '#2a5293', '#ffd8b4', '#8f789c', 0],
].map(([z, ...c]) => ({ z, c: c.slice(0, 6).map(h => new THREE.Color(h)), stars: c[6] }));

const NOISE = /* glsl */`
  float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.);
    return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * noise(p); p = mat2(1.6,1.2,-1.2,1.6) * p + 3.1; a *= .5; } return s; }`;
// the sky is painted once into a wide, soft strip (more rows near the horizon)
// and everything that needs sky reads it from there
const SKYREAD = /* glsl */`
  uniform sampler2D tSky;
  vec4 skyAt(vec3 d){ float el = asin(clamp(d.y, 0., 1.)); return texture2D(tSky, vec2(atan(d.x, -d.z) / 6.2831853 + .5, sqrt(el / 1.5707963))); }`;

const canvas = document.getElementById('world');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.NoToneMapping;
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x000000, 0.021);
const cam = new THREE.PerspectiveCamera(42, 1, 0.1, 900);
cam.layers.enable(1);                                  // things the water doesn't mirror

// ── sky strip ──
const U = {                                            // shared by every shader
  uTime: { value: 0 }, uLevel: { value: 0 }, uTint: { value: new THREE.Color('#ffd18c') }, uStars: { value: 0 },
  uH: { value: new THREE.Color() }, uL: { value: new THREE.Color() }, uM: { value: new THREE.Color() },
  uZ: { value: new THREE.Color() }, uCL: { value: new THREE.Color() }, uCS: { value: new THREE.Color() },
  uSun: { value: new THREE.Vector3(0, 0, -1) }, uSunAmt: { value: 1 },
  uMoon: { value: new THREE.Vector3(0.3, 0.42, -1).normalize() }, uMoonAmt: { value: 0 },
};
const skyRT = new THREE.WebGLRenderTarget(TOUCH ? 1024 : 2048, TOUCH ? 320 : 560, {
  type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping,
});
U.tSky = { value: skyRT.texture };
const skyPaint = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  uniforms: U, depthTest: false, depthWrite: false,
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
  fragmentShader: /* glsl */`
    varying vec2 vUv; ${NOISE}
    uniform float uTime, uLevel, uSunAmt, uMoonAmt; uniform vec3 uH, uL, uM, uZ, uCL, uCS, uSun, uMoon;
    void main(){
      float az = (vUv.x - .5) * 6.2831853, el = vUv.y * vUv.y * 1.5707963;
      vec3 d = vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el));
      vec3 c = mix(uH, uL, smoothstep(0., .13, d.y));
      c = mix(c, uM, smoothstep(.07, .4, d.y));
      c = mix(c, uZ, smoothstep(.3, .95, d.y));
      float s = max(dot(d, uSun), 0.), m = max(dot(d, uMoon), 0.);
      float facing = dot(normalize(d.xz + 1e-4), normalize(uSun.xz));
      c *= mix(.55, 1., smoothstep(-.7, .75, facing));
      vec3 glow = mix(uH, vec3(1., .86, .66), .35);
      c += glow * (pow(s, 120.) * .5 + pow(s, 18.) * .24) * uSunAmt;
      c += vec3(.55, .7, 1.) * (pow(m, 220.) * .22 + pow(m, 22.) * .075) * uMoonAmt;
      // clouds on a flat ceiling, so they bank up toward the horizon
      vec2 q = d.xz / (d.y + .1) * .62 + vec2(uTime * .006, uTime * .004);
      vec2 w = vec2(fbm(q * .9 + 4.), fbm(q * .9 + 9.));
      vec2 k = q * vec2(.95, 1.5) + w * 1.35;
      float fine = fbm(k * 4.3 + w * 2.) - .5;
      float n = fbm(k) + fine * .46 * smoothstep(.03, .2, d.y);
      float toward = fbm(k + uSun.xz * vec2(.16, .22)) + fine * .12;
      float cover = smoothstep(.43, .72, n) * smoothstep(.0, .07, d.y);
      // thin and bright at the edges, heavy and dark in the middle
      float lit = clamp((n - toward) * 4. + .55 - smoothstep(.5, .82, n) * .5 + .3 * smoothstep(.3, 0., d.y), 0., 1.);
      vec3 cloud = mix(uCS, uCL, lit * mix(.45, 1., smoothstep(-.4, .8, facing)));
      cloud += glow * pow(s, 10.) * .35 * uSunAmt + vec3(.5, .66, 1.) * pow(m, 26.) * .3 * uMoonAmt;
      cloud *= 1. + uLevel * .22;
      c = mix(c, cloud, cover * .92);
      // ease bright glows into white instead of letting them clip to an edge
      float hi = max(c.r, max(c.g, c.b)); if (hi > .72) c *= (.72 + .3 * (1. - exp((.72 - hi) / .3))) / hi;
      gl_FragColor = vec4(c, cover);
    }`,
}));
const skyScene = new THREE.Scene(); skyScene.add(skyPaint);
const skyCam = new THREE.Camera();
skyPaint.frustumCulled = false;

// ── the dome: that strip, plus everything that has to stay sharp ──
const dome = new THREE.Mesh(new THREE.SphereGeometry(700, 48, 32), new THREE.ShaderMaterial({
  uniforms: U, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
  vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: /* glsl */`
    varying vec3 vW; ${NOISE} ${SKYREAD}
    uniform float uTime, uStars, uSunAmt, uMoonAmt; uniform vec3 uH, uM, uCS, uSun, uMoon;
    float h3(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
    float stars(vec3 d, float n, float keep){
      vec3 q = d * n, i = floor(q), f = fract(q) - .5; float r = h3(i);
      if (r < keep) return 0.;
      vec3 o = (vec3(h3(i + 7.), h3(i + 13.), h3(i + 29.)) - .5) * .5;
      float tw = .65 + .35 * sin(uTime * (1. + r * 3.) + r * 900.);
      return smoothstep(.2, .02, length(f - o)) * tw * (.35 + .65 * h3(i + 41.));
    }
    void main(){
      vec3 d = normalize(vW - cameraPosition);
      vec4 sky = skyAt(d); vec3 c = sky.rgb;
      float clear = 1. - sky.a * .9;
      // stars, thicker along a band
      float band = exp(-pow(dot(d, normalize(vec3(.62, .45, .64))) * 3.2, 2.));
      float up = smoothstep(.02, .3, d.y);
      c += uStars * clear * up * (vec3(.85, .92, 1.) * stars(d, 95., .955 - band * .03) * 1.1 + vec3(1., .9, .8) * stars(d, 170., .93 - band * .09) * .55);
      c += uStars * clear * up * band * vec3(.10, .12, .24) * fbm(d.xy * 5. + d.z * 3.) * .7;
      // sun
      float s = dot(d, uSun);
      c = mix(c, vec3(1.9, 1.35, .74), smoothstep(.99952, .99962, s) * uSunAmt * (1. - sky.a * .5));
      // moon, with its seas
      float m = dot(d, uMoon);
      if (m > .9985 && uMoonAmt > .001) {
        vec3 mx = normalize(cross(uMoon, vec3(0, 1, 0))), my = cross(mx, uMoon);
        vec2 p = vec2(dot(d, mx), dot(d, my)) / .036; float r = length(p);
        float seas = .72 + .4 * smoothstep(.32, .62, fbm(p * 1.7 + 11.));
        c = mix(c, vec3(.86, .9, .96) * seas * .9, smoothstep(1., .955, r) * uMoonAmt * (1. - sky.a * .55));
      }
      // two lines of far hills
      float az = atan(d.x, -d.z);
      float far = .016 + .03 * noise(vec2(az * 5. + 3., 1.)) + .006 * noise(vec2(az * 26., 4.));
      float near = .004 + .026 * noise(vec2(az * 3.2 + 40., 7.)) * smoothstep(.1, .55, abs(az)) + .004 * noise(vec2(az * 60., 9.));
      float aa = fwidth(d.y) + .0004;
      vec3 haze = skyAt(vec3(d.x, .004, d.z)).rgb;
      float mist = exp(-max(d.y, 0.) * 70.);
      c = mix(c, mix(haze, uCS * .8, .55 - mist * .3), smoothstep(aa, -aa, d.y - far));
      c = mix(c, mix(haze, uCS * .35, .88 - mist * .42), smoothstep(aa, -aa, d.y - near));
      if (d.y < 0.) c = haze;
      c += (h3(vec3(gl_FragCoord.xy, 1.)) - .5) / 200.;          // stops the gradients banding
      gl_FragColor = vec4(c, 1.);
      #include <colorspace_fragment>
    }`,
}));
dome.renderOrder = -10; dome.frustumCulled = false; scene.add(dome);

// ── water ──
const RINGS = 14, rings = Array.from({ length: RINGS }, () => new THREE.Vector4(0, 0, -99, 0));
let ringN = 0;
function ripple(x, z, amp = 1) { rings[ringN++ % RINGS].set(x, z, U.uTime.value, amp); }
const water = new Reflector(new THREE.PlaneGeometry(900, 900), {
  textureWidth: 512, textureHeight: 512, clipBias: 0.001, multisample: TOUCH ? 0 : 4,
  shader: {
    name: 'water',
    uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uRings: { value: rings }, uCalm: { value: REDUCED ? 0.4 : 1 } },
    vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW;
      void main(){ vUv = textureMatrix * vec4(position, 1.); vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`
      varying vec4 vUv; varying vec3 vW; ${NOISE} ${SKYREAD}
      uniform sampler2D tDiffuse; uniform float uTime, uCalm, uLevel; uniform vec4 uRings[${RINGS}]; uniform vec3 uM, uZ;
      float swell(vec2 p){ return noise(p * vec2(.55, 1.1) + uTime * vec2(.22, .3)) * .6 + noise(p * vec2(1.7, 3.1) - uTime * vec2(.35, .2)) * .27 + noise(p * vec2(4.6, 7.9) + uTime * vec2(.2, -.6)) * .1; }
      void main(){
        vec3 v = cameraPosition - vW; float dist = length(v); v /= dist;
        vec2 p = vW.xz; float e = .05 + dist * .004;
        float h = swell(p);
        vec2 g = vec2(swell(p + vec2(e, 0.)) - h, swell(p + vec2(0., e)) - h) / e * .1 * uCalm;
        float crest = 0.;
        for (int i = 0; i < ${RINGS}; i++) {
          vec4 r = uRings[i]; float age = uTime - r.z;
          if (age > 7. || r.w <= 0.) continue;
          vec2 o = p - r.xy; float l = length(o) + 1e-3, x = l - age * 1.55;
          float a = r.w * exp(-x * x * 2.6) * exp(-age * .55) / (1. + l * .16);
          float k = sin(x * 9.) * a; g += o / l * k * .3; crest += max(k, 0.);
        }
        float flat_ = 1. / (1. + dist * .035);
        vec2 uv = vUv.xy / vUv.w + vec2(g.x * .5, g.y * 1.5) * flat_ * .55;
        vec3 refl = texture2D(tDiffuse, uv).rgb;
        float f = .02 + .98 * pow(1. - max(dot(v, normalize(vec3(-g.x, 1., -g.y))), 0.), 4.);
        vec3 deep = mix(uZ, uM, .22) * .55;
        vec3 c = mix(deep, refl * .94, clamp(.38 + f * .72, 0., 1.));
        c += refl * crest * .5;
        vec3 haze = skyAt(vec3(-v.x, .004, -v.z)).rgb;
        c = mix(c, haze, smoothstep(45., 260., dist) * .9);
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  },
});
Object.assign(water.material.uniforms, { uTime: U.uTime, uLevel: U.uLevel, tSky: U.tSky, uM: U.uM, uZ: U.uZ });
water.material.uniforms.uRings.value = rings;
water.rotation.x = -Math.PI / 2; scene.add(water);

// ── the name ──
const name = new THREE.Group(); scene.add(name);
const chrome = new THREE.ShaderMaterial({
  uniforms: U, side: THREE.DoubleSide,
  vertexShader: `varying vec3 vN, vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: /* glsl */`
    varying vec3 vN, vW; ${SKYREAD} uniform vec3 uH, uCS, uZ; uniform float uLevel, uTime;
    void main(){
      vec3 v = normalize(vW - cameraPosition), n = normalize(vN); if (dot(n, v) > 0.) n = -n;
      vec3 r = reflect(v, n);
      // faces turned to you look back at the dark half of the sky, so they
      // borrow the bright half instead, steepened so a small tilt in the metal
      // runs all the way from horizon to zenith
      vec3 a = normalize(vec3(r.x * 1.3 - .5, abs(r.y) * 2.6 + .015, -abs(r.z) - .2));
      vec3 up = skyAt(a).rgb;
      vec3 c = r.y > 0. ? up * 1.25 : mix(up * .16, uCS * .5, .5);
      c = mix(c, vec3(dot(c, vec3(.3, .55, .15))), .38);            // silver, not gold
      c += (uH * .6 + .3) * smoothstep(-.015, .02, r.y) * smoothstep(.13, .03, r.y) * .75;
      c += vec3(1., .97, .92) * pow(max(dot(r, normalize(vec3(-.35, .62, .7))), 0.), 26.) * 1.1;
      c += vec3(.8, .88, 1.) * pow(max(dot(r, normalize(vec3(.75, .3, .55))), 0.), 40.) * .7;
      c += up * pow(1. - max(dot(-v, n), 0.), 3.) * .7;
      c = mix(c * c * 1.7, c, .4);
      gl_FragColor = vec4(c * (1. + uLevel * .3), 1.);
      #include <colorspace_fragment>
    }`,
});
let nameSize = null, nameBorn = 0;
const NAMEZ = -13, NAMEZ2 = END - 30;
new GLTFLoader().load('https://danieljgunning.github.io/chrome/chrome.glb', ({ scene: m }) => {
  m.traverse(o => { if (o.isMesh) o.material = chrome; });
  const box = new THREE.Box3().setFromObject(m); nameSize = box.getSize(new THREE.Vector3());
  m.position.sub(box.getCenter(new THREE.Vector3()));
  name.add(m); nameBorn = U.uTime.value; document.documentElement.classList.add('named'); layout();
}, undefined, e => { console.error('chrome.glb', e); document.documentElement.classList.add('nameless'); });

// ── panes: songs, photos, videos ──
const loader = new THREE.TextureLoader().setCrossOrigin('anonymous');
const sideMat = new THREE.MeshBasicMaterial({ color: 0x0a0b14 });
const panes = [], hits = [];
const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
const mark = name => PLATFORMS.find(p => p.name === name);
function label(text) {
  const c = document.createElement('canvas'), x = c.getContext('2d'), font = '400 100px "Almendra", serif';
  x.font = font; c.width = Math.ceil(x.measureText(text).width) + 40; c.height = 132;
  x.font = font; x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.fillText(text, 20, 66);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(c.width / 132, 1), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
  m.renderOrder = 3;
  return m;
}
// a small platform mark for the corner of a cover
const badges = {};
function badge(on, size) {
  if (!badges[on]) {
    const m = mark(on), c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = 192; x.scale(8, 8);
    const f = x.createLinearGradient(3, 21, 21, 3); m.color.forEach((h, i) => f.addColorStop(i / (m.color.length - 1 || 1), h));
    x.fillStyle = f; x.beginPath(); x.arc(12, 12, 11.8, 0, 7); x.fill();
    x.translate(12 - 12 * m.size, 12 - 12 * m.size); x.scale(m.size, m.size); x.fillStyle = '#fff'; x.fill(new Path2D(m.glyph));
    badges[on] = new THREE.CanvasTexture(c); badges[on].colorSpace = THREE.SRGBColorSpace; badges[on].anisotropy = aniso;
  }
  const b = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: badges[on], transparent: true, depthWrite: false }));
  b.renderOrder = 2; return b;
}
function pane(o) {
  const g = new THREE.Group();
  const face = new THREE.MeshBasicMaterial({ color: 0x15161f });
  const box = new THREE.Mesh(new THREE.BoxGeometry(o.w, o.h, 0.06), [sideMat, sideMat, sideMat, sideMat, face, sideMat]);
  const size = o.kind === 'song' ? 0.2 : 0.28, tag = badge(o.on, size);
  tag.position.set(o.w / 2 - size * 0.85, -o.h / 2 + size * 0.85, 0.036);
  g.add(box, tag);
  const p = { tag, ...o, g, box, face, glow: 0, hover: 0, foc: 0, ph: rand(o.seed) * 6.28, img: null, shade: 1 };
  box.userData.pane = p; hits.push(box); panes.push(p); scene.add(g);
  return p;
}
function wantImage(p) {
  if (p.img) return; p.img = 'loading';
  loader.load(p.src, t => {
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
    const r = t.image.width / t.image.height, w = p.w / p.h;           // cover
    if (r > w) { t.repeat.x = w / r; t.offset.x = (1 - t.repeat.x) / 2; } else { t.repeat.y = r / w; t.offset.y = (1 - t.repeat.y) / 2; }
    if (p.crop) { t.offset.x += t.repeat.x * 0.012; t.repeat.x *= 0.976; }
    p.face.map = t; p.face.needsUpdate = true; p.img = t; p.shown = U.uTime.value;
  }, undefined, () => { p.img = 'failed'; });
}
// `gate` is where its stretch opens and `k` its place within it: things come up
// out of the water one after another once you reach the gate
SONGS.forEach((s, i) => pane({ kind: 'song', on: s.on, gate: s.sp ? SPG : SCG, k: s.sp ? i : i - ONSP, i, seed: i, title: s.title, src: s.art, w: 1.7, h: 1.7, side: i % 2 ? 1 : -1, z: s.sp ? SP0 - i * GAP : SC0 - (i - ONSP) * GAP, off: 2.55 + rand(i + 50) * 1.0, y: 1.5 + rand(i + 90) * 0.28, turn: 0.5 }));
PHOTOS.forEach((s, i) => pane({ kind: 'photo', on: 'instagram', gate: IGG, k: i, i, seed: i + 200, title: s.title, src: `Instagram/${s.code}.jpg`, h: s.ratio === 1 ? 2.9 : 3.7, w: s.ratio === 1 ? 2.9 : 3.7 * s.ratio, side: i % 2 ? 1 : -1, z: PHOTO0 - i * 7.5, off: 3.0, y: s.ratio === 1 ? 2.2 : 2.6, turn: 0.42 }));
VIDEOS.forEach((s, i) => pane({ kind: 'video', on: 'youtube', gate: YTG, k: i, i, seed: i + 300, title: s.title, src: `https://i.ytimg.com/vi/${s.id}/${s.art || 'maxresdefault'}.jpg`, crop: true, w: 4, h: 3, side: i % 2 ? 1 : -1, z: VIDEO0 - i * 9, off: 3.3, y: 2.3, turn: 0.38 }));

// ── the marks: each platform's button, standing where its stretch begins ──
const ringGeo = new THREE.TorusGeometry(1.5, 0.075, 24, 128), discGeo = new THREE.CylinderGeometry(1.5, 1.5, 0.22, 128).rotateX(Math.PI / 2);
const gates = [['spotify', SPG], ['soundcloud', SCG], ['instagram', IGG], ['youtube', YTG]].map(([on, z], i) => {
  const m = mark(on), g = new THREE.Group(), body = new THREE.Group();
  const face = new THREE.ShaderMaterial({
    uniforms: { ...U, uC: { value: Array.from({ length: 4 }, (_, k) => new THREE.Color(m.color[Math.min(k, m.color.length - 1)])) } },
    vertexShader: `varying vec2 vP; varying vec3 vN, vW; void main(){ vP = position.xy / 1.5; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`
      varying vec2 vP; varying vec3 vN, vW; ${SKYREAD} uniform vec3 uC[4];
      void main(){
        float t = clamp((vP.x + vP.y) * .36 + .5, 0., 1.) * 3.;
        vec3 c = mix(mix(uC[0], uC[1], clamp(t, 0., 1.)), mix(uC[2], uC[3], clamp(t - 2., 0., 1.)), clamp(t - 1., 0., 1.));
        vec3 v = normalize(vW - cameraPosition), n = normalize(vN); if (dot(n, v) > 0.) n = -n;
        vec3 r = reflect(v, n); r.z = -abs(r.z) - .15;
        c *= .92 + .1 * vP.y;
        c += skyAt(normalize(vec3(r.x, abs(r.y) + .1, r.z))).rgb * (.4 * pow(1. - max(dot(-v, n), 0.), 3.));
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  });
  const disc = new THREE.Mesh(discGeo, face);
  const svg = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${m.glyph}"/></svg>`);
  const geo = new THREE.ExtrudeGeometry(svg.paths.flatMap(q => SVGLoader.createShapes(q)), { depth: 1.1, bevelEnabled: false, curveSegments: 20 });
  geo.translate(-12, -12, 0); const k = 3 * m.size / 24; geo.scale(k, -k, k);
  const glyph = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xe2e2e6, side: THREE.DoubleSide })); glyph.position.z = 0.09;
  body.add(disc, glyph, new THREE.Mesh(ringGeo, chrome)); g.add(body); g.visible = false; scene.add(g);
  const o = { kind: 'gate', on, href: m.href, tint: new THREE.Color(m.color.at(m.color.length > 1 ? 2 : 0)), g, body, z, i, hover: 0 };
  disc.userData.pane = o; hits.push(disc);
  return o;
});
let here = null;                                       // the stretch you're in

document.fonts.load('400 100px "Almendra"').catch(() => {}).then(() => {
  const put = (o, w, h, s, text) => {
    o.label = label(text);
    s = Math.min(s, w * 1.1 / o.label.geometry.parameters.width);     // long titles stay near their cover's width
    o.label.scale.setScalar(s);
    o.label.position.set(0, -h / 2 - s * 0.7, 0.04);
    o.g.add(o.label);
  };
  panes.forEach(p => { if (p.kind !== 'photo') put(p, p.w, p.h, p.kind === 'song' ? 0.235 : 0.3, p.title); });
  gates.forEach(o => put(o, 3, 3, 0.86, o.on));
});

// ── the waveform, standing on the horizon like a town at night ──
const BARS = TOUCH ? 90 : 150;
const bars = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 0.1).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), BARS);
bars.frustumCulled = false; bars.visible = false; scene.add(bars);
bars.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(BARS * 3), 3);
let barsOn = 0; const barTint = new THREE.Color(), white = new THREE.Color(1, 1, 1);

// ── birds, crossing the last of the light ──
const birds = (() => {
  const n = 34, wing = k => [0,0,.1, 0,0,-.14, .45*k,0,.17,  .45*k,0,.17, 0,0,-.14, .43*k,0,.0,  .45*k,0,.17, .43*k,0,.0, 1.05*k,0,-.16];
  const v = new Float32Array([...wing(1), ...wing(-1), 0,0,.3, .05,0,0, -.05,0,0, .05,0,0, -.05,0,0, 0,0,-.36]);
  const g = new THREE.InstancedBufferGeometry(); g.instanceCount = n;
  g.setAttribute('position', new THREE.BufferAttribute(v, 3));
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, (_, i) => rand(i + 400)), 4));
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...U, uAt: { value: 0 } }, side: THREE.DoubleSide,
    vertexShader: /* glsl */`attribute vec4 seed; uniform float uTime, uAt; varying float vF;
      void main(){
        float t = uTime * (.02 + seed.x * .006) + seed.y * .6;
        float a = t * 6.283, rad = 14. + seed.z * 24.;
        vec3 c = vec3(cos(a) * rad * 1.5 - 14., 11. + seed.w * 12. + sin(a * 2. + seed.x * 6.) * 3., uAt - 62. + sin(a) * rad * .55);
        vec3 f = normalize(vec3(-sin(a) * 1.5, .1 * cos(a * 2.), cos(a) * .55)), r = normalize(cross(f, vec3(0, 1, 0)));
        float glide = smoothstep(-.3, .5, sin(uTime * .7 + seed.z * 20.));
        float beat = uTime * (7. + seed.x * 3.) + seed.y * 40., x = abs(position.x);
        float flap = sin(beat) * glide * .8 + .3, tip = sin(beat - 1.1) * glide * .7 - .25;
        vec3 p = position * (.55 + seed.x * .4);
        float lift = (min(x, .45) * flap + max(x - .45, 0.) * tip) * (.55 + seed.x * .4);
        vec3 w = c + r * p.x + f * p.z + vec3(0, lift, 0);
        vF = 1.; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
      }`,
    fragmentShader: `uniform vec3 uCS, uM; void main(){ gl_FragColor = vec4(mix(uCS * .25, uM, .12), 1.);
      #include <colorspace_fragment>
      }`,
  }));
  m.frustumCulled = false; scene.add(m); return m;
})();

// ── lights adrift just over the water ──
const motes = (() => {
  const n = TOUCH ? 220 : 520, pos = new Float32Array(n * 3), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const z = lerp(-6, END - 26, rand(i + 1000));
    pos.set([pathX(z) + (rand(i + 2000) - 0.5) * 26, 0.15 + Math.pow(rand(i + 3000), 2) * 4.5, z], i * 3); seed[i] = rand(i + 4000);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { ...U, uPx: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float seed; uniform float uTime, uPx, uLevel, uStars; varying float vA;
      void main(){ vec3 p = position + vec3(sin(uTime * .21 + seed * 40.) * 1.2, sin(uTime * .33 + seed * 90.) * .35, cos(uTime * .17 + seed * 70.) * 1.2); p.y = max(p.y, .08);
        vec4 v = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v;
        vA = (.25 + .75 * pow(.5 + .5 * sin(uTime * (.5 + seed) + seed * 60.), 2.)) * (.25 + .75 * uStars) * smoothstep(48., 20., -v.z) * smoothstep(.6, 2.5, -v.z) * (1. + uLevel);
        gl_PointSize = min(uPx * (.07 + seed * .06) * (1. + uLevel * .5) / -v.z, 34.); }`,
    fragmentShader: `varying float vA; uniform vec3 uTint; void main(){ float r = length(gl_PointCoord - .5) * 2.; float a = exp(-r * r * 9.) * 1.6 + exp(-r * r * 2.6) * .18; a *= smoothstep(1., .7, r);
        gl_FragColor = vec4(mix(uTint, vec3(1.), exp(-r * r * 16.) * .6) * a * vA, 1.); }`,
  }));
  m.frustumCulled = false; scene.add(m); return m;
})();

// ── "blvi" among the stars, straight ahead on the open water ──
const cons = new THREE.Group(); scene.add(cons);
const consPts = [], consLines = [];
{
  const L = [
    [[[.15,0],[.05,1.5],[0,3],[.08,4.5],[.25,6],[1.05,3.15],[1.95,3.95],[2.15,5],[1.5,5.9],[.55,6.05]], [[0,1],[1,2],[2,3],[3,4],[2,5],[5,6],[6,7],[7,8],[8,9],[9,4]], 2.2],
    [[[.3,0],[.15,1.6],[.05,3.2],[.05,4.7],[.25,6],[1.3,5.75]], [[0,1],[1,2],[2,3],[3,4],[4,5]], 1.3],
    [[[0,1.9],[.45,3.2],[.85,4.5],[1.35,6.05],[1.75,4.4],[2.15,3],[2.5,1.85]], [[0,1],[1,2],[2,3],[3,4],[4,5],[5,6]], 2.5],
    [[[.45,0],[.55,2.5],[.5,4],[.5,6]], [[1,2],[2,3]], 1],
  ];
  let x = 0; const wide = L.reduce((a, l) => a + l[2] + 2.4, -2.4);
  for (const [pts, ln, w] of L) {
    const b = consPts.length;
    pts.forEach(p => consPts.push(new THREE.Vector3(x + p[0] - wide / 2, 3 - p[1], (rand(consPts.length + 700) - .5) * 2)));
    ln.forEach(([a, c]) => consLines.push([b + a, b + c])); x += w + 2.4;
  }
}
const consDots = new THREE.Points(new THREE.BufferGeometry().setFromPoints(consPts), new THREE.ShaderMaterial({
  uniforms: { uK: { value: 0 }, uTime: U.uTime, uPx: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `uniform float uK, uTime, uPx; varying float vA; void main(){ vec4 v = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * v;
    float born = clamp(uK * 1.5 - (position.x + 7.) / 14. * .6, 0., .35) / .35; vA = born * (.75 + .25 * sin(uTime * 2. + position.x * 5.)) + sin(born * 3.14159) * 1.4;
    gl_PointSize = uPx * (1.05 + .8 * fract(sin(position.x * 91.7) * 437.)) / -v.z * (1. + sin(born * 3.14159)); }`,
  fragmentShader: `varying float vA; void main(){ vec2 p = (gl_PointCoord - .5) * 2.; float r = length(p); float a = exp(-r * r * 26.) * 2. + exp(-r * r * 5.) * .16 + (exp(-abs(p.x) * 34.) * exp(-abs(p.y) * 4.) + exp(-abs(p.y) * 34.) * exp(-abs(p.x) * 4.)) * .4;
    gl_FragColor = vec4(vec3(.85, .92, 1.) * a * vA * smoothstep(1., .6, r), 1.); }`,
}));
const consGeo = new THREE.BufferGeometry(); consGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(consLines.length * 6), 3));
const consLine = new THREE.LineSegments(consGeo, new THREE.LineBasicMaterial({ color: 0x9fbce8, transparent: true, opacity: 0.4, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
consDots.frustumCulled = consLine.frustumCulled = false; cons.add(consDots, consLine);

// ── picture: soft bloom over everything ──
let composer = null, bloom = null;
if (!TOUCH) {
  composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, cam));
  bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.32, 0.75, 0.82);
  composer.addPass(bloom); composer.addPass(new OutputPass());
}

let W = 0, H = 0, tall = false, quality = 1, baseY = 1.55, stops = [], drawn = '', rest = 0;
function layout() {
  // the canvas is as tall as the screen gets, so a phone's address bar coming
  // and going changes nothing
  W = canvas.clientWidth; H = canvas.clientHeight; tall = W / H < 0.85;
  cam.aspect = W / H; cam.fov = tall ? 58 : 42; cam.updateProjectionMatrix();
  const dpr = Math.min(devicePixelRatio || 1, TOUCH ? 1.6 : 1.75) * quality;
  if (drawn !== (drawn = [W, H, dpr].join())) {
    renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
    if (composer) { composer.setPixelRatio(dpr); composer.setSize(W, H); }
    water.getRenderTarget().setSize(Math.round(W * dpr * 0.6), Math.round(H * dpr * 0.6));
  }
  const px = H * dpr / Math.tan(cam.fov * Math.PI / 360);
  motes.material.uniforms.uPx.value = px; consDots.material.uniforms.uPx.value = px;
  cons.scale.setScalar(tall ? 2.35 : 4.6);
  // scroll position → distance: each section of the page is a stretch of water
  const top = id => document.getElementById(id).offsetTop, max = document.documentElement.scrollHeight - innerHeight;
  // you come to rest with the form just under the horizon; past that the page
  // simply scrolls on through the messages
  // (or higher, where a short window needs the room for the buttons)
  const form = document.getElementById('gb-form').getBoundingClientRect();
  rest = Math.min(max, scrollY + form.top - Math.min(innerHeight * (tall ? 0.52 : 0.6), innerHeight - form.height - 112));
  stops = [[0, 0], [top('spotify'), SPG + 9], [top('soundcloud'), SCG + 10], [top('sky'), SONGN + 5], [top('instagram'), IGG + 11], [top('youtube'), YTG + 11], [Math.min(top('guestbook'), rest - 10), END + 7], [rest, END]];
}
const along = y => { for (let i = 1; i < stops.length; i++) if (y <= stops[i][0]) { const [a, za] = stops[i - 1], [b, zb] = stops[i]; return lerp(za, zb, clamp((y - a) / (b - a || 1))); } return END; };
const scrollFor = z => { for (let i = 1; i < stops.length; i++) if (z >= stops[i][1]) { const [a, za] = stops[i - 1], [b, zb] = stops[i]; return lerp(a, b, (z - za) / (zb - za)); } return stops.at(-1)[0]; };
addEventListener('resize', layout); layout();
const sizes = new ResizeObserver(layout);
for (const id of ['page', 'gb-messages']) sizes.observe(document.getElementById(id));   // messages arriving move the form

// ── pointer ──
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(9, 9), hitP = new THREE.Vector3(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let mx = 0, my = 0, sx = 0, sy = 0, over = null, lastDrop = 0;
addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse') return;
  mx = e.clientX / W - 0.5; my = e.clientY / H - 0.5; ptr.set(mx * 2, -my * 2);
});
document.addEventListener('pointerleave', () => ptr.set(9, 9));
function pick() {
  ray.setFromCamera(ptr, cam);
  const h = ray.intersectObjects(hits, false)[0];
  return h && h.distance < 42 ? h.object.userData.pane : null;
}
const onUI = e => e.target.closest('a, button, input, textarea, .panel, #hud, #theatre, .quill-login');
document.addEventListener('click', e => {
  if (onUI(e)) return;
  ptr.set(e.clientX / W * 2 - 1, -(e.clientY / H * 2 - 1));
  const p = pick();
  if (p) { act(p); return; }
  if (ray.ray.intersectPlane(ground, hitP) && hitP.distanceTo(cam.position) < 40) ripple(hitP.x, hitP.z, 1.4);
});
function act(p) {
  if (p.kind === 'song') { if (Player.current === p.i) { if (focus !== p) bring(p); else Player.toggle(); } else Player.load(p.i); }
  else if (p.kind === 'gate') open(p.href, '_blank', 'noopener');
  else if (p.kind === 'photo') open(`https://www.instagram.com/${PHOTOS[p.i].kind}/${PHOTOS[p.i].code}/`, '_blank', 'noopener');
  else dispatchEvent(new CustomEvent('theatre', { detail: p.i }));
}

// the song that's playing sails over to you, and goes back when you move on
let focus = null, stage = 0, aside = 0; const fPos = new THREE.Vector3(); let fZ = 0;
function bring(p) {
  if (focus) ripple(focus.g.position.x, focus.g.position.z, 0.9);
  focus = p; fZ = zNow; wantImage(p);
  const d = tall ? 5.4 : 5.6;
  fPos.set(cam.position.x + (pathX(zNow - d) - pathX(zNow)) * 0.6 - (tall ? 0 : 1.3), tall ? 3.2 : 1.66, zNow - d);
  ripple(p.g.position.x, p.g.position.z, 1.2);
  setTimeout(() => ripple(fPos.x, fPos.z, 1.6), 900);
}
addEventListener('player:track', () => { if (zNow > SKYZ + 6) bring(panes[Player.current]); });

// ── frame ──
let zNow = along(scrollY), last = 0, skyAge = 9, slow = 0, frames = 0, heard = 0, lastBeat = 0, ink = -1;
const warm = new THREE.Color('#ffd18c');
const tmp = new THREE.Vector3(), q = new THREE.Quaternion(), mtx = new THREE.Matrix4(), col = new THREE.Color(), scl = new THREE.Vector3();
const root = document.documentElement, book = document.getElementById('guestbook'); let cut = 0;

function hour(z) {
  let i = 1; while (i < HOURS.length - 1 && z < HOURS[i].z) i++;
  const a = HOURS[i - 1], b = HOURS[i], t = smooth(clamp((z - a.z) / (b.z - a.z)));
  [U.uH, U.uL, U.uM, U.uZ, U.uCL, U.uCS].forEach((u, k) => u.value.copy(a.c[k]).lerp(b.c[k], t));
  U.uStars.value = lerp(a.stars, b.stars, t);
  const set = clamp(-z / 40), rise = smooth(clamp((z - PHOTON) / (END - PHOTON)));
  const el = z > SKYZ ? lerp(0.05, -0.09, set) : lerp(-0.1, 0.085, rise);
  U.uSun.value.set(z > SKYZ ? 0.16 : -0.1, el, -1).normalize();
  U.uSunAmt.value = z > SKYZ ? 1 - smooth(clamp(-z / 46)) : rise;
  U.uMoonAmt.value = smooth(clamp((SONGN * 0.45 - z) / 22)) * (1 - smooth(clamp((PHOTO0 - 14 - z) / 26)));
  U.uMoon.value.set(tall ? 0.13 : 0.4, lerp(0.2, tall ? 0.66 : 0.44, clamp((z - SONGN * .45) / (PHOTO0 - SONGN * .45))), -1).normalize();
  scene.fog.color.copy(U.uH.value).lerp(U.uL.value, 0.35).multiplyScalar(0.8);
}

function frame(ms) {
  requestAnimationFrame(frame);
  if (document.hidden) { last = ms; return; }
  const dt = Math.min((ms - last) / 1000, 0.05), f = dt * 60; last = ms;
  const ease = a => 1 - Math.pow(1 - a, f);
  U.uTime.value += dt; const t = U.uTime.value;

  zNow += (along(scrollY) - zNow) * ease(REDUCED ? 1 : 0.075);
  hour(zNow);

  // the song: loudness now, and the jumps in it
  const lv = Player.playing ? Player.at(0) : 0;
  const level = lv < 0 ? 0.35 + 0.2 * Math.sin(t * 2.2) : lv;
  heard += (level - heard) * ease(level > heard ? 0.5 : 0.09);
  U.uLevel.value = Player.playing ? heard : U.uLevel.value * Math.pow(0.95, f);
  if (Player.playing && lv >= 0 && lv - Player.at(-110) > 0.3 && t - lastBeat > 0.24) {
    lastBeat = t;
    if (focus) ripple(focus.g.position.x, focus.g.position.z, 0.5 + lv * 0.8);
    else ripple(cam.position.x + (Math.random() - 0.5) * 12, zNow - 7 - Math.random() * 14, 0.5 + lv * 0.6);
  }

  // the way you're looking
  sx += (mx - sx) * ease(0.05); sy += (my - sy) * ease(0.05);
  const lookSky = smooth(clamp((SONGN + 2 - zNow) / 12)) * (1 - smooth(clamp((SKYZ - 6 - zNow) / 14)));
  const start = 1 - smooth(clamp(-zNow / 14)), fin = smooth(clamp((END + 18 - zNow) / 18));
  cam.position.set(pathX(zNow) + sx * 0.7, baseY - sy * 0.3 + Math.sin(t * 0.5) * 0.025 + fin * 0.5, zNow);
  tmp.set(lerp(pathX(zNow - 9), 0, start) + sx * 2.1, cam.position.y + start * (tall ? 0.2 : 0.75) + lookSky * (tall ? 2.9 : 2.35) + fin * (tall ? 0.6 : 0.35) - sy * 1.1, zNow - 9);
  cam.lookAt(tmp); cam.updateMatrixWorld();
  dome.position.set(cam.position.x, 0, zNow); water.position.set(Math.round(cam.position.x), 0, zNow - 200);

  // the name rises out of the water, lifts away as you pass under, and is
  // waiting ahead at sunrise
  if (nameSize) {
    const again = zNow < SKYZ, s = (tall ? 5.4 : again ? 11 : 8.4) / nameSize.x * (tall && again ? 1.5 : 1), hgt = nameSize.y * s;
    const up = REDUCED ? 1 : 1 - Math.pow(1 - clamp((t - nameBorn - 0.3) / 3.6), 3);
    const pass = clamp(-zNow / 13);
    // at the end the form lies on the water, so the name leaves it clear
    if (again !== name.dry) { name.dry = again; name.traverse(o => o.layers.set(again ? 1 : 0)); }
    name.visible = again ? zNow < VIDEON + 8 : zNow > -22;
    name.scale.setScalar(s);
    if (again) name.position.set(0, hgt / 2 + (tall ? 5.2 : 2.6) + Math.sin(t * 0.4) * 0.12 + Math.max(0, scrollY - rest) / H * 2 * Math.tan(cam.fov * Math.PI / 360) * (END - NAMEZ2), NAMEZ2);
    else name.position.set(0, lerp(-hgt * 0.62, hgt / 2 + 0.35, up) + Math.sin(t * 0.55) * 0.05 + pass * pass * 9, NAMEZ);
    name.rotation.set(again ? 0 : sy * 0.12 - pass * 0.5, (1 - up) * -0.9 + sx * 0.5 + Math.sin(t * 0.35) * 0.09, 0);
    if (!again && up < 0.97 && up > 0.02 && t - lastDrop > 0.3) { lastDrop = t; ripple((Math.random() - 0.5) * 7, NAMEZ, 1 - up * 0.6); }
  }

  // which platform's stretch this is; its colour gets into the lights
  const now = zNow > SPG + 13 || zNow < VIDEON ? null : zNow > SCG + 13 ? 'spotify' : zNow > SONGN ? 'soundcloud' : zNow > IGG + 14 ? null : zNow > YTG + 13 ? 'instagram' : 'youtube';
  if (now !== here) { here = now; document.querySelectorAll('#links a').forEach(a => a.classList.toggle('here', a.dataset.name === here)); }
  U.uTint.value.lerp(here ? gates.find(o => o.on === here).tint : warm, ease(0.03));

  // the marks: up out of the water with a turn, and back under as you reach
  // them. they make way while a cover is up front
  aside += ((focus ? 1 : 0) - aside) * ease(0.05);
  for (const o of gates) {
    const ahead = zNow - o.z, up = smooth(clamp((21 - ahead) / 7)) * smooth(clamp((ahead - 2) / 3)) * (1 - smooth(aside));
    o.g.visible = up > 0; if (!o.g.visible) { o.wet = true; continue; }
    if (o.wet && up > 0.2) { o.wet = false; ripple(pathX(o.z), o.z, 0.9); }
    o.hover += ((o === over ? 1 : 0) - o.hover) * ease(0.14);
    o.g.scale.setScalar((tall ? 0.28 : 0.3) * (1 + o.hover * 0.06));
    o.g.position.set(pathX(o.z), lerp(-1.1, (tall ? 2.7 : 1.5) + Math.sin(t * 0.6 + o.i) * 0.03, up), o.z);
    o.body.rotation.y = (1 - up) * -2.6 + Math.sin(t * 0.5 + o.i) * 0.2 + sx * 0.5;
    if (o.label) o.label.material.opacity = clamp(up * 3 - 2) * 0.9;
  }

  // panes
  if (focus && Math.abs(zNow - fZ) > 3.2) { ripple(fPos.x, fPos.z, 1); focus = null; }
  // while a song plays with you beside it, the others go under and leave the
  // water to its cover and its waveform
  stage += ((focus && Player.playing ? 1 : 0) - stage) * ease(0.022);
  for (const p of panes) {
    const ahead = zNow - p.z;
    // each one comes up out of the water as you get near, once its platform's
    // mark has
    const up = (p === focus ? 1 : 1 - (p.kind === 'song' ? smooth(clamp(stage * 1.7 - clamp(ahead / 45) * 0.7)) : 0)) * smooth(clamp(Math.min(((p.kind === 'song' ? 46 : 34) - ahead) / 9, (p.gate + 15 - zNow - p.k * 0.6) / 7)));
    const near = up > 0 && ahead > -5 || p === focus || p.foc > 0.001;
    p.g.visible = near; if (!near) { p.wet = up <= 0; continue; }
    if (p.wet && up > 0.25) { p.wet = false; if (ahead > 0 && ahead < 40) ripple(p.g.position.x, p.g.position.z, 1.1); }
    if (ahead < 48) wantImage(p);
    p.foc += ((p === focus ? 1 : 0) - p.foc) * ease(0.045); if (p.foc < 0.001 && p !== focus) p.foc = 0;
    p.hover += ((p === over ? 1 : 0) - p.hover) * ease(0.14);
    const e = smooth(clamp(p.foc)), arc = Math.sin(e * Math.PI);
    const hx = pathX(p.z) + p.side * p.off * (p.kind === 'song' ? (tall ? 0.46 : 1) : (tall ? 0.42 : 1));
    const hy = p.y * (tall && p.kind !== 'song' ? 1.05 : 1) + Math.sin(t * 0.6 + p.ph) * 0.05 + p.hover * 0.1 - (1 - up) * (p.y + p.h * 0.62);
    p.g.position.set(lerp(hx, fPos.x, e), lerp(hy, fPos.y + Math.sin(t * 0.8) * 0.03, e) + arc * 0.5, lerp(p.z, fPos.z, e));
    p.g.rotation.set(0, lerp(-p.side * p.turn * (tall ? 0.55 : 1) * (1 - p.hover * 0.35), 0, e) + Math.sin(t * 0.4 + p.ph) * 0.025 + arc * p.side * 0.5 + e * sx * 0.3, Math.sin(t * 0.5 + p.ph * 2) * 0.008);
    p.g.scale.setScalar((tall && p.kind !== 'song' ? 0.84 : 1) * (1 + p.hover * 0.04 + e * U.uLevel.value * 0.035));
    if (p.img && p.img.isTexture) {
      const seen = clamp((t - p.shown) / 0.9), on = p.kind === 'song' && p.i === Player.current;
      const quiet = focus && !on && p.kind === 'song' ? 0.6 : 1;
      p.shade += (quiet - p.shade) * ease(0.06);
      p.face.color.setScalar(seen * p.shade * (0.92 + p.hover * 0.22 + (on ? U.uLevel.value * 0.12 : 0)));
    }
    p.tag.material.opacity = 0.62 * lerp(1, p.shade, 0.7);
    if (p.label) p.label.material.opacity = Math.max(clamp((16 - ahead) / 5), p.foc) * clamp((ahead - 0.8) / 2 + p.foc * 2) * lerp(1, p.shade, 0.7);
  }

  // the waveform on the horizon
  const bOn = Player.playing && Player.at(0) >= 0 ? 1 : 0;
  barsOn += (bOn - barsOn) * ease(0.05); bars.visible = barsOn > 0.01;
  if (bars.visible) {
    const far = 150, wide = 2 * Math.tan(cam.fov * Math.PI / 360) * cam.aspect * far * 1.12, sp = wide / BARS;
    const cx = cam.position.x + (tmp.x - cam.position.x) / 9 * far;
    barTint.set(mark(SONGS[Player.current].on).color[0]).lerp(white, 0.45);
    for (let i = 0; i < BARS; i++) {
      const off = i / (BARS - 1) - 0.5, v = Math.max(0, Player.at(off * 5200)), mid = Math.exp(-off * off * 18);
      const hh = (0.35 + Math.pow(v, 1.35) * (tall ? 14 : 19) * (0.35 + 0.65 * mid)) * barsOn;
      mtx.compose(tmp.set(cx + off * wide, 0, zNow - far), q.identity(), scl.set(sp * 0.4, hh, 1)); bars.setMatrixAt(i, mtx);
      col.copy(U.uH.value).lerp(barTint, 0.75).multiplyScalar((off < 0 ? 0.75 : 0.4) + 1.1 * Math.exp(-off * off * 700) + v * 0.4 * mid);
      bars.setColorAt(i, col);
    }
    bars.instanceMatrix.needsUpdate = true; bars.instanceColor.needsUpdate = true; bars.material.opacity = barsOn;
  }

  birds.material.uniforms.uAt.value = Math.min(zNow, 0) * 0.35 + (zNow < SKYZ ? zNow * 0.65 : 0);
  birds.visible = zNow > SONGN * 0.6 || zNow < PHOTON;

  // stars write the name
  const ck = clamp((SONGN + 1 - zNow) / (SONGN + 1 - (SKYZ - 8))), cf = 1 - smooth(clamp((SKYZ - 5 - zNow) / 8));
  cons.visible = ck > 0 && cf > 0;
  if (cons.visible) {
    cons.position.set(pathX(SKYZ - 30), tall ? 34 : 36, SKYZ - 92); cons.lookAt(cam.position);
    consDots.material.uniforms.uK.value = Math.min(ck * 1.5, 1) * cf;
    const a = consGeo.attributes.position; let k = 0;
    for (const [m, n] of consLines) {
      const A = consPts[m], B = consPts[n], g = smooth(clamp(ck * 4.6 - 0.9 - (A.x + 7) / 14 * 1.3));
      a.setXYZ(k++, A.x, A.y, A.z); a.setXYZ(k++, lerp(A.x, B.x, g), lerp(A.y, B.y, g), lerp(A.z, B.z, g));
    }
    a.needsUpdate = true; consLine.material.opacity = 0.45 * cf;
  }

  // the cursor trails on the surface
  if (!TOUCH && frames % 3 === 0) {
    const o = ptr.x < 2 ? pick() : null;
    if (o !== over) { over = o; document.body.style.cursor = o ? 'pointer' : ''; if (o) ripple(o.g.position.x, o.g.position.z, 0.5); }
    if (!o && ptr.x < 2 && t - lastDrop > 0.16 && Math.hypot(mx - sx, my - sy) > 0.02 && ray.ray.intersectPlane(ground, hitP) && hitP.distanceTo(cam.position) < 24) { lastDrop = t; ripple(hitP.x, hitP.z, 0.45); }
  }

  // type goes dark once the sky is light
  const k = +smooth(clamp((VIDEON - 4 - zNow) / 14)).toFixed(2);
  if (k !== ink) { ink = k; root.style.setProperty('--day', k); root.classList.toggle('day', k > 0.5); Player.draw(); }

  renderer.setClearColor(col.copy(U.uH.value).multiplyScalar(0.9), 1);
  if (zNow < VIDEON) { const c = Math.round(scrollY + innerHeight - (Player.current < 0 ? 62 : 108) - book.offsetTop); if (c !== cut) root.style.setProperty('--cut', (cut = c) + 'px'); }
  skyAge += f;
  if (skyAge >= 2) { skyAge = 0; renderer.setRenderTarget(skyRT); renderer.render(skyScene, skyCam); renderer.setRenderTarget(null); }
  if (composer) composer.render(dt); else renderer.render(scene, cam);
  if (++frames === 2) root.classList.add('ready');

  // if the machine can't keep up, draw fewer pixels rather than fewer frames
  slow = dt > 0.024 ? slow + 1 : Math.max(0, slow - 0.5);
  if (slow > 45 && frames > 120 && quality > 0.5) { quality *= 0.82; slow = 0; layout(); }
}
requestAnimationFrame(frame);

window.World = {
  ripple,
  goto(id) {
    const at = { spotify: SPG + 9, soundcloud: SCG + 9.5, instagram: IGG + 10, youtube: YTG + 10 }[id];
    scrollTo({ top: at !== undefined ? scrollFor(at) : stops.at(-1)[0], behavior: REDUCED ? 'auto' : 'smooth' });
  },
  act: (kind, i) => act(panes.find(p => p.kind === kind && p.i === i)),
  get z() { return zNow; },
};
// blvi.net/#youtube and the like land where they say
if (/^#(spotify|soundcloud|instagram|youtube|guestbook)$/.test(location.hash)) setTimeout(() => World.goto(location.hash.slice(1)), 1200);
