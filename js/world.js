// the world: one long stretch of still water, over one day, from sunrise to a
// night of stars. scrolling moves you forward over it. everything on the page
// stands somewhere along the way.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const TOUCH = matchMedia('(pointer: coarse), (hover: none)').matches;      // phones and tablets draw a lighter version
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);
const rand = i => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

// ── the journey, by distance travelled (z runs negative) ──
// you stop in front of each platform with everything it holds laid out at once,
// `REACH` ahead of you. the hours only pass on the way between
const REACH = 13;
const SP = -36, SC = SP - 58, IG = SC - 58, YT = IG - 58;
const END = YT - 54;                                   // where you come to rest, under the stars
const pathX = z => Math.sin(z * 0.045) * 1.9 * clamp(-z / 20) * clamp((z - END) / 24);

// ── the sky, hour by hour. [distance, horizon, low, middle, top, cloud light,
// cloud shade, stars, haze brightness] ──
const HOURS = [
  [0,       '#ffd093', '#f7a184', '#7893c0', '#2a5293', '#ffd8b4', '#8f789c', 0],       // sunrise
  [SP,      '#ffe2b4', '#a9c3d8', '#5a90c8', '#245a9e', '#fff0d8', '#8b9dbd', 0],       // morning
  [SC,      '#cfe2ea', '#82b2d8', '#3d7fc2', '#174b92', '#fbfdff', '#87a0c2', 0],       // the middle of the day
  [SC - 30, '#ffd79a', '#dba98c', '#7288b4', '#2a4c8c', '#ffdca8', '#8a7ea0', 0],       // late
  [IG,      '#ff9a4d', '#c4523f', '#54335f', '#121738', '#ff8a52', '#33203f', 0.05],    // sunset
  [YT,      '#86456f', '#3b2f68', '#151b48', '#060822', '#6d3f78', '#121331', 0.65],    // dusk
  [END,     '#2c5779', '#16325c', '#091636', '#020510', '#34597f', '#091228', 1],       // night
].map(([z, ...c]) => ({ z, c: c.slice(0, 6).map(h => new THREE.Color(h)), stars: c[6] }));

// the sun, over the same day: [distance, how far to the right, how high]
const SUN = [[0, -0.16, 0.06], [SP, -0.5, 0.46], [SC, -0.12, 1.4], [SC - 30, 0.1, 0.6], [IG, 0.05, 0.085], [IG - 26, 0.08, -0.08]];

// clouds, hills and waves are all made of the same smooth noise. it's worked out
// once, into a tile with its slopes alongside, since reading it back costs a
// phone far less than working it out for every pixel of every frame
const noise = read => /* glsl */`
  uniform sampler2D tNoise;
  float noise(vec2 p){ return ${read}.r; }
  float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * noise(p); p = mat2(1.6,1.2,-1.2,1.6) * p + 3.1; a *= .5; } return s; }`;
const NOISE = noise('texture2D(tNoise, p / 32.)'), NOISE_SHARP = noise('textureLod(tNoise, p / 32., 0.)');
// the sky is painted into a wide, soft strip (more rows near the horizon) and
// everything that needs sky reads it from there, easing from one painting to the next
const SKYREAD = /* glsl */`
  uniform sampler2D tSky, tSkyNext; uniform float uTurn;
  vec4 skyAt(vec3 d){
    vec2 at = vec2(atan(d.x, -d.z) / 6.2831853 + .5, sqrt(asin(clamp(d.y, 0., 1.)) / 1.5707963));
    return mix(texture2D(tSky, at), texture2D(tSkyNext, at), uTurn);
  }`;

const canvas = document.getElementById('world');
// refuses to start where there's no graphics chip to do the work: page.js then
// shows an ordinary page. with the bloom, smoothing happens in the composer
const renderer = new THREE.WebGLRenderer({ canvas, antialias: TOUCH, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x000000, 0.021);
scene.matrixWorldAutoUpdate = false;                   // once a frame is enough: see frame()
const cam = new THREE.PerspectiveCamera(42, 1, 0.1, 900); cam.layers.enable(1);

// ── sky strip ──
const U = {                                            // shared by every shader
  uTime: { value: 0 }, uLevel: { value: 0 }, uTint: { value: new THREE.Color('#ffd18c') }, uStars: { value: 0 },
  uH: { value: new THREE.Color() }, uL: { value: new THREE.Color() }, uM: { value: new THREE.Color() },
  uZ: { value: new THREE.Color() }, uCL: { value: new THREE.Color() }, uCS: { value: new THREE.Color() },
  uSun: { value: new THREE.Vector3(0, 0, -1) }, uSunAmt: { value: 1 },
  uMoon: { value: new THREE.Vector3(0.3, 0.42, -1).normalize() }, uMoonAmt: { value: 0 },
  uGone: { value: 0 }, uRush: { value: 0 },              // how far you've come, and how fast you're going
};
const flat = new THREE.PlaneGeometry(2, 2), flatCam = new THREE.Camera(), FLAT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
const noiseRT = new THREE.WebGLRenderTarget(512, 512, {
  type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
});
const bakeNoise = (() => {
  const bake = new THREE.Mesh(flat, new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: FLAT, fragmentShader: /* glsl */`
    varying vec2 vUv;
    float hash(vec2 p){ p = mod(p, 32.); p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    void main(){
      vec2 p = vUv * 32., i = floor(p), f = fract(p), u = f*f*f*(f*(f*6.-15.)+10.), du = 30.*f*f*(f*(f-2.)+1.);
      float a = hash(i), b = hash(i + vec2(1, 0)), c = hash(i + vec2(0, 1)), d = hash(i + vec2(1, 1));
      gl_FragColor = vec4(mix(mix(a, b, u.x), mix(c, d, u.x), u.y), du * vec2(mix(b - a, d - c, u.y), mix(c - a, d - b, u.x)), 1.);      // height, and slope each way
    }` }));
  bake.frustumCulled = false;
  const alone = new THREE.Scene().add(bake);
  return () => { renderer.setRenderTarget(noiseRT); renderer.render(alone, flatCam); renderer.setRenderTarget(null); };
})();
bakeNoise();
U.tNoise = { value: noiseRT.texture };
const strip = () => new THREE.WebGLRenderTarget(TOUCH ? 1024 : 2048, TOUCH ? 320 : 560, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping });
let skies = [strip(), strip(), strip()];               // the one on show, the one it's turning into, and the one being painted
U.tSky = { value: null }; U.tSkyNext = { value: null }; U.uTurn = { value: 0 };
// each painting is of a single moment, so it has the hour to itself
const PAINT = ['uTime', 'uLevel', 'uSunAmt', 'uMoonAmt', 'uGone', 'uH', 'uL', 'uM', 'uZ', 'uCL', 'uCS', 'uSun', 'uMoon'];
const P = { tNoise: U.tNoise, ...Object.fromEntries(PAINT.map(k => [k, { value: U[k].value.clone?.() ?? U[k].value }])) };
const skyPaint = new THREE.Mesh(flat, new THREE.ShaderMaterial({
  uniforms: P, depthTest: false, depthWrite: false, vertexShader: FLAT,
  fragmentShader: /* glsl */`
    varying vec2 vUv; ${NOISE}
    uniform float uTime, uLevel, uSunAmt, uMoonAmt, uGone; uniform vec3 uH, uL, uM, uZ, uCL, uCS, uSun, uMoon;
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
      vec2 q = d.xz / (d.y + .1) * .62 + vec2(uTime * .006, uTime * .004 - uGone * .055);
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
skyPaint.frustumCulled = false;

// a slice of the next painting every frame, never all of it at once, so no frame
// is slower than the rest. only the half of the sky you could ever see is done
const SLICES = TOUCH ? 6 : 3, LEFT = 0.24, SEEN = 0.52;
const suns = skies.map(() => ({ uSun: new THREE.Vector3(), uMoon: new THREE.Vector3() }));
let slice = -1;
function paint(n, of) {
  const rt = skies[2], x = k => Math.round(rt.width * (LEFT + SEEN * k / of));
  if (n === 0) {
    for (const k of PAINT) { const { value } = U[k]; if (value.copy) P[k].value.copy(value); else P[k].value = value; }
    suns[2].uSun.copy(U.uSun.value); suns[2].uMoon.copy(U.uMoon.value);
  }
  rt.scissorTest = true; rt.scissor.set(x(n), 0, x(n + 1) - x(n), rt.height);
  renderer.setRenderTarget(rt); renderer.render(skyScene, flatCam); renderer.setRenderTarget(null);
  if (n === of - 1) for (const list of [skies, suns]) list.push(list.shift());
}
function turnSky(resting) {
  if (slice < 0) { paint(0, 1); paint(0, 1); slice = 0; }
  const n = Math.floor(slice);
  if (!resting) paint(n, SLICES);
  slice += resting === null ? 1 : 0.5;
  if (slice >= SLICES) slice = 0;
  U.uTurn.value = slice / SLICES;
  U.tSky.value = skies[0].texture; U.tSkyNext.value = skies[1].texture;
  for (const k of ['uSun', 'uMoon']) U[k].value.lerpVectors(suns[0][k], suns[1][k], U.uTurn.value).normalize();      // they keep to the sky they're painted in
}
// a phone may take the graphics chip back while you're away: start the sky over
canvas.addEventListener('webglcontextrestored', () => { bakeNoise(); slice = -1; });

// ── the dome: that strip, plus everything that has to stay sharp ──
const dome = new THREE.Mesh(new THREE.SphereGeometry(700, 48, 32), new THREE.ShaderMaterial({
  uniforms: U, defines: { STREAK: TOUCH ? 3 : 7 }, side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; gl_Position.z = gl_Position.w * .999999; }`,      // behind everything
  fragmentShader: /* glsl */`
    varying vec3 vW; ${NOISE_SHARP} ${SKYREAD}
    uniform float uTime, uStars, uSunAmt, uMoonAmt, uGone, uRush; uniform vec3 uH, uM, uCS, uSun, uMoon;
    float h3(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
    float stars(vec3 d, float n, float keep){
      vec3 q = d * n, i = floor(q), f = fract(q) - .5; float r = h3(i);
      if (r < keep) return 0.;
      vec3 o = (vec3(h3(i + 7.), h3(i + 13.), h3(i + 29.)) - .5) * .5;
      float tw = .65 + .35 * sin(uTime * (1. + r * 3.) + r * 900.);
      return smoothstep(.2, .02, length(f - o)) * tw * (.35 + .65 * h3(i + 41.));
    }
    // the stars wheel round as the hours pass, and streak when they pass quickly
    vec3 wheel(vec3 d, float a){ vec3 k = vec3(.2, .6, -.7746); return d * cos(a) + cross(k, d) * sin(a) + k * dot(k, d) * (1. - cos(a)); }
    void main(){
      vec3 d = normalize(vW - cameraPosition);
      vec4 sky = skyAt(d); vec3 c = sky.rgb;
      float clear = 1. - sky.a * .9;
      // stars, thicker along a band
      float band = exp(-pow(dot(d, normalize(vec3(.62, .45, .64))) * 3.2, 2.));
      float up = smoothstep(.02, .3, d.y);
      if (uStars * up > .001) {
        vec3 lit = vec3(0.);
        for (int i = 0; i < STREAK; i++) {
          vec3 w = wheel(d, uGone * .006 + float(i) * uRush * .0016);
          lit = max(lit, (vec3(.85, .92, 1.) * stars(w, 95., .955 - band * .03) * 1.1 + vec3(1., .9, .8) * stars(w, 170., .93 - band * .09) * .55) * (1. - float(i) / float(STREAK)));
          if (uRush < .02) break;
        }
        c += uStars * clear * up * lit;
      }
      if (uStars * up * band > .004) c += uStars * clear * up * band * vec3(.10, .12, .24) * fbm(d.xy * 5. + d.z * 3.) * .7;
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
      float aa = fwidth(d.y) + .0004;
      if (d.y < .07) {
        float az = atan(d.x, -d.z);
        float far = .016 + .03 * noise(vec2(az * 5. + 3., 1.)) + .006 * noise(vec2(az * 26., 4.));
        float near = .004 + .026 * noise(vec2(az * 3.2 + 40., 7.)) * smoothstep(.1, .55, abs(az)) + .004 * noise(vec2(az * 60., 9.));
        vec3 haze = skyAt(vec3(d.x, .004, d.z)).rgb;
        float mist = exp(-max(d.y, 0.) * 70.);
        c = mix(c, mix(haze, uCS * .8, .55 - mist * .3), smoothstep(aa, -aa, d.y - far));
        c = mix(c, mix(haze, uCS * .35, .88 - mist * .42), smoothstep(aa, -aa, d.y - near));
        if (d.y < 0.) c = haze;
      }
      c += (h3(vec3(gl_FragCoord.xy, 1.)) - .5) / 200.;          // stops the gradients banding
      gl_FragColor = vec4(c, 1.);
      #include <colorspace_fragment>
    }`,
}));
dome.renderOrder = 2; dome.frustumCulled = false; scene.add(dome);      // last, and only where nothing stands in front

// ── water ──
const RINGS = TOUCH ? 9 : 14, rings = Array.from({ length: RINGS }, () => new THREE.Vector4(0, 0, -99, 0));
let ringN = 0;
function ripple(x, z, amp = 1) { rings[ringN++ % RINGS].set(x, z, U.uTime.value, amp); }
const water = new Reflector(new THREE.PlaneGeometry(900, 900), {
  textureWidth: 512, textureHeight: 512, clipBias: 0.001, multisample: TOUCH ? 0 : 4,
  shader: {
    name: 'water',
    uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uRings: { value: rings }, uCalm: { value: REDUCED ? 0.4 : 1 }, uShore: { value: 1 } },
    vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW;
      void main(){ vUv = textureMatrix * vec4(position, 1.); vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`
      varying vec4 vUv; varying vec3 vW; ${SKYREAD}
      uniform sampler2D tDiffuse, tNoise; uniform float uTime, uCalm, uLevel, uShore; uniform vec4 uRings[${RINGS}]; uniform vec3 uM, uZ;
      // the slope of one size of wave, which flattens as it gets too far off to make out
      vec2 wave(vec2 p, vec2 size, vec2 drift, float e){ return texture2D(tNoise, (p * size + uTime * drift) / 32., -2.).gb * size / (1. + 1.2 * size * size * e * e); }
      void main(){
        vec3 v = cameraPosition - vW; float dist = length(v); v /= dist;
        vec2 p = vW.xz; float e = .05 + dist * .004;
        vec2 g = (wave(p, vec2(.55, 1.1), vec2(.22, .3), e) * .6 + wave(p, vec2(1.7, 3.1), vec2(-.35, -.2), e) * .27 + wave(p, vec2(4.6, 7.9), vec2(.2, -.6), e) * .1) * .1 * uCalm;
        float crest = 0.;
        for (int i = 0; i < ${RINGS}; i++) {
          vec4 r = uRings[i]; float age = uTime - r.z;
          if (age > 7. || r.w <= 0.) continue;
          vec2 o = p - r.xy; float l = length(o) + 1e-3, x = l - age * 1.55;
          if (abs(x) > 1.6) continue;
          float a = r.w * exp(-x * x * 2.6) * exp(-age * .55) / (1. + l * .16);
          float k = sin(x * 9.) * a; g += o / l * k * .3; crest += max(k, 0.);
        }
        float flat_ = 1. / (1. + dist * .035);
        vec2 uv = vUv.xy / vUv.w + vec2(g.x * .5, g.y * 1.5) * flat_ * .55;
        uv.y = min(uv.y, uShore);
        vec3 refl = texture2D(tDiffuse, uv).rgb;
        float f = .02 + .98 * pow(1. - max(dot(v, normalize(vec3(-g.x, 1., -g.y))), 0.), 4.);
        vec3 deep = mix(uZ, uM, .22) * .55;
        vec3 c = mix(deep, refl * .94, clamp(.38 + f * .72, 0., 1.));
        c += refl * crest * .5;
        if (dist > 45.) c = mix(c, skyAt(vec3(-v.x, .004, -v.z)).rgb, smoothstep(45., 260., dist) * .9);
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  },
});
Object.assign(water.material.uniforms, { uTime: U.uTime, uLevel: U.uLevel, tNoise: U.tNoise, tSky: U.tSky, tSkyNext: U.tSkyNext, uTurn: U.uTurn, uM: U.uM, uZ: U.uZ });
water.material.uniforms.uRings.value = rings;
water.rotation.x = -Math.PI / 2; water.renderOrder = 1; scene.add(water);
// the reflection is drawn before the picture is begun: a phone that's called away
// halfway has to put everything down and pick it up again. it only covers the
// part of the window with water in it
const mirror = water.onBeforeRender, shore = new THREE.Vector3();
water.onBeforeRender = () => {};
function reflect() {
  const rt = water.getRenderTarget();
  cam.getWorldDirection(shore); shore.y = 0; shore.normalize().multiplyScalar(800).add(cam.position); shore.y = 0; shore.project(cam);
  const up = clamp(shore.y / 2 + 0.5 + 0.02);
  rt.scissorTest = true; rt.scissor.set(0, 0, rt.width, Math.ceil(rt.height * up));
  water.material.uniforms.uShore.value = up - 1.5 / rt.height;
  mirror.call(water, renderer, scene, cam);
}

// ── the name ──
const name = new THREE.Group(); scene.add(name);
const chrome = new THREE.ShaderMaterial({
  uniforms: U, side: THREE.DoubleSide,
  vertexShader: `varying vec3 vN, vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: /* glsl */`
    varying vec3 vN, vW; ${SKYREAD} uniform vec3 uH, uCS; uniform float uLevel;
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
      float hi = max(c.r, max(c.g, c.b)); if (hi > .6) c *= (.6 + .36 * (1. - exp((.6 - hi) / .36))) / hi;      // bright, never blank
      gl_FragColor = vec4(c * (1. + uLevel * .3), 1.);
      #include <colorspace_fragment>
    }`,
});
const NAMEZ = -13;
let nameSize = null, nameBorn = 0;
// models/blvi.glb is danieljgunning.github.io/chrome/chrome.glb with an eighth of
// the triangles and no visible difference. it's one mesh: a buffer of positions
// and normals (16-bit, eight to a point) and one of indices
fetch('models/blvi.glb').then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(buf => {
  const head = new DataView(buf).getUint32(12, true), bin = 28 + head;
  const [points, faces] = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, head))).bufferViews;
  const data = new THREE.InterleavedBuffer(new Int16Array(buf, bin, points.byteLength / 2), 8), geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.InterleavedBufferAttribute(data, 3, 0, true));
  geo.setAttribute('normal', new THREE.InterleavedBufferAttribute(data, 3, 4, true));
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, bin + faces.byteOffset, faces.byteLength / 2), 1));
  geo.computeBoundingBox();
  nameSize = geo.boundingBox.getSize(new THREE.Vector3());
  nameBorn = U.uTime.value;
  name.add(new THREE.Mesh(geo, chrome));
}).catch(e => { console.error('blvi.glb', e); root.classList.add('nameless'); });

// ── panes: songs, photos, videos ──
const sideMat = new THREE.MeshBasicMaterial({ color: 0x0a0b14 });
const panes = [], hits = [];
const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
const platform = name => PLATFORMS.find(p => p.name === name);
const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
blank.colorSpace = THREE.SRGBColorSpace; blank.needsUpdate = true;

function sharp(source) {
  const t = source.isTexture ? source : new THREE.CanvasTexture(source);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
  return t;
}
const FACE = '400 100px "Almendra", serif', pen = document.createElement('canvas').getContext('2d');
const measure = text => { pen.font = FACE; return pen.measureText(text).width; };
// the break that leaves two lines nearest in length
function halves(text) {
  const words = text.split(' ');
  let best = [text], least = Infinity;
  for (let i = 1; i < words.length; i++) {
    const two = [words.slice(0, i).join(' '), words.slice(i).join(' ')], w = Math.max(...two.map(measure));
    if (w < least) { least = w; best = two; }
  }
  return best;
}
// type on a plane, 1 unit to 132 pixels: dark by day, white after sunset
function label(lines, day) {
  const c = document.createElement('canvas'), x = c.getContext('2d');
  c.width = Math.ceil(Math.max(...lines.map(measure))) + 40; c.height = 132 + (lines.length - 1) * 96;
  x.font = FACE; x.fillStyle = x.strokeStyle = day ? '#050d26' : '#fff'; x.lineWidth = day ? 3 : 1; x.textAlign = 'center'; x.textBaseline = 'middle';
  const write = () => lines.forEach((l, i) => { x.fillText(l, c.width / 2, 66 + i * 96); x.strokeText(l, c.width / 2, 66 + i * 96); });
  x.shadowColor = day ? 'rgba(235, 244, 255, .6)' : 'rgba(12, 8, 36, .85)'; x.shadowBlur = 18; write();      // a glow, to lift it off the sky
  x.shadowBlur = 0; x.shadowColor = 'transparent'; write();                                                 // and the letters, clean over it
  const m = new THREE.Mesh(new THREE.PlaneGeometry(c.width / 132, c.height / 132), new THREE.MeshBasicMaterial({ map: sharp(c), transparent: true, depthWrite: false }));
  m.renderOrder = 3; if (TOUCH) m.layers.set(1);         // not worth reflecting on a phone
  return m;
}
function pane(o) {
  const g = new THREE.Group(), box = new THREE.Mesh(new THREE.BoxGeometry(o.w, o.h, 0.06), sideMat);
  const face = new THREE.MeshBasicMaterial({ color: 0x15161f, map: blank });
  const front = new THREE.Mesh(new THREE.PlaneGeometry(o.w, o.h), face); front.position.z = 0.032;
  g.add(box, front); g.visible = false; scene.add(g);
  const p = { ...o, ph: rand(o.seed) * 6.28, g, face, img: null, shade: 1, hover: 0, foc: 0, home: new THREE.Vector3(), size: 1, turnIn: 0, live: false };
  box.userData.pane = p; hits.push(box); panes.push(p);
  return p;
}
// pictures are fetched a few at a time, decoded off to the side and handed over
// one to a frame, so they never hold one up. a bitmap's first row is its top, so
// the texture is turned over to match
const queue = [], LARGEST = TOUCH ? 640 : 2048;
let turn = Promise.resolve();
let fetching = 0;
function wantImage(p) {
  if (p.img) return;
  p.img = 'loading'; queue.push(p); nextImage();
}
function nextImage() {
  while (fetching < 4 && queue.length) { fetching++; getImage(queue.shift()).then(() => { fetching--; nextImage(); }); }
}
async function getImage(p) {
  try {
    const r = await fetch(p.src);
    if (!r.ok) throw new Error(`${r.status} ${p.src}`);
    let bitmap = await createImageBitmap(await r.blob());
    const k = LARGEST / Math.max(bitmap.width, bitmap.height);
    if (k < 1) bitmap = await createImageBitmap(bitmap, { resizeWidth: Math.round(bitmap.width * k), resizeHeight: Math.round(bitmap.height * k), resizeQuality: 'high' });
    await (turn = turn.then(() => new Promise(requestAnimationFrame)));
    const t = sharp(new THREE.Texture(bitmap));
    t.flipY = false; t.generateMipmaps = true; t.needsUpdate = true;
    const ratio = bitmap.width / bitmap.height / (p.w / p.h), trim = p.crop ? 0.976 : 1;             // cover
    const w = Math.min(1, 1 / ratio) * trim, h = Math.min(1, ratio);
    t.repeat.set(w, -h); t.offset.set((1 - w) / 2, (1 + h) / 2);
    renderer.initTexture(t);
    p.face.map = p.img = t; p.shown = U.uTime.value;
  } catch (e) { p.img = 'failed'; console.error(e); }
}
// ── the platforms: where you stand, what's laid out there, how tall it may be,
// and how it goes when you do ──
const places = [
  { on: 'spotify', stand: SP, day: true, most: 2.05, leave: 'sink', panes: [] },
  { on: 'soundcloud', stand: SC, day: true, most: 2.05, leave: 'flock', panes: [] },
  { on: 'instagram', stand: IG, most: 4, leave: 'part', panes: [] },
  { on: 'youtube', stand: YT, most: 2.9, leave: 'stars', panes: [] },
];
const [spotify, soundcloud, instagram, youtube] = places;
SONGS.forEach((s, i) => (s.sp ? spotify : soundcloud).panes.push(pane({ kind: 'song', i, seed: i, title: s.title, src: s.art, w: 1.7, h: 1.7 })));
PHOTOS.forEach((s, i) => instagram.panes.push(pane({ kind: 'photo', i, seed: i + 200, href: s.href, src: `Instagram/${s.code}.jpg`, w: 3 * s.ratio, h: 3 })));
VIDEOS.forEach((s, i) => youtube.panes.push(pane({
  kind: 'video', i, seed: i + 300, title: s.title, src: `https://i.ytimg.com/vi/${s.id}/${s.art || 'maxresdefault'}.jpg`, crop: true, w: 4, h: 3,
})));
for (const o of places) { const { color } = platform(o.on); o.tint = new THREE.Color(color[2] || color[0]); }

// type goes in once there's a typeface to write it with
let typed = false;
const titled = document.fonts.load(FACE).catch(() => {}).then(() => { typed = true; });

// lays a platform's things out in rows, as large as will fit the window, on a
// shallow curve around you
function arrange(o) {
  const n = o.panes.length, small = H < 500, high = 2 * Math.tan(cam.fov * Math.PI / 360) * REACH, wide = high * W / H, unit = H / high;
  const most = tall ? o.most * 1.25 : o.most, GAP = 0.2, lift = tall ? 0.17 : 0.2;                // lift: how far the horizon may drop to make room
  const type = (tall ? 12.5 : small ? 11 : 16) * 1.32 / unit;
  const heightAt = y => EYE + (0.5 + lift - y / H) * high;
  const floor = Math.max(0.28, heightAt(hudTop - 4)), roomH = heightAt(H * (tall ? 0.075 : 0.06)) - floor, roomW = wide * (tall ? 0.9 : 0.86);
  const titles = o.panes.some(p => p.title);

  const fit = lines => {
    const under = titles ? type * (0.3 + lines * 0.76) : 0;
    let best = null;
    for (let count = 1; count <= n; count++) {
      // as even as possible, with the longer rows on the outside
      const rows = Array.from({ length: count }, () => Math.floor(n / count));
      for (let k = 0; k < n % count; k++) rows[k % 2 ? count - 1 - (k >> 1) : k >> 1]++;
      let from = 0;
      const sets = rows.map(m => o.panes.slice(from, from += m));
      const across = Math.max(...sets.map(set => set.reduce((a, p) => a + p.w / p.h, 0) + (set.length - 1) * GAP));
      const h = Math.min(most, roomW / across, (roomH - count * under) / (count + (count - 1) * GAP * 0.8));
      if (!best || h > best.h * 1.02) best = { h, sets, under, lines };
    }
    return best;
  };
  let plan = fit(1);
  const cell = p => plan.h * (p.w / p.h + GAP * 0.85), natural = p => measure(p.title) / 132 * type;
  if (titles && typed && o.panes.some(p => natural(p) * 0.84 > cell(p))) plan = fit(2);

  const { h, sets, under } = plan, step = h * (1 + GAP * 0.8) + under;
  sets.forEach((set, row) => {
    const span = set.reduce((a, p) => a + p.w / p.h * h, 0) + (set.length - 1) * GAP * h;
    let x = -span / 2;
    set.forEach((p, col) => {
      const w = p.w / p.h * h; x += w / 2;
      p.home.set(x, floor + under + h / 2 + (sets.length - 1 - row) * step, x * x * 0.012);
      p.size = h / p.h; p.low = row === sets.length - 1;
      p.turnIn = (row + (set.length > 1 ? col / (set.length - 1) : 0.5)) / sets.length;
      x += w / 2 + GAP * h;
      if (!p.title || !typed) return;
      const lines = plan.lines > 1 && natural(p) * 0.9 > cell(p) ? halves(p.title) : [p.title];
      if (p.label?.userData.lines !== lines.length) {
        if (p.label) { p.g.remove(p.label); p.label.geometry.dispose(); p.label.material.map.dispose(); p.label.material.dispose(); }
        p.g.add(p.label = label(lines, o.day)); p.label.userData.lines = lines.length;
      }
      const { width, height } = p.label.geometry.parameters, k = Math.min(type, cell(p) / (width - 0.3)) / p.size;
      p.label.scale.setScalar(k);
      p.label.position.set(0, -p.h / 2 - type * 0.12 / p.size - k * height / 2, 0.04);
    });
  });
  o.top = floor + sets.length * step - h * GAP * 0.8;
  // the horizon drops only as far as it takes to centre all this
  o.lift = clamp(-0.035 + ((floor + o.top) / 2 - EYE) / high, 0, lift);
}

// ── the waveform, standing on the horizon like a town at night ──
const BARS = TOUCH ? 90 : 150;
const bars = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 0.1).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), BARS);
bars.frustumCulled = false; bars.visible = false; scene.add(bars);
bars.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(BARS * 3), 3);
let barsOn = 0; const barTint = new THREE.Color(), white = new THREE.Color(1, 1, 1);

// ── birds, while there's light ──
const birds = (() => {
  const n = 34, wing = k => [0,0,.1, 0,0,-.14, .45*k,0,.17,  .45*k,0,.17, 0,0,-.14, .43*k,0,.0,  .45*k,0,.17, .43*k,0,.0, 1.05*k,0,-.16];
  const v = new Float32Array([...wing(1), ...wing(-1), 0,0,.3, .05,0,0, -.05,0,0, .05,0,0, -.05,0,0, 0,0,-.36]);
  const g = new THREE.InstancedBufferGeometry(); g.instanceCount = n;
  g.setAttribute('position', new THREE.BufferAttribute(v, 3));
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, (_, i) => rand(i + 400)), 4));
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...U, uAt: { value: 0 } }, side: THREE.DoubleSide,
    vertexShader: /* glsl */`attribute vec4 seed; uniform float uTime, uAt;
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
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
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

// ── "blvi" among the stars, where it all ends ──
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
    float born = clamp((uK - (position.x + 7.) / 14. * .3 - .42) / .13, 0., 1.); vA = born * (.75 + .25 * sin(uTime * 2. + position.x * 5.)) + sin(born * 3.14159) * 1.4;
    gl_PointSize = uPx * (1.05 + .8 * fract(sin(position.x * 91.7) * 437.)) / -v.z * (1. + sin(born * 3.14159)); }`,
  fragmentShader: `varying float vA; void main(){ vec2 p = (gl_PointCoord - .5) * 2.; float r = length(p); float a = exp(-r * r * 26.) * 2. + exp(-r * r * 5.) * .16 + (exp(-abs(p.x) * 34.) * exp(-abs(p.y) * 4.) + exp(-abs(p.y) * 34.) * exp(-abs(p.x) * 4.)) * .4;
    gl_FragColor = vec4(vec3(.85, .92, 1.) * a * vA * smoothstep(1., .6, r), 1.); }`,
}));
const consGeo = new THREE.BufferGeometry(); consGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(consLines.length * 6), 3));
const consLine = new THREE.LineSegments(consGeo, new THREE.LineBasicMaterial({ color: 0x9fbce8, transparent: true, opacity: 0.4, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
consDots.frustumCulled = consLine.frustumCulled = false; cons.add(consDots, consLine);

// ── picture: soft bloom over everything, except on phones ──
let composer = null, bloom = null;
const effects = TOUCH ? null : Promise.all(['EffectComposer', 'RenderPass', 'UnrealBloomPass', 'OutputPass'].map(f => import(`three/addons/postprocessing/${f}.js`)))
  .then(([{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }]) => {
    bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.32, 0.75, 0.82);
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
    for (const pass of [new RenderPass(scene, cam), bloom, new OutputPass()]) composer.addPass(pass);
  }).catch(e => { composer = null; console.error(e); });

// ── fitting the window ──
const root = document.documentElement, $ = id => document.getElementById(id);
const links = $('links'), hud = $('hud'), theatre = $('theatre'), onward = $('onward');
const DETAIL = [1, 0.82, 0.67, 0.55];                  // how much of full resolution to draw, best first
const MOST = TOUCH ? 3e6 : 5e6;                        // pixels, however large the screen
let W = 0, H = 0, tall = false, detail = 0, drawn = '', stops = [], view = 42, hudTop = 0, screens = 0;

const EYE = 1.55;                                      // how high you are over the water
function layout() {
  // the canvas is as tall as the screen gets, so a phone's address bar coming
  // and going changes nothing
  const wasH = H;
  W = canvas.clientWidth; H = canvas.clientHeight; tall = W / H < 0.85;
  // turning a phone changes the length of everything: stay at the same place
  if (wasH && wasH !== H) scrollTo(0, screens * H);
  cam.aspect = W / H; cam.fov = view = tall ? 58 : 42; cam.updateProjectionMatrix();
  const dpr = Math.min(devicePixelRatio || 1, TOUCH ? 1.6 : 1.75, Math.sqrt(MOST / (W * H))) * DETAIL[detail];
  if (drawn !== (drawn = [W, H, dpr, !!composer].join())) {
    renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
    if (composer) { composer.setPixelRatio(dpr); composer.setSize(W, H); bloom.enabled = detail < DETAIL.length - 1; }
    const k = TOUCH ? 0.5 : 0.6; water.getRenderTarget().setSize(Math.round(W * dpr * k), Math.round(H * dpr * k));
  }
  motes.material.uniforms.uPx.value = consDots.material.uniforms.uPx.value = H * dpr / Math.tan(cam.fov * Math.PI / 360);
  cons.scale.setScalar(tall ? 2.35 : 4.6);

  // scroll position → distance. each section of the page is a stay in front of
  // its platform, then the flight to the next
  const top = id => $(id).offsetTop, stay = (id, z) => [[top(id), z + 0.9], [top(id) + H, z]];      // still drifting forward, only just
  hudTop = innerHeight - parseFloat(getComputedStyle(hud).bottom) - hud.offsetHeight;
  stops = [
    [0, 0], ...stay('spotify', SP), ...stay('soundcloud', SC), ...stay('instagram', IG), ...stay('youtube', YT),
    [top('night'), END + 1], [root.scrollHeight - innerHeight, END],
  ];
  places.forEach(arrange);
  pairStars();
}
function along(y) {
  const i = stops.findIndex(([at]) => y <= at);
  if (i < 1) return i ? END : 0;
  const [a, za] = stops[i - 1], [b, zb] = stops[i];
  const t = clamp((y - a) / (b - a || 1));
  return lerp(za, zb, za - zb > 2 ? smooth(t) : t);
}
layout();
// a phone's address bar coming and going only moves the end of the page
addEventListener('resize', () => {
  if (canvas.clientWidth === W && canvas.clientHeight === H) stops.at(-1)[0] = root.scrollHeight - innerHeight;
  else layout();
});
const mark = () => { screens = scrollY / H; };           // where you are, for when the window changes size
addEventListener('scroll', mark, { passive: true }); mark();
addEventListener('load', mark);                           // a tab opened in the background hears of no scrolling until it's looked at
new ResizeObserver(layout).observe($('page'));

// if the machine can't keep up, draw fewer pixels rather than fewer frames. where
// that doesn't help (a phone saving its battery holds every page to 30 a
// second), put them back and leave it alone. on a phone, keeping up means the
// screen's own pace while you're moving, up to 120 a second
let beat = 1 / 60;                                     // the shortest the screen goes between frames, as far as we've seen
const pace = { laps: [], wait: 60, moving: false, before: 0, from: 0, settled: false };      // the first frames are busy setting up
function keepUp(seconds, moving) {
  if (pace.settled || --pace.wait > 0) return;
  if (moving !== pace.moving) { pace.moving = moving; pace.laps.length = 0; }
  if (pace.laps.push(Math.min(seconds, 0.25)) < 50) return;
  const avg = pace.laps.reduce((a, b) => a + b) / 50, quick = pace.laps.sort((a, b) => a - b)[8];
  pace.laps.length = 0;
  if (TOUCH) beat = clamp(quick, 1 / 120, beat);
  if (avg < (moving ? beat : 1 / 60) * 1.2) { if (moving || !TOUCH) pace.before = 0; return; }
  if (!pace.before || avg < pace.before * 0.93) { pace.before = avg; pace.from = detail; }      // the last step was worth it
  else if (detail - pace.from > 1) { detail = pace.from; pace.settled = true; layout(); return; }
  if (detail < DETAIL.length - 1) { detail++; pace.wait = 10; layout(); }
}
// how fast the screen goes with nothing to draw
const timed = !TOUCH ? null : new Promise(done => {
  const laps = []; let was = 0;
  requestAnimationFrame(function lap(ms) {
    if (was) laps.push((ms - was) / 1000);
    was = ms;
    if (laps.length < 12) return requestAnimationFrame(lap);
    beat = clamp(laps.sort((a, b) => a - b)[4], 1 / 120, 1 / 60); done();
  });
});
document.addEventListener('visibilitychange', () => { pace.laps.length = 0; pace.wait = 10; });

// ── pointer ──
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(), hitP = new THREE.Vector3(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let mx = 0, my = 0, sx = 0, sy = 0, aiming = false, over = null, lastDrop = 0;
const aim = e => ptr.set(e.clientX / W * 2 - 1, 1 - e.clientY / H * 2);
addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse') return;
  aim(e); mx = ptr.x / 2; my = -ptr.y / 2;
  aiming = e.target === canvas;
});
root.addEventListener('pointerleave', () => { aiming = false; });
// what's under the pointer: something standing, or else a point on the water
function pick() {
  ray.setFromCamera(ptr, cam);
  const hit = ray.intersectObjects(hits, false).find(h => h.object.userData.pane.live);
  return hit && hit.distance < 42 && hit.point.y > 0 ? hit.object.userData.pane : null;
}
const onWater = reach => ray.ray.intersectPlane(ground, hitP) && hitP.distanceTo(cam.position) < reach;
canvas.addEventListener('click', e => {
  aim(e);
  const p = pick();
  if (!p) { if (onWater(40)) ripple(hitP.x, hitP.z, 1.4); }
  else if (p.href) open(p.href, '_blank', 'noopener');
  else if (p.kind === 'video') dispatchEvent(new CustomEvent('watch', { detail: p.i }));
  else if (Player.current !== p.i) Player.load(p.i);
  else Player.toggle();
});

// ── hour ──
function hour(z) {
  let i = 1; while (i < HOURS.length - 1 && z < HOURS[i].z) i++;
  const a = HOURS[i - 1], b = HOURS[i], t = smooth(clamp((z - a.z) / (b.z - a.z)));
  [U.uH, U.uL, U.uM, U.uZ, U.uCL, U.uCS].forEach((u, k) => u.value.copy(a.c[k]).lerp(b.c[k], t));
  U.uStars.value = lerp(a.stars, b.stars, t);
  let k = 1; while (k < SUN.length - 1 && z < SUN[k][0]) k++;
  const [from, x0, y0] = SUN[k - 1], [to, x1, y1] = SUN[k], along = smooth(clamp((z - from) / (to - from)));
  U.uSun.value.set(lerp(x0, x1, along), lerp(y0, y1, along), -1).normalize();
  U.uSunAmt.value = 1 - smooth(clamp((IG - 6 - z) / 26));
  // the moon comes up at dusk
  const risen = smooth(clamp((YT + 16 - z) / (YT + 16 - END)));
  U.uMoonAmt.value = smooth(clamp((YT + 14 - z) / 34));
  U.uMoon.value.set(tall ? 0.13 : 0.44, lerp(-0.02, tall ? 0.2 : 0.29, risen), -1).normalize();
  U.uGone.value = -z;
  scene.fog.density = lerp(0.01, 0.021, U.uStars.value);
  scene.fog.color.copy(U.uH.value).lerp(U.uL.value, 0.35).multiplyScalar(0.8);
}

// ── frame ──
let zNow = along(scrollY), last = 0, frames = 0, heard = 0, lastBeat = 0, here = null, light = null, rush = 0;
const warm = new THREE.Color('#ffd18c'), buttons = [...links.children];
const look = new THREE.Vector3(), at = new THREE.Vector3(), size = new THREE.Vector3(), still = new THREE.Quaternion(), mtx = new THREE.Matrix4(), col = new THREE.Color();

function frame(ms) {
  requestAnimationFrame(frame);
  const seconds = (ms - last) / 1000, dt = Math.min(seconds, 0.05), f = dt * 60;
  last = ms;
  if (theatre.open) return;                            // leave the machine to the video
  const ease = a => 1 - Math.pow(1 - a, f);
  const t = U.uTime.value += dt;
  frames++;

  const was = zNow;
  zNow += (along(scrollY) - zNow) * ease(REDUCED ? 1 : 0.075);
  if (!REDUCED) rush += (Math.min(1, Math.abs(zNow - was) / (dt || 1) / 45) - rush) * ease(0.12);
  U.uRush.value = rush;
  hour(zNow);

  listen(t, f, ease);
  walk(t, ease);
  if (nameSize) moveName(t);
  U.uTint.value.lerp(places.find(o => o.on === here)?.tint ?? warm, ease(0.03));
  writeStars();
  for (const o of places) movePlace(o, t, ease);
  if (written > 0) gather(t);
  moveBars(ease);
  const roost = smooth(clamp((IG - 3 - zNow) / 34));   // at dusk they make for the horizon
  birds.material.uniforms.uAt.value = Math.min(zNow, 0) * 0.92 - roost * 260;
  birds.visible = roost < 1;
  if (!TOUCH && frames % 3 === 0) trail(t);
  dressPage();

  renderer.setClearColor(col.copy(U.uH.value).multiplyScalar(0.9), 1);
  // past 90 frames a second a phone takes turns: the reflection one frame, some sky the next
  const turns = TOUCH && beat < 0.0115, first = frames === 1;
  turnSky(turns && !first ? frames % 2 === 0 : null);
  if (!turns || first || frames % 2 === 0) {
    water.position.set(Math.round(cam.position.x), 0, zNow - 200);
    scene.updateMatrixWorld(); reflect();
  } else scene.updateMatrixWorld();
  if (composer) composer.render(dt); else renderer.render(scene, cam);
  if (frames === 2) root.classList.add('ready');
  keepUp(seconds, Math.abs(zNow - was) > 0.01);
}

// the song: loudness now, and the jumps in it
function listen(t, f, ease) {
  const loud = Player.playing ? Player.at() : 0, level = loud < 0 ? 0.35 + 0.2 * Math.sin(t * 2.2) : loud;
  heard += (level - heard) * ease(level > heard ? 0.5 : 0.09);
  U.uLevel.value = Player.playing ? heard : U.uLevel.value * Math.pow(0.95, f);
  if (!Player.playing || loud < 0 || t - lastBeat < 0.24 || loud - Player.at(-110) < 0.3) return;
  lastBeat = t;
  const on = panes[Player.current];
  if (on.live) ripple(on.g.position.x, on.g.position.z, 0.5 + loud * 0.8);
  else ripple(cam.position.x + (Math.random() - 0.5) * 12, zNow - 7 - Math.random() * 14, 0.5 + loud * 0.6);
}

// where you are, and the way you're looking
function walk(t, ease) {
  sx += (mx - sx) * ease(0.05); sy += (my - sy) * ease(0.05);
  // in front of a platform you face it squarely, with the horizon let down to
  // make room; on the way between, the water winds and the view opens out
  let near = 0, drop = 0;
  for (const o of places) { const k = 1 - smooth(clamp((Math.abs(zNow - o.stand) - 1) / 17)); if (k > near) { near = k; drop = k * o.lift; } }
  const up = smooth(clamp((YT - 5 - zNow) / 30));      // at the constellation
  const start = 1 - smooth(clamp(-zNow / 14)), sway = lerp(1, 0.35, near);
  cam.fov = view + rush * 9; cam.setViewOffset(W, H, 0, -drop * H, W, H);
  cam.position.set(pathX(zNow) + sx * 0.7, EYE - sy * 0.3 * sway + Math.sin(t * 0.5) * 0.025, zNow);
  look.set(
    lerp(lerp(pathX(zNow - 9), 0, start), pathX(zNow), near) + sx * 2.1 * sway,
    cam.position.y + start * (tall ? 0.2 : 0.75) + up * (tall ? 2.9 : 2.35) - sy * 1.1 * sway,
    zNow - 9);
  cam.lookAt(look); cam.updateMatrixWorld();
  dome.position.set(cam.position.x, 0, zNow);
}

// the name rises out of the water, and lifts away as you pass under
function moveName(t) {
  const s = (tall ? 5.4 : 8.4) / nameSize.x, h = nameSize.y * s;
  name.visible = zNow > -22;
  if (!name.visible) return;
  const up = REDUCED ? 1 : 1 - Math.pow(1 - clamp((t - nameBorn - 0.3) / 3.6), 3), pass = clamp(-zNow / 13);
  name.scale.setScalar(s);
  name.position.set(0, lerp(-h * 0.62, h / 2 + 0.35, up) + Math.sin(t * 0.55) * 0.05 + pass * pass * 9, NAMEZ);
  name.rotation.set(sy * 0.12 - pass * 0.5, (1 - up) * -0.9 + sx * 0.5 + Math.sin(t * 0.35) * 0.09, 0);
  if (up > 0.02 && up < 0.97 && t - lastDrop > 0.3) { lastDrop = t; ripple((Math.random() - 0.5) * 7, NAMEZ, 1 - up * 0.6); }
}

// how far you travel while each platform's things are leaving, and when they're out of sight
const LEAVING = { sink: { takes: 17, gone: 17 }, flock: { takes: 32, gone: 32 }, part: { takes: 15, gone: REACH }, stars: { takes: 17, gone: 52 } };
// everything at one platform. it all stands up out of the water as you come in,
// top row first; how it goes is its own
function movePlace(o, t, ease) {
  const ahead = zNow - o.stand, coming = clamp((33 - ahead) / 29.5), { takes, gone } = LEAVING[o.leave], going = clamp(-ahead / takes), wall = o.stand - REACH, midX = pathX(o.stand);
  if (Math.abs(ahead) < 75) o.panes.forEach(wantImage);
  const there = coming > 0 && -ahead < gone;

  const under = o.top + 1;                             // far enough down to hide the lot
  for (const p of o.panes) {
    p.g.visible = there; p.live = false;
    if (!there) { p.wet = true; continue; }
    const inn = smooth(clamp(coming * 1.55 - 0.1 - p.turnIn * 0.45)), out = smooth(clamp(going * 1.5 - (o.leave === 'part' ? 0 : 1 - p.turnIn) * 0.5));
    if (p.wet && inn > 0.45) { p.wet = false; if (p.low && ahead > 0) ripple(midX + p.home.x, wall + p.home.z, 1); }
    p.live = inn > 0.8 && going < 0.12;

    const song = p.kind === 'song', on = song && p.i === Player.current;
    p.foc += ((on ? Player.playing ? 1 : 0.35 : 0) - p.foc) * ease(0.05);
    p.hover += ((p === over ? 1 : 0) - p.hover) * ease(0.14);
    p.shade += ((song && Player.playing && !on ? 0.62 : 1) - p.shade) * ease(0.06);

    // where it belongs, with the song that's playing a step nearer
    const pos = p.g.position.set(midX + p.home.x, p.home.y + Math.sin(t * 0.6 + p.ph) * 0.035 + p.hover * 0.05 - (1 - inn) * under, wall + p.home.z + p.foc * 0.9);
    const nearer = 1 - p.foc * 0.9 / REACH;            // straight toward you, so it grows where it is
    pos.x = midX + (pos.x - midX) * nearer; pos.y = EYE + (pos.y - EYE) * nearer;
    let rx = (inn - 1) * 1.15, ry = -p.home.x * 0.034 * (1 - p.hover * 0.5) + Math.sin(t * 0.4 + p.ph) * 0.02, rz = Math.sin(t * 0.5 + p.ph * 2) * 0.006;
    let size = p.size * (1 + p.hover * 0.04 + p.foc * (0.05 + U.uLevel.value * 0.035)), shown = 1;

    if (o.leave === 'sink' && going > 0) {             // topples back into the water, away from you
      pos.z += ahead * 0.7; pos.y -= out * out * (p.home.y + p.h * p.size); pos.z -= out * 2.5; rx -= out * 1.35; rz += out * Math.sin(p.ph) * 0.25;
      if (p.low && out > 0.5 && !p.sunk) { p.sunk = true; ripple(pos.x, pos.z, 1.3); }
    } else if (o.leave === 'part' && going > 0) {      // opens like curtains, and lets you through
      const side = Math.sign(p.home.x || 1);
      pos.x += side * out * (tall ? 4.6 : 6.5); ry -= side * out * 1.1; pos.y += out * 0.4;
    } else if (o.leave === 'flock' && going > 0) {     // takes off, and makes for the far sky with the birds
      const e = smooth(clamp(going * 1.6 - p.turnIn * 0.6)), beat = Math.sin(t * 7 + p.ph * 3) * Math.min(1, e * 5);
      pos.z += ahead * 0.85;                           // keeps ahead of you until its turn
      pos.lerp(at.set(midX + 34 + p.home.x * 2.2, 30 + rand(p.i + 80) * 16, zNow - 110 - rand(p.i + 90) * 30), e * e);
      pos.x -= Math.sin(e * Math.PI) * 3; pos.y += beat * 0.12;
      rx -= Math.min(1, e * 2.5) * 0.95; ry -= e * 0.9; rz += beat * 0.38 - e * 0.3;
      size *= 1 - smooth(clamp((e - 0.8) / 0.2)); shown = 1 - smooth(clamp(e * 6));
    } else if (o.leave === 'stars' && ahead < 0) {     // goes up to be a star
      const e = flight(p);
      pos.z += ahead * 0.85;
      cons.localToWorld(at.copy(consPts[p.star]));
      pos.lerp(at, e * e);
      rx -= e * 0.4; ry += Math.sin(e * Math.PI) * 1.4; size *= 1 - smooth(clamp((e - 0.86) / 0.14)); shown = 1 - smooth(clamp(e * 4));
    }
    if (out < 0.4) p.sunk = false;
    p.g.rotation.set(rx, ry, rz);
    p.g.scale.setScalar(Math.max(size, 0.001));
    if (p.img?.isTexture) p.face.color.setScalar(clamp((t - p.shown) / 0.9) * p.shade * (0.94 + p.hover * 0.2 + (on ? U.uLevel.value * 0.12 : 0)));
    if (p.label) p.label.material.opacity = smooth(clamp(inn * 3 - 2)) * shown * (1 - clamp(going * 2.5 - 0.4));
  }
}

// the waveform on the horizon: now in the middle, five seconds across
function moveBars(ease) {
  const on = Player.playing && Player.at() >= 0;
  barsOn += ((on ? 1 : 0) - barsOn) * ease(0.05);
  bars.visible = barsOn > 0.01;
  if (!bars.visible) return;
  const far = 150, wide = 2 * Math.tan(cam.fov * Math.PI / 360) * cam.aspect * far * 1.12, step = wide / BARS;
  const middle = cam.position.x + (look.x - cam.position.x) / 9 * far;
  barTint.set(platform(SONGS[Player.current].on).color[0]).lerp(white, 0.45);
  for (let i = 0; i < BARS; i++) {
    const off = i / (BARS - 1) - 0.5, loud = Math.max(0, Player.at(off * 5200)), near = Math.exp(-off * off * 18);
    const h = (0.35 + Math.pow(loud, 1.35) * (tall ? 14 : 19) * (0.35 + 0.65 * near)) * barsOn;
    bars.setMatrixAt(i, mtx.compose(at.set(middle + off * wide, 0, zNow - far), still, size.set(step * 0.4, h, 1)));
    bars.setColorAt(i, col.copy(U.uH.value).lerp(barTint, 0.75).multiplyScalar((off < 0 ? 0.75 : 0.4) + 1.1 * Math.exp(-off * off * 700) + loud * 0.4 * near));
  }
  bars.instanceMatrix.needsUpdate = bars.instanceColor.needsUpdate = true;
  bars.material.opacity = barsOn;
}

// ── the end: everything you've passed comes back up out of the dark water, and
// goes to be the stars that write the name ──
let written = 0;
const flight = p => smooth(clamp((written - (consPts[p.star].x + 7) / 14 * 0.3 - p.late) / 0.45));
function pairStars() {
  // the videos leave from where they stand, so each takes a star on its own side
  const across = consPts.map((_, i) => i).sort((a, b) => consPts[a].x - consPts[b].x), last = across.length - 1;
  youtube.panes.forEach((p, i, all) => { p.star = across[Math.round((i + 0.5) / all.length * last)]; p.late = 0; });
  const rest = panes.filter(p => p.kind !== 'video');
  rest.forEach((p, i) => { p.star = across[Math.round(i * 7 % rest.length / (rest.length - 1) * last)]; p.late = rand(i + 30) * 0.05; });
}
function gather(t) {
  for (const p of panes) {
    if (p.kind === 'video') continue;
    wantImage(p);
    const e = flight(p);
    p.live = false;
    p.g.visible = e > 0 && e < 1;
    if (!p.g.visible) { p.wet = true; continue; }
    const star = consPts[p.star], r = rand(p.seed + 20), size = Math.min(p.size, 1.7 / p.h) * (1 - smooth(clamp((e - 0.86) / 0.14)));
    const pos = p.g.position.set(cam.position.x + star.x * (tall ? 0.45 : 1) + (r - 0.5) * 2, -1.3, zNow - 15 - r * 12);
    if (p.wet && e > 0.16) { p.wet = false; ripple(pos.x, pos.z, 1.2); }
    cons.localToWorld(at.copy(star));
    pos.lerp(at, e * e);
    p.g.rotation.set(-0.9 * (1 - e), Math.sin(e * Math.PI + p.ph) * 0.9, Math.sin(t * 0.5 + p.ph) * 0.15);
    p.g.scale.setScalar(Math.max(size, 0.001));
    if (p.img?.isTexture) p.face.color.setScalar(clamp((t - p.shown) / 0.9) * 0.9);
    if (p.label) p.label.material.opacity = 0;
  }
}
function writeStars() {
  written = clamp((YT - zNow) / (YT - END - 3));
  cons.visible = written > 0;
  if (!cons.visible) return;
  const x = pathX(zNow), far = zNow - END + 92;        // straight ahead, whichever way the water winds
  cons.position.set(x + (pathX(zNow - 9) - x) / 9 * far, tall ? 34 : 36, END - 92); cons.lookAt(cam.position); cons.updateMatrixWorld();
  consDots.material.uniforms.uK.value = written;
  const ends = consGeo.attributes.position; let k = 0;
  for (const [m, n] of consLines) {
    const a = consPts[m], b = consPts[n], drawn = smooth(clamp((written - 0.6 - (a.x + 7) / 14 * 0.2) / 0.2));
    at.lerpVectors(a, b, drawn);
    ends.setXYZ(k++, a.x, a.y, a.z); ends.setXYZ(k++, at.x, at.y, at.z);
  }
  ends.needsUpdate = true;
}

// the cursor trails on the surface
function trail(t) {
  const now = aiming ? pick() : null;
  if (now !== over) {
    over = now;
    canvas.style.cursor = now ? 'pointer' : '';
    if (now) ripple(now.g.position.x, now.g.position.z, 0.5);
  }
  if (aiming && !now && t - lastDrop > 0.16 && Math.hypot(mx - sx, my - sy) > 0.02 && onWater(24)) { lastDrop = t; ripple(hitP.x, hitP.z, 0.45); }
}

// the page keeps up with the world: which button is in colour, when the way on
// is no longer needed, and whether it's day
function dressPage() {
  const now = places.find(o => zNow < o.stand + 16 && zNow > o.stand - 7)?.on ?? null;
  if (now !== here) { here = now; buttons.forEach(a => a.classList.toggle('here', a.dataset.name === now)); }
  onward.classList.toggle('gone', scrollY > innerHeight * 0.08);
  const day = zNow > SC - 24;
  if (day !== light) { light = day; root.classList.toggle('day', day); Player.draw(); }
}

// everything is ready to draw before the first frame, so nothing stutters into
// view later
Promise.all([titled, effects, timed]).then(() => {
  layout();
  for (const target of composer ? [composer.renderTarget1] : [null, water.getRenderTarget()]) { renderer.setRenderTarget(target); renderer.compile(scene, cam); }
  renderer.setRenderTarget(null);
  requestAnimationFrame(ms => { last = ms; frame(ms); });
});

window.World = true;                                   // page.js looks for this
