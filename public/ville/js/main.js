// Petit Train – moteur principal : rendu, ciel, conduite, radar, son, interface
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { $, clamp, isTouch, state, scene, player, U, QUALITY, toast, pointInPoly } from './core.js?v=32';
import { tiles, T, MS, pumpTiles, loadTile, preloadArea, nearby, rayStatic, raySegs, inWater, clearWorld, startWorld, loadCityWater,
  roadNet, updateWorld, updateLabels, worldMaterials, tileKey, setOsmVisible, setWeatherLook } from './world.js?v=32';
import { photo, startPhoto, stopPhoto, updatePhoto, groundAt, lowestAround, checkToken, savedToken, saveToken, attributions, photoStatus, photoDebug } from './photo.js?v=32';
import { updateLandmarks } from './landmarks.js?v=32';
import { VEHICLES, buildVehicle, setDriveSide } from './vehicles.js?v=32';
import { getTextures } from './textures.js?v=32';
import { W, fetchWeather, cycleWeather, weatherLabel, updateWeather } from './weather.js?v=32';
setDriveSide(() => state.driveLeft);
import { updateNpc, clearNpc, carObstacles, bumpCar, setNpcHooks, pedList } from './npc.js?v=32';
import { initRide, updateRide, rideVehicle, rideEvent, rideNav, rideMarkers, rideMusic, togglePanel, focusChat, rideStop } from './ride.js?v=32';
import { drawScreen } from './interior.js?v=32';

const CITIES = [
  {id:'geneve',   name:'Genève',        flag:'🇨🇭', lat:46.2036, lon:6.1452,   tz:'Europe/Zurich',     ds:'Rues Basses'},
  {id:'geneve',   name:'Genève – Jet d’eau', flag:'⛲', lat:46.2066, lon:6.1585, tz:'Europe/Zurich', ds:'Quai Gustave-Ador', key:'jet'},
  {id:'zurich',   name:'Zurich',        flag:'🇨🇭', lat:47.3727, lon:8.5394,   tz:'Europe/Zurich',     ds:'Bahnhofstrasse'},
  {id:'lausanne', name:'Lausanne',      flag:'🇨🇭', lat:46.5207, lon:6.6328,   tz:'Europe/Zurich',     ds:'Place St-François'},
  {id:'berne',    name:'Berne',         flag:'🇨🇭', lat:46.9481, lon:7.4448,   tz:'Europe/Zurich',     ds:'Vieille ville'},
  {id:'lisbonne', name:'Lisbonne',      flag:'🇵🇹', lat:38.7110, lon:-9.1375,  tz:'Europe/Lisbon',     ds:'Baixa'},
  {id:'porto',    name:'Porto',         flag:'🇵🇹', lat:41.1466, lon:-8.6110,  tz:'Europe/Lisbon',     ds:'Avenida dos Aliados'},
  {id:'newyork',  name:'New York',      flag:'🇺🇸', lat:40.7570, lon:-73.9860, tz:'America/New_York',  ds:'Times Square'},
  {id:'losangeles',name:'Los Angeles',  flag:'🇺🇸', lat:34.1017, lon:-118.3330,tz:'America/Los_Angeles',ds:'Hollywood'},
  {id:'sanfran',  name:'San Francisco', flag:'🇺🇸', lat:37.7880, lon:-122.4075,tz:'America/Los_Angeles',ds:'Union Square'},
  {id:'montreal', name:'Montréal',      flag:'🇨🇦', lat:45.5040, lon:-73.5700, tz:'America/Toronto',   ds:'Centre-ville'},
  {id:'paris',    name:'Paris',         flag:'🇫🇷', lat:48.8710, lon:2.3320,   tz:'Europe/Paris',      ds:'Opéra'},
  {id:'paris',    name:'Paris – Tour Eiffel', flag:'🗼', lat:48.8556, lon:2.2986, tz:'Europe/Paris',  ds:'Champ-de-Mars', key:'eiffel'},
  {id:'monaco',   name:'Monaco',        flag:'🇲🇨', lat:43.7395, lon:7.4270,   tz:'Europe/Monaco',     ds:'Monte-Carlo'},
  {id:'londres',  name:'Londres',       flag:'🇬🇧', lat:51.5100, lon:-0.1340,  tz:'Europe/London',     ds:'Piccadilly', left:true},
  {id:'rome',     name:'Rome',          flag:'🇮🇹', lat:41.9010, lon:12.4830,  tz:'Europe/Rome',       ds:'Fontaine de Trevi'},
  {id:'madrid',   name:'Madrid',        flag:'🇪🇸', lat:40.4180, lon:-3.7040,  tz:'Europe/Madrid',     ds:'Puerta del Sol'},
  {id:'barcelone',name:'Barcelone',     flag:'🇪🇸', lat:41.3900, lon:2.1650,   tz:'Europe/Madrid',     ds:'Eixample'},
  {id:'berlin',   name:'Berlin',        flag:'🇩🇪', lat:52.5160, lon:13.3800,  tz:'Europe/Berlin',     ds:'Brandenburger Tor'},
  {id:'amsterdam',name:'Amsterdam',     flag:'🇳🇱', lat:52.3730, lon:4.8920,   tz:'Europe/Amsterdam',  ds:'Dam'},
  {id:'istanbul', name:'Istanbul',      flag:'🇹🇷', lat:41.0360, lon:28.9850,  tz:'Europe/Istanbul',   ds:'Taksim'},
  {id:'dubai',    name:'Dubaï',         flag:'🇦🇪', lat:25.1960, lon:55.2760,  tz:'Asia/Dubai',        ds:'Burj Khalifa'},
  {id:'tokyo',    name:'Tokyo',         flag:'🇯🇵', lat:35.6595, lon:139.7005, tz:'Asia/Tokyo',        ds:'Shibuya', left:true},
  {id:'sydney',   name:'Sydney',        flag:'🇦🇺', lat:-33.8700,lon:151.2080, tz:'Australia/Sydney',  ds:'CBD', left:true},
  {id:'rio',      name:'Rio de Janeiro',flag:'🇧🇷', lat:-22.9700,lon:-43.1850, tz:'America/Sao_Paulo', ds:'Copacabana'},
];
CITIES.forEach(c => c.key ??= c.id);

/* =========================== RENDU =========================== */
const canvas = $('#gl');
const renderer = new THREE.WebGLRenderer({canvas, antialias:true, powerPreference:'high-performance'});
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = .8;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const camera = new THREE.PerspectiveCamera(62, innerWidth/innerHeight, .3, 9000);
scene.fog = new THREE.FogExp2('#b8cde0', .0011);

const hemi = new THREE.HemisphereLight('#cfe3ff', '#5b5a4e', .5); scene.add(hemi);
// plafonnier : la nuit, l'habitacle reste visible (toujours dans la scène pour ne pas recompiler les matériaux)
const cabLamp = new THREE.PointLight('#ffe2b8', 0, 3.4, 2); scene.add(cabLamp);
const sun = new THREE.DirectionalLight('#fff1dc', 3.2);
sun.shadow.bias = -.0006; sun.shadow.normalBias = .12;
Object.assign(sun.shadow.camera, {left:-130, right:130, top:130, bottom:-130, near:10, far:900});
scene.add(sun, sun.target);

// ciel physique (diffusion de Rayleigh / Mie)
const sky = new Sky(); sky.scale.setScalar(8000); scene.add(sky);
const SU = sky.material.uniforms;
SU.turbidity.value = 4.5; SU.rayleigh.value = 1.4; SU.mieCoefficient.value = .004; SU.mieDirectionalG.value = .86;
// étoiles
const stars = (() => {
  const N = 2500, p = new Float32Array(N*3), r = new Float32Array(N);
  for (let k = 0; k < N; k++){ const u = Math.random()*2 - 1, a = Math.random()*Math.PI*2, s = Math.sqrt(1 - u*u);
    p[3*k] = Math.cos(a)*s*7000; p[3*k+1] = Math.abs(u)*7000 + 200; p[3*k+2] = Math.sin(a)*s*7000; r[k] = Math.random(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('rnd', new THREE.BufferAttribute(r, 1));
  const m = new THREE.ShaderMaterial({uniforms:{uTime:U.uTime, uNight:U.uNight}, transparent:true, depthWrite:false, fog:false,
    vertexShader:`attribute float rnd; varying float vR; void main(){ vR = rnd; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = 1.0 + rnd * 2.2; }`,
    fragmentShader:`uniform float uTime; uniform float uNight; varying float vR; void main(){ float d = length(gl_PointCoord - .5); if (d > .5) discard;
      float tw = .65 + .35 * sin(uTime * (1.0 + vR * 3.0) + vR * 60.0); gl_FragColor = vec4(vec3(1.0, .97, .9) * 1.6, uNight * tw * (1.0 - d * 2.0)); }`});
  const s = new THREE.Points(g, m); s.frustumCulled = false; scene.add(s); return s;
})();
const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({map:getTextures().glow, color:'#fff6e0', transparent:true, depthWrite:false, fog:false, blending:THREE.AdditiveBlending}));
sunGlow.scale.setScalar(1500); sunGlow.renderOrder = -1; scene.add(sunGlow);
const moon = new THREE.Mesh(new THREE.SphereGeometry(70, 24, 16), new THREE.MeshBasicMaterial({color:'#f4f1e6', fog:false}));
scene.add(moon);
// nuages : bruit fractal animé dans un shader
const clouds = (() => {
  const m = new THREE.ShaderMaterial({transparent:true, depthWrite:false, fog:false, side:THREE.DoubleSide,
    uniforms:{uTime:U.uTime, uNight:U.uNight, uSun:{value:new THREE.Color('#ffffff')}, uOff:{value:new THREE.Vector2()}, uCover:{value:.2}, uDark:{value:0}},
    vertexShader:`varying vec2 vP; varying float vD; uniform vec2 uOff; void main(){ vP = position.xy + uOff; vD = length(position.xy); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader:`uniform float uTime; uniform float uNight; uniform vec3 uSun; uniform float uCover; uniform float uDark; varying vec2 vP; varying float vD;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float s = 0.0, a = .5; for (int k = 0; k < 6; k++){ s += a * n(p); p = p * 2.03 + 11.7; a *= .5; } return s; }
      void main(){ vec2 p = vP * .00045 + vec2(uTime * .004, uTime * .0015);
        float c = smoothstep(.52 - uCover * .5, .8 - uCover * .42, fbm(p)); float edge = 1.0 - smoothstep(2500.0, 4200.0, vD);
        vec3 col = mix(uSun, vec3(.12, .14, .2), uNight * .85) * (.75 + .3 * fbm(p * 3.0)) * (1.0 - uDark * .55);
        gl_FragColor = vec4(col, c * edge * (.85 + uCover * .15)); }`});
  const g = new THREE.PlaneGeometry(9000, 9000); g.rotateX(Math.PI/2);
  const c = new THREE.Mesh(g, m); c.position.y = 650; c.renderOrder = -1; scene.add(c); return c;
})();

// carte d'environnement (reflets du ciel sur vitres et carrosseries)
const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene(), envSky = new Sky(); envSky.scale.setScalar(1000); envScene.add(envSky);
const envGround = new THREE.Mesh(new THREE.CircleGeometry(900, 24).rotateX(-Math.PI/2), new THREE.MeshBasicMaterial({color:'#5d5b55'}));
envGround.position.y = -5; envScene.add(envGround);
let envRT = null, envSunY = 99;
function updateEnv(sd){
  if (Math.abs(sd.y - envSunY) < .03 && envRT) return;
  envSunY = sd.y;
  for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) envSky.material.uniforms[k].value = SU[k].value;
  envSky.material.uniforms.sunPosition.value.copy(sd);
  envGround.material.color.setScalar(.06 + .3*state.dayF);
  const rt = pmrem.fromScene(envScene, .04);
  if (envRT) envRT.dispose(); envRT = rt; scene.environment = rt.texture;
}

// post-traitement
let composer = null, bloom = null, aoPass = null;
const GradeShader = {
  uniforms:{tDiffuse:{value:null}, uVig:{value:.32}, uSat:{value:1.08}, uWarm:{value:0}},
  vertexShader:`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader:`uniform sampler2D tDiffuse; uniform float uVig; uniform float uSat; uniform float uWarm; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(.299, .587, .114)); c.rgb = mix(vec3(l), c.rgb, uSat);
      c.rgb = (c.rgb - .5) * 1.05 + .5;
      c.rgb += vec3(.03, .012, -.02) * uWarm;
      float d = distance(vUv, vec2(.5)); c.rgb *= 1.0 - uVig * smoothstep(.35, .85, d);
      gl_FragColor = c; }`,
};
let grade = null;
function applyQuality(){
  const q = QUALITY[state.quality];
  renderer.setPixelRatio(Math.min(devicePixelRatio, q.pr));
  renderer.shadowMap.enabled = !!q.shadows; sun.castShadow = !!q.shadows;
  if (q.shadows){ sun.shadow.mapSize.set(q.shadows, q.shadows); if (sun.shadow.map){ sun.shadow.map.dispose(); sun.shadow.map = null; } }
  scene.traverse(o => { if (o.material){ for (const m of [].concat(o.material)) m.needsUpdate = true; } });
  if (composer){ composer.dispose?.(); composer = null; }
  if (q.bloom){
    const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, {type:THREE.HalfFloatType, samples:q.msaa});
    composer = new EffectComposer(renderer, rt);
    composer.setPixelRatio(Math.min(devicePixelRatio, q.pr)); composer.setSize(innerWidth, innerHeight);
    composer.addPass(new RenderPass(scene, camera));
    // occlusion ambiante : ombres de contact dans les coins, au pied des murs, sous les voitures
    if (!isTouch){
    const ao = new GTAOPass(scene, camera, innerWidth, innerHeight);
    ao.updateGtaoMaterial({radius:2.2, distanceExponent:1.6, thickness:2.5, scale:1.15, samples: state.quality === 'ultra' ? 16 : 10});
    ao.updatePdMaterial({lumaPhi:10, depthPhi:2, normalPhi:3, radius:5, rings:2, samples: state.quality === 'ultra' ? 16 : 8});
    ao.blendIntensity = .95; composer.addPass(ao); aoPass = ao;
    }
    bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), .35, .55, .9); composer.addPass(bloom);
    composer.addPass(new OutputPass());
    grade = new ShaderPass(GradeShader); composer.addPass(grade);
  }
  scene.fog.density = isTouch ? .0009 : .00055;   // le brouillard cache le bord de la zone chargée
  $('#bQualL').textContent = q.name;
}
addEventListener('resize', () => {
  camera.aspect = innerWidth/innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight);
  if (composer) composer.setSize(innerWidth, innerHeight); resizeMap();
});

/* =========================== CONDUITE =========================== */
const keys = {};
addEventListener('keydown', e => {
  if (!state.running) return;
  if (e.target.closest?.('input,textarea')){ if (e.code === 'Escape') e.target.blur(); return; }
  if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault();
  if (e.repeat){ keys[e.code] = true; return; }
  keys[e.code] = true;
  switch (e.code){
    case 'KeyC': cycleCam(); break;
    case 'KeyR': state.radarOn = !state.radarOn; toast(state.radarOn ? 'Bips du radar activés' : 'Bips du radar désactivés'); break;
    case 'KeyL': state.lights = !(state.lights ?? state.dayF < .5); toast(state.lights ? 'Phares allumés' : 'Phares éteints'); break;
    case 'KeyN': cycleDay(); break;
    case 'KeyM': state.bigMap = !state.bigMap; resizeMap(); break;
    case 'KeyT': backToRoad(); break;
    case 'KeyG': cycleQuality(); break;
    case 'Comma': setBlink(state.blink === 1 ? 0 : 1); break;
    case 'Period': setBlink(state.blink === -1 ? 0 : -1); break;
    case 'Escape': if (!$('#ridePanel').hidden) togglePanel(false); else openMenu(); break;
    case 'KeyP': togglePanel(); break;
    case 'Enter': if (focusChat()) e.preventDefault(); break;
  }
});
addEventListener('keyup', e => { if (!e.target.closest?.('input,textarea')) keys[e.code] = false; });
for (const b of document.querySelectorAll('.tkey[data-k]')){
  const k = b.dataset.k;
  b.addEventListener('pointerdown', e => { e.preventDefault(); keys[k] = true; b.classList.add('on'); b.setPointerCapture(e.pointerId); });
  for (const ev of ['pointerup','pointercancel','pointerleave']) b.addEventListener(ev, () => { keys[k] = false; b.classList.remove('on'); });
}

/* ---- commandes tactiles réalistes ---- */
const TC = {steer:0, active:false, gas:false, brake:false, gear:1};
(() => {
  const pad = $('#wheelPad'), svg = $('#wheelSvg'); let id = null, a0 = 0, rot0 = 0, rot = 0;
  const ang = e => { const r = pad.getBoundingClientRect(); return Math.atan2(e.clientY - (r.top + r.height/2), e.clientX - (r.left + r.width/2)); };
  pad.addEventListener('pointerdown', e => { e.preventDefault(); id = e.pointerId; try { pad.setPointerCapture(id); } catch {} a0 = ang(e); rot0 = rot; TC.active = true; });
  pad.addEventListener('pointermove', e => {
    if (e.pointerId !== id) return;
    let d = ang(e) - a0; d = Math.atan2(Math.sin(d), Math.cos(d));
    rot = clamp(rot0 + d*180/Math.PI, -450, 450); a0 = ang(e); rot0 = rot;
    TC.steer = -rot/450;                     // tourner à gauche = valeur positive
  });
  const up = e => { if (e.pointerId === id){ id = null; TC.active = false; } };
  pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up);
  // le volant revient au centre tout seul quand on le lâche
  setInterval(() => { if (!TC.active){ rot *= .78; if (Math.abs(rot) < 2) rot = 0; TC.steer = -rot/450; } svg.style.transform = `rotate(${rot}deg)`; }, 30);
  const hold = (el, k) => {
    el.addEventListener('pointerdown', e => { e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch {} TC[k] = true; el.classList.add('on'); });
    for (const ev of ['pointerup', 'pointercancel']) el.addEventListener(ev, () => { TC[k] = false; el.classList.remove('on'); });
  };
  hold($('#pedGas'), 'gas'); hold($('#pedBrake'), 'brake');
  $('#gear').addEventListener('pointerdown', e => {
    e.preventDefault();
    if (Math.abs(player.v) > 1){ toast('⚠️ Arrête-toi avant de changer de vitesse'); return; }
    TC.gear = -TC.gear; $('#gD').classList.toggle('on', TC.gear > 0); $('#gR').classList.toggle('on', TC.gear < 0);
    toast(TC.gear > 0 ? 'D : marche avant' : 'R : marche arrière', 1200);
  });
  $('#blinkL').addEventListener('pointerdown', e => { e.preventDefault(); setBlink(state.blink === 1 ? 0 : 1); });
  $('#blinkR').addEventListener('pointerdown', e => { e.preventDefault(); setBlink(state.blink === -1 ? 0 : -1); });
})();
state.blink = 0; let blinkPeak = 0;
function setBlink(b){ state.blink = b; blinkPeak = 0; $('#blinkL').classList.toggle('on', b === 1); $('#blinkR').classList.toggle('on', b === -1); if (!b) $('#blinkHud').style.opacity = 0; else $('#blinkHud').dataset.dir = b > 0 ? 'l' : 'r'; }

function rectSamples(x, z, h, len, wid){
  const pts = [], c = Math.cos(h), s = Math.sin(h);
  const nl = Math.max(2, Math.ceil(len/.7)), nw = Math.max(1, Math.ceil(wid/.7));
  const add = (lx, lz) => pts.push(x + lx*c + lz*s, z - lx*s + lz*c);
  for (let k = 0; k <= nl; k++){ const lz = -len/2 + len*k/nl; add(-wid/2, lz); add(wid/2, lz); }
  for (let k = 1; k < nw; k++){ const lx = -wid/2 + wid*k/nw; add(lx, len/2); add(lx, -len/2); }
  return pts;
}
function corners(x, z, h, len, wid){
  const c = Math.cos(h), s = Math.sin(h), r = [];
  for (const [lx, lz] of [[-wid/2, -len/2], [wid/2, -len/2], [wid/2, len/2], [-wid/2, len/2]]) r.push(x + lx*c + lz*s, z - lx*s + lz*c);
  return r;
}
function satOverlap(A, B){
  for (const P of [A, B]) for (let i = 0; i < 4; i++){
    const j = (i + 1) % 4, ax = -(P[2*j+1] - P[2*i+1]), az = P[2*j] - P[2*i];
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
    for (let k = 0; k < 4; k++){ const pa = A[2*k]*ax + A[2*k+1]*az, pb = B[2*k]*ax + B[2*k+1]*az; a0 = Math.min(a0, pa); a1 = Math.max(a1, pa); b0 = Math.min(b0, pb); b1 = Math.max(b1, pb); }
    if (a1 < b0 || b1 < a0) return false;
  }
  return true;
}
function hitCar(x, z, h, len, wid){
  const me = corners(x, z, h, len, wid);
  for (const c of carObstacles()){
    if (Math.abs(c.x - x) > 16 || Math.abs(c.z - z) > 16) continue;
    if (satOverlap(me, corners(c.x, c.z, c.h, c.len, c.wid))) return c;
  }
  return null;
}
function collides(x, z, h, len, wid){
  const R = Math.hypot(len, wid)/2 + .1;
  const bs = nearby(x - R, z - R, x + R, z + R);
  if (bs.length){
    const pts = rectSamples(x, z, h, len, wid), c = Math.cos(h), s = Math.sin(h);
    for (const b of bs){
      for (let k = 0; k < pts.length; k += 2){
        const px = pts[k], pz = pts[k+1];
        if (px < b.minx || px > b.maxx || pz < b.minz || pz > b.maxz) continue;
        if (pointInPoly(px, pz, b.ring)) return true;
      }
      const r = b.ring;
      for (let k = 0; k < r.length; k += 2){ const dx = r[k] - x, dz = r[k+1] - z; if (Math.abs(dx*c - dz*s) < wid/2 && Math.abs(dx*s + dz*c) < len/2) return true; }
    }
  }
  return false;
}
function rayDist(ox, oz, dx, dz, maxD){
  let best = rayStatic(ox, oz, dx, dz, maxD);
  for (const c of carObstacles()){
    if (Math.abs(c.x - ox) > 14 || Math.abs(c.z - oz) > 14) continue;
    best = Math.min(best, raySegs(ox, oz, dx, dz, maxD, corners(c.x, c.z, c.h, c.len, c.wid)));
  }
  return best;
}

let shake = 0, lastScrape = 0;
function physics(dt){
  const sp = state.vehicle, P = player;
  const up = keys.ArrowUp || keys.KeyW, dn = keys.ArrowDown || keys.KeyS;
  const lf = keys.ArrowLeft || keys.KeyA, rt = keys.ArrowRight || keys.KeyD, hb = keys.Space;
  // clavier + pédales tactiles (avec le levier D/R)
  let thr = up, rev = false, brk = !!hb;
  if (dn){ if (P.v > .3) brk = true; else rev = true; }
  if (TC.gas){ if (TC.gear > 0){ if (P.v < -.3) brk = true; else thr = true; } else { if (P.v > .3) brk = true; else rev = true; } }
  if (TC.brake) brk = true;
  if (brk) P.v -= Math.sign(P.v)*Math.min(Math.abs(P.v), sp.brake*(hb ? 1.3 : 1)*dt);
  else if (thr) P.v += (P.v < 0 ? sp.brake : sp.accel*(1 - Math.max(0, P.v)/sp.maxV*.7))*dt;
  else if (rev) P.v -= sp.accel*.6*dt;
  else P.v -= Math.sign(P.v)*Math.min(Math.abs(P.v), (1.2 + Math.abs(P.v)*.06)*dt);
  P.v = clamp(P.v, -Math.min(8, sp.maxV*.4), sp.maxV);
  P.braking = brk && Math.abs(P.v) > .3;
  const touchSteer = TC.active || Math.abs(TC.steer) > .01;
  const target = touchSteer ? TC.steer : (lf ? 1 : 0) - (rt ? 1 : 0), maxS = sp.steer/(1 + Math.abs(P.v)/22);
  P.steer += (target*maxS - P.steer)*Math.min(1, dt*(target ? 5 : 8));
  const nh = P.h + P.v/sp.wb*Math.tan(P.steer)*dt;
  const dx = Math.sin(nh)*P.v*dt, dz = Math.cos(nh)*P.v*dt, L = sp.len, W = sp.wid;
  const blocked = (x, z, h) => collides(x, z, h, L, W) || hitCar(x, z, h, L, W);
  const inside = collides(P.x, P.z, P.h, L, W);
  const car = hitCar(P.x + dx, P.z + dz, nh, L, W);
  if (car){ rideEvent('bump', Math.abs(P.v)); if (Math.abs(P.v) > 2.5){ sfx.thud(Math.min(1, Math.abs(P.v)/20)); shake = Math.min(1, Math.abs(P.v)/15); } bumpCar(car); P.v = Math.abs(P.v) > 2 ? -P.v*.25 : 0; return; }
  if (inside || !blocked(P.x + dx, P.z + dz, nh)){ P.x += dx; P.z += dz; P.h = nh; }
  else if (!blocked(P.x + dx, P.z, nh)){ P.x += dx; P.h = nh; P.v *= Math.pow(.25, dt); scrape(); }
  else if (!blocked(P.x, P.z + dz, nh)){ P.z += dz; P.h = nh; P.v *= Math.pow(.25, dt); scrape(); }
  else { rideEvent('bump', Math.abs(P.v)); if (Math.abs(P.v) > 2.5){ sfx.thud(Math.min(1, Math.abs(P.v)/20)); shake = Math.min(1, Math.abs(P.v)/15); } P.v = Math.abs(P.v) > 2 ? -P.v*.25 : 0; }
}
function scrape(){ const t = performance.now(); if (t - lastScrape > 400 && Math.abs(player.v) > 4){ lastScrape = t; sfx.thud(.25); } }

function updateTrain(dt){
  const v = player.veh; if (!v.wagons.length) return;
  const fx = Math.sin(player.h), fz = Math.cos(player.h);
  let hx = player.x - fx*(state.vehicle.len/2 + .7), hz = player.z - fz*(state.vehicle.len/2 + .7), pfx = fx, pfz = fz;
  for (const w of v.wagons){
    let rx = w.R.x - hx, rz = w.R.z - hz, d = Math.hypot(rx, rz);
    if (d < 1e-4){ rx = -pfx; rz = -pfz; d = 1; }
    w.F.x = hx; w.F.z = hz; w.R.x = hx + rx/d*w.L; w.R.z = hz + rz/d*w.L;
    const wfx = (w.F.x - w.R.x)/w.L, wfz = (w.F.z - w.R.z)/w.L;
    w.g.position.set((w.F.x + w.R.x)/2, player.y, (w.F.z + w.R.z)/2); w.g.rotation.y = Math.atan2(wfx, wfz);
    for (const wh of w.wheels) wh.rotation.x += player.v*dt/wh.userData.r;
    hx = w.R.x - wfx*.7; hz = w.R.z - wfz*.7; pfx = wfx; pfz = wfz;
  }
}
function placeTrain(){
  const v = player.veh; if (!v.wagons.length) return;
  const fx = Math.sin(player.h), fz = Math.cos(player.h); let off = state.vehicle.len/2 + .7;
  for (const w of v.wagons){ w.F.x = player.x - fx*off; w.F.z = player.z - fz*off; off += w.L; w.R.x = player.x - fx*off; w.R.z = player.z - fz*off; off += .7; }
  updateTrain(0);
}
function nearestRoad(x, z, maxD = 400){
  let best = null, bd = maxD;
  for (const rd of roadNet.roads){
    if (!rd.drive || rd.w < 4.5) continue;
    const p = rd.pts;
    for (let i = 0; i + 3 < p.length; i += 2){
      const ax = p[i], az = p[i+1], ex = p[i+2] - ax, ez = p[i+3] - az, L2 = ex*ex + ez*ez; if (L2 < 1) continue;
      const u = clamp(((x - ax)*ex + (z - az)*ez)/L2, 0, 1), qx = ax + ex*u, qz = az + ez*u, d = Math.hypot(qx - x, qz - z);
      if (d < bd){ bd = d; const o = rd.oneway ? 0 : Math.min(rd.w/4, 1.9)*(state.driveLeft ? -1 : 1), L = Math.sqrt(L2);
        best = {x:qx - ez/L*o, z:qz + ex/L*o, h:Math.atan2(ex, ez)}; }
    }
  }
  return best;
}
// vraie limitation de vitesse de la rue (tag OSM maxspeed), sinon valeur habituelle selon le type de route
const DEF_LIMIT = {motorway:120, motorway_link:80, trunk:80, trunk_link:60, primary:50, secondary:50, tertiary:50, unclassified:50, residential:30, living_street:20, service:20, road:50, busway:50};
function parseLimit(v){ if (!v) return 0; const n = parseFloat(v); if (!isFinite(n)) return v === 'walk' ? 10 : 0; return /mph/.test(v) ? Math.round(n*1.609) : n; }
function speedLimitHere(){
  let best = null, bd = 1e9;
  for (const rd of roadNet.roads){
    if (!rd.drive) continue; const p = rd.pts;
    for (let i = 0; i + 3 < p.length; i += 2){
      const ax = p[i], az = p[i+1], ex = p[i+2] - ax, ez = p[i+3] - az, L2 = ex*ex + ez*ez; if (L2 < .5) continue;
      if (Math.max(Math.abs(ax - player.x), Math.abs(az - player.z)) > 400) continue;
      const u = clamp(((player.x - ax)*ex + (player.z - az)*ez)/L2, 0, 1), d = Math.hypot(ax + ex*u - player.x, az + ez*u - player.z);
      if (d < bd){ bd = d; best = rd; }
    }
  }
  if (!best || bd > best.w/2 + 3){ state.road = null; return state.limit = 0; }
  state.road = best;
  return state.limit = best.maxspeed || DEF_LIMIT[best.kind] || 50;
}
function freeSpot(x, z, h){
  const sp = state.vehicle;
  for (let r = 0; r < 60; r += 2) for (let a = 0; a < (r ? 12 : 1); a++){
    const px = x + Math.cos(a/12*Math.PI*2)*r, pz = z + Math.sin(a/12*Math.PI*2)*r;
    if (!collides(px, pz, h, sp.len, sp.wid) && !hitCar(px, pz, h, sp.len, sp.wid)) return [px, pz];
  }
  return [x, z];
}
function spawnAt(x, z, preferRoad = true){
  let h = player.h;
  if (preferRoad){ const r = nearestRoad(x, z, 150); if (r){ x = r.x; z = r.z; h = r.h; } }
  [x, z] = freeSpot(x, z, h);
  Object.assign(player, {x, z, h, v:0, steer:0, camH:h});
  if (photo.ready){ const gy = lowestAround(x, z); if (gy !== null) player.y = gy; }
  player.yRoad = player.y;
  placeTrain(); snapCamera();
}
// Sol lisse en mode photo : on mesure sous les 4 roues, au centre et un peu devant,
// on garde la surface la plus basse (la route, pas les voitures garées, bordures ou arbres pris dans la photo),
// puis on limite la pente et on lisse, pour rouler sans bosses.
function smoothGround(dt){
  const sp = state.vehicle, c = Math.cos(player.h), s = Math.sin(player.h), hl = sp.len*.42, hw = sp.wid*.42;
  let lo = null;
  for (const [lx, lz] of [[0, 0], [-hw, hl], [hw, hl], [-hw, -hl], [hw, -hl], [0, hl + 2]]){
    const h = groundAt(player.x + lx*c + lz*s, player.z - lx*s + lz*c, player.yRoad ?? player.y, true);
    if (typeof h === 'number' && (lo === null || h < lo)) lo = h;
  }
  if (lo === null) return false;
  if (player.yRoad === undefined || player.yRoad === null) player.yRoad = lo;
  const moved = Math.abs(player.v)*dt, up = .2*moved + .25*dt, down = Math.max(.3*moved + .5*dt, 4*dt);
  player.yRoad += clamp(lo - player.yRoad, -down, up);
  player.y += (player.yRoad - player.y)*Math.min(1, dt*8);
  return true;
}
function backToRoad(){ const r = nearestRoad(player.x, player.z, 800); if (r){ player.h = r.h; spawnAt(r.x, r.z, false); toast('🛣️ Retour sur la route'); } }

/* =========================== CAMÉRA =========================== */
const CAMS = ['🎥 Poursuite', '🎥 Vue du dessus', '🎥 Intérieur (volant)', '🎥 Hélico', '🎥 Cinéma'];
function cycleCam(){ state.camMode = (state.camMode + 1) % CAMS.length; toast(CAMS[state.camMode]); snapCamera(); }
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), tv = new THREE.Vector3(), tl = new THREE.Vector3();
/* ---- joystick pour regarder autour : le rond se déplace dans le carré, la vue revient 5 s après ---- */
const LOOK = {yaw:0, pitch:0, tyaw:0, tpitch:0, active:false, releasedAt:0, id:null};
(() => {
  const pad = $('#lookPad'), knob = $('#lookKnob'), R = 30;
  const setKnob = (x, y) => { knob.style.transform = `translate(${x}px, ${y}px)`; };
  const move = e => {
    const r = pad.getBoundingClientRect(); let dx = e.clientX - (r.left + r.width/2), dy = e.clientY - (r.top + r.height/2);
    const d = Math.hypot(dx, dy); if (d > R){ dx *= R/d; dy *= R/d; }
    setKnob(dx, dy);
    LOOK.tyaw = -dx/R*Math.PI;            // jusqu'à regarder derrière soi
    LOOK.tpitch = -dy/R*.55;              // vers le haut / vers le bas
  };
  pad.addEventListener('pointerdown', e => { e.preventDefault(); LOOK.id = e.pointerId; try { pad.setPointerCapture(e.pointerId); } catch {} LOOK.active = true; pad.classList.add('on'); move(e); });
  pad.addEventListener('pointermove', e => { if (LOOK.active && e.pointerId === LOOK.id) move(e); });
  const up = e => { if (e.pointerId !== LOOK.id) return; LOOK.active = false; LOOK.releasedAt = performance.now(); pad.classList.remove('on'); };
  pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up);
  LOOK.reset = () => { LOOK.tyaw = LOOK.tpitch = 0; setKnob(0, 0); };
})();
function updateLook(dt, now){
  if (!LOOK.active && (LOOK.tyaw || LOOK.tpitch) && now - LOOK.releasedAt > 5000) LOOK.reset();
  const k = Math.min(1, dt*(LOOK.active ? 10 : 3));
  LOOK.yaw += (LOOK.tyaw - LOOK.yaw)*k; LOOK.pitch += (LOOK.tpitch - LOOK.pitch)*k;
}
function camTarget(){
  const sp = state.vehicle, P = player, fx = Math.sin(P.camH + LOOK.yaw), fz = Math.cos(P.camH + LOOK.yaw), pu = LOOK.pitch;
  switch (state.camMode){
    case 0: if (sp.id === 'train') return [P.x - fx*20, Math.max(2, 9.5 - pu*8), P.z - fz*20, P.x + fx*8, 1.5 + pu*12, P.z + fz*8];
      { const d = sp.len*.9 + 6, hgt = 2.4 + sp.len*.2; return [P.x - fx*d, Math.max(.9, hgt - pu*3), P.z - fz*d, P.x + fx*4, 1.3 + pu*8, P.z + fz*4]; }
    case 1: return [P.x - fx*8, 70, P.z - fz*8, P.x, 0, P.z];
    case 2: if (P.veh?.cockpit){
      const e = P.veh.cockpit.eye, c = Math.cos(P.h), s = Math.sin(P.h), ex = P.x + e.x*c + e.z*s, ez = P.z - e.x*s + e.z*c, a = P.h + LOOK.yaw, f2x = Math.sin(a), f2z = Math.cos(a);
      return [ex, e.y, ez, ex + f2x*30 + (Math.sin(a + P.steer*.6) - f2x)*12, e.y - P.veh.cockpit.look + pu*30, ez + f2z*30 + (Math.cos(a + P.steer*.6) - f2z)*12];
    }
    { const hy = {bus:2.4, truck:2.6, fire:2.6, train:2.6, tractor:2.4, moto:1.75}[sp.id] ?? 1.22;
      const fwd = {moto:.1, train:-1, tractor:-.6}[sp.id] ?? sp.len*.04;
      return [P.x + fx*fwd, hy, P.z + fz*fwd, P.x + fx*30, hy - 1 + pu*30, P.z + fz*30]; }
    case 3: return [P.x - fx*40 + fz*25, 45, P.z - fz*40 - fx*25, P.x, 0, P.z];
    case 4: { const a = state.time*.15; return [P.x + Math.cos(a)*14, 2.2, P.z + Math.sin(a)*14, P.x, 1.1, P.z]; }
  }
}
function camTargetY(){ const t = camTarget(); t[1] += player.y; t[4] += player.y; return t; }
function snapCamera(){ const t = camTargetY(); camPos.set(t[0], t[1], t[2]); camLook.set(t[3], t[4], t[5]); }
function updateCamera(dt){
  let dh = player.h - player.camH; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
  player.camH += dh*Math.min(1, dt*(state.camMode === 2 ? 12 : 3.5));
  const t = camTargetY(), k = state.camMode === 2 ? 1 : 1 - Math.exp(-dt*6);
  camPos.lerp(tv.set(t[0], t[1], t[2]), k); camLook.lerp(tl.set(t[3], t[4], t[5]), state.camMode === 2 ? 1 : 1 - Math.exp(-dt*10));
  if (state.camMode === 0 || state.camMode === 4){
    const dx = camPos.x - player.x, dz = camPos.z - player.z, d = Math.hypot(dx, dz);
    if (d > .1){ const hit = rayStatic(player.x, player.z, dx/d, dz/d, d); if (hit < d){ const m = Math.max(1.5, hit - .6); camPos.x = player.x + dx/d*m; camPos.z = player.z + dz/d*m; camPos.y = Math.max(camPos.y, t[1] + (d - hit)*.4); } }
  }
  camera.position.copy(camPos);
  if (shake > 0){ camera.position.x += (Math.random() - .5)*shake*.6; camera.position.y += (Math.random() - .5)*shake*.4; shake = Math.max(0, shake - dt*3); }
  camera.lookAt(camLook);
  const sp = Math.abs(player.v), inside = state.camMode === 2 && player.veh?.cockpit;
  camera.fov = (inside ? 72 : 62) + Math.min(inside ? 8 : 14, sp*.25); camera.near = inside ? .04 : .3; camera.updateProjectionMatrix();
  if (player.veh?.cockpit){
    const ck = player.veh.cockpit; ck.g.visible = !!inside;
    if (ck.driver) ck.driver.root.visible = !inside;
    if (ck.driverSeat) ck.driverSeat.visible = !(inside && Math.abs(LOOK.yaw) > 1.2);
    if (ck.gear){ const gz = (isTouch ? TC.gear < 0 : player.v < -.3) ? -.004 : Math.abs(player.v) < .05 && !isTouch ? -.02 : .026; ck.gear.position.z += (gz - ck.gear.position.z)*.3; }
    for (const m of player.veh.hideInside || []) m.visible = !inside;
    document.body.classList.toggle('inside', !!inside);
    if (ck.wheel) ck.wheel.rotation.z = -player.steer*5.5;
    if (ck.bars) ck.bars.rotation.y = player.steer*1.1;
    ck.ig.localToWorld(cabLamp.position.copy(ck.lamp));
    cabLamp.intensity = state.night*(inside ? 2.4 : 1.4)*(state.vehicle.id === 'bus' ? 1.8 : 1)*(ck.lampK ?? 1);
    cabLamp.distance = state.vehicle.id === 'bus' ? 7 : 3.4;
    if (ck.glow) ck.glow.color.copy(ck.glow.userData.base).multiplyScalar(.35 + .65*state.night);
    ck.needle.rotation.z = -(-135 + 270*Math.min(1, Math.abs(player.v)*3.6/ck.maxKmh))*Math.PI/180;
  } else cabLamp.intensity = 0;
}

/* =========================== SON =========================== */
const sfx = {
  ctx:null,
  init(){
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = state.muted ? 0 : .7; this.master.connect(c.destination);
    this.eng = c.createOscillator(); this.eng.type = 'sawtooth'; this.eng2 = c.createOscillator(); this.eng2.type = 'square';
    this.engF = c.createBiquadFilter(); this.engF.type = 'lowpass'; this.engF.frequency.value = 500;
    this.engG = c.createGain(); this.engG.gain.value = 0; const g2 = c.createGain(); g2.gain.value = .3;
    this.eng.connect(this.engF); this.eng2.connect(g2); g2.connect(this.engF); this.engF.connect(this.engG); this.engG.connect(this.master);
    this.eng.start(); this.eng2.start();
    this.cont = c.createOscillator(); this.cont.frequency.value = 1150; this.contG = c.createGain(); this.contG.gain.value = 0;
    this.cont.connect(this.contG); this.contG.connect(this.master); this.cont.start();
    this.hornG = c.createGain(); this.hornG.gain.value = 0; this.hornG.connect(this.master);
    this.h1 = c.createOscillator(); this.h2 = c.createOscillator(); this.h1.type = this.h2.type = 'square';
    const hf = c.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 1800;
    this.h1.connect(hf); this.h2.connect(hf); hf.connect(this.hornG); this.h1.start(); this.h2.start();
    this.lfo = c.createOscillator(); this.lfo.frequency.value = 0; this.lfoG = c.createGain(); this.lfoG.gain.value = 0;
    this.lfo.connect(this.lfoG); this.lfoG.connect(this.h1.frequency); this.lfoG.connect(this.h2.frequency); this.lfo.start();
    // ambiance de ville (bruit filtré)
    const buf = c.createBuffer(1, c.sampleRate*3, c.sampleRate), d = buf.getChannelData(0); let last = 0;
    for (let i = 0; i < d.length; i++){ last = (last + .02*(Math.random()*2 - 1))/1.02; d[i] = last*3; }
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
    const af = c.createBiquadFilter(); af.type = 'lowpass'; af.frequency.value = 700;
    this.ambG = c.createGain(); this.ambG.gain.value = .05; src.connect(af); af.connect(this.ambG); this.ambG.connect(this.master); src.start();
  },
  setHornType(t){
    if (!this.ctx) return; const n = this.ctx.currentTime;
    if (t === 'siren'){ this.h1.frequency.setValueAtTime(760, n); this.h2.frequency.setValueAtTime(762, n); this.lfo.frequency.setValueAtTime(1.6, n); this.lfoG.gain.setValueAtTime(220, n); this.lfo.type = 'triangle'; }
    else { const f = t === 'train' ? [370, 466] : t === 'big' ? [220, 277] : [420, 525]; this.h1.frequency.setValueAtTime(f[0], n); this.h2.frequency.setValueAtTime(f[1], n); this.lfoG.gain.setValueAtTime(0, n); }
  },
  horn(on){ if (this.ctx) this.hornG.gain.setTargetAtTime(on ? .13 : 0, this.ctx.currentTime, .02); },
  engine(speed, base, on){
    if (!this.ctx) return; const n = this.ctx.currentTime, r = Math.abs(speed), f = base*(1 + (r % 14)/14*.9 + r/40);
    this.eng.frequency.setTargetAtTime(f, n, .05); this.eng2.frequency.setTargetAtTime(f/2, n, .05);
    this.engG.gain.setTargetAtTime(on ? .045 + Math.min(.06, r/300) : 0, n, .1);
    this.ambG.gain.setTargetAtTime(on ? .05 : 0, n, .3);
  },
  tone(freq, dur, vol = .22, type = 'sine'){
    if (!this.ctx) return; const c = this.ctx, n = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.frequency.value = freq; o.type = type;
    g.gain.setValueAtTime(0, n); g.gain.linearRampToValueAtTime(vol, n + .005); g.gain.setValueAtTime(vol, n + dur); g.gain.linearRampToValueAtTime(0, n + dur + .02);
    o.connect(g); g.connect(this.master); o.start(n); o.stop(n + dur + .05);
  },
  beep(f = 1150){ this.tone(f, .07); },
  honk(dist){ const v = .12*Math.max(0, 1 - dist/80); if (v > .005){ this.tone(392, .35, v, 'square'); this.tone(494, .35, v*.8, 'square'); } },
  continuous(on){ if (this.ctx) this.contG.gain.setTargetAtTime(on ? .18 : 0, this.ctx.currentTime, .01); },
  noise(k, f = 400, len = .25){
    if (!this.ctx) return; const c = this.ctx, n = c.currentTime;
    const buf = c.createBuffer(1, c.sampleRate*len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random()*2 - 1)*Math.pow(1 - i/d.length, 3);
    const s = c.createBufferSource(); s.buffer = buf; const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = f;
    const g = c.createGain(); g.gain.value = .9*k; s.connect(fl); fl.connect(g); g.connect(this.master); s.start(n);
  },
  thud(k){ this.noise(k, 400, .25); },
  rain(k){
    if (!this.ctx) return;
    if (!this.rainG){
      const c = this.ctx, buf = c.createBuffer(1, c.sampleRate*2, c.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random()*2 - 1;
      const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2400; f.Q.value = .6;
      this.rainG = c.createGain(); this.rainG.gain.value = 0; src.connect(f); f.connect(this.rainG); this.rainG.connect(this.master); src.start();
    }
    this.rainG.gain.setTargetAtTime(state.running ? k*.09 : 0, this.ctx.currentTime, .4);
  },
  splash(){ this.noise(1, 1600, 1.2); },
  mute(m){ if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : .7, this.ctx.currentTime, .05); },
};
setNpcHooks({honk: d => sfx.honk(d), ground: (x, z, ref) => photo.ready ? groundAt(x, z, ref) : null});
const CUR = {CH:'CHF', US:'$', CA:'$', GB:'£', JP:'¥', AU:'$', BR:'R$', AE:'AED', TR:'₺'};

/* =========================== RADAR =========================== */
const RMAX = 3; let nextBeep = 0;
const radarEls = ['f1','f2','f3','r1','r2','r3','sl','sr'].reduce((o, k) => (o[k] = document.getElementById(k), o), {});
function sensors(x, z, h, len, wid, rear){
  const c = Math.cos(h), s = Math.sin(h), sg = rear ? -1 : 1; let m = Infinity;
  for (const [lx, ang] of [[-(wid/2 - .15), .35], [0, 0], [wid/2 - .15, -.35]]){
    const lz = sg*len/2, ox = x + lx*c + lz*s, oz = z - lx*s + lz*c, a = ang*sg, dlx = Math.sin(a)*sg, dlz = Math.cos(a)*sg;
    m = Math.min(m, rayDist(ox, oz, dlx*c + dlz*s, -dlx*s + dlz*c, RMAX));
  }
  return m;
}
function sideSensor(x, z, h, wid, side){ const c = Math.cos(h), s = Math.sin(h), lx = side*wid/2; return rayDist(x + lx*c, z - lx*s, side*c, -side*s, RMAX); }
function radar(now){
  const sp = state.vehicle, P = player;
  const front = sensors(P.x, P.z, P.h, sp.len, sp.wid, false);
  const lw = player.veh.wagons.at(-1);
  const rear = lw ? sensors((lw.F.x + lw.R.x)/2, (lw.F.z + lw.R.z)/2, Math.atan2(lw.F.x - lw.R.x, lw.F.z - lw.R.z), lw.L, 2.1, true) : sensors(P.x, P.z, P.h, sp.len, sp.wid, true);
  const left = sideSensor(P.x, P.z, P.h, sp.wid, 1), right = sideSensor(P.x, P.z, P.h, sp.wid, -1);
  state.radarVals = {front, rear, left, right};
  const lvl = d => d < .5 ? 3 : d < 1.2 ? 2 : d < RMAX ? 1 : 0;
  const colr = d => d < .5 ? '#e5807a' : d < 1.2 ? '#e0a253' : d < RMAX ? '#d9c45a' : 'rgba(236,236,240,.14)';
  const fl = lvl(front), rl = lvl(rear);
  for (let k = 1; k <= 3; k++){
    radarEls['f' + k].setAttribute('stroke', state.radarOn && fl >= 4 - k ? colr(front) : 'rgba(236,236,240,.14)');
    radarEls['r' + k].setAttribute('stroke', state.radarOn && rl >= 4 - k ? colr(rear) : 'rgba(236,236,240,.14)');
  }
  radarEls.sl.setAttribute('stroke', state.radarOn ? colr(left) : 'rgba(236,236,240,.14)');
  radarEls.sr.setAttribute('stroke', state.radarOn ? colr(right) : 'rgba(236,236,240,.14)');
  const f = d => d < RMAX ? d.toFixed(1) + ' m' : '—';
  $('#radar').classList.toggle('off', !state.radarOn);
  $('#radar').classList.toggle('show', Math.min(front, rear, left, right) < RMAX);
  $('#radlbl').textContent = `Avant ${f(front)} · Arrière ${f(rear)}`;
  const d = Math.min(front, rear);
  if (!state.radarOn || d >= RMAX){ sfx.continuous(false); return; }
  if (d < .35){ sfx.continuous(true); return; }
  sfx.continuous(false);
  if (now >= nextBeep){ sfx.beep(front < rear ? 1250 : 1000); nextBeep = now + 70 + d*330; }
}

/* ---- écran central de la voiture : radar de recul, navigation, rue ---- */
function updateCarScreen(t){
  const ck = player.veh?.cockpit; if (!ck?.screen) return;
  const rv = state.radarVals, near = state.radarOn && rv && Math.min(rv.front, rv.rear, rv.left, rv.right) < RMAX;
  drawScreen(ck, {time:t.str.slice(0, 5), temp: W.real?.temp != null ? Math.round(W.real.temp) + ' °C' : '', radar: near ? rv : null, nav: rideNav(),
    street: state.road?.name || '', city: state.place.name.split(' – ')[0], limit: state.limit || 0, music: rideMusic(), speed: Math.round(Math.abs(player.v)*3.6)});
}

/* =========================== HEURE / CIEL =========================== */
const DAYMODES = ['Heure réelle', 'Toujours jour', 'Coucher de soleil', 'Toujours nuit'];
function cycleDay(){ state.dayMode = (state.dayMode + 1) % DAYMODES.length; $('#bDayL').textContent = DAYMODES[state.dayMode]; toast(DAYMODES[state.dayMode]); }
function cityTime(){
  try {
    const parts = new Intl.DateTimeFormat('fr-CH', {timeZone:state.place.tz, hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23', weekday:'long', day:'numeric', month:'long'}).formatToParts(new Date());
    const g = t => parts.find(p => p.type === t)?.value ?? '';
    return {h:+g('hour'), m:+g('minute'), s:+g('second'), str:`${g('hour')}:${g('minute')}:${g('second')}`, date:`${g('weekday')} ${g('day')} ${g('month')}`};
  } catch { const d = new Date(); return {h:d.getHours(), m:d.getMinutes(), s:d.getSeconds(), str:d.toLocaleTimeString('fr-CH'), date:''}; }
}
const sd = new THREE.Vector3(), cDay = new THREE.Color('#b9d0e6'), cDusk = new THREE.Color('#e0a47e'), cNight = new THREE.Color('#0b1222'), tmpC = new THREE.Color();
// position réelle du soleil (algorithme astronomique simplifié)
function solar(ms, lat, lon){
  const rad = Math.PI/180, d = ms/86400000 + 2440587.5 - 2451545.0;
  const g = (357.529 + .98560028*d)*rad, q = 280.459 + .98564736*d;
  const L = (q + 1.915*Math.sin(g) + .020*Math.sin(2*g))*rad, e = (23.439 - .00000036*d)*rad;
  const ra = Math.atan2(Math.cos(e)*Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e)*Math.sin(L));
  const gmst = ((18.697374558 + 24.06570982441908*d) % 24 + 24) % 24;
  const H = (gmst*15 + lon)*rad - ra, la = lat*rad;
  const el = Math.asin(Math.sin(la)*Math.sin(dec) + Math.cos(la)*Math.cos(dec)*Math.cos(H));
  const az = Math.atan2(-Math.sin(H), Math.cos(la)*Math.tan(dec) - Math.sin(la)*Math.cos(H));
  return {el, az};
}
function updateSky(){
  const t = cityTime();
  let {el, az} = solar(Date.now(), state.origin.lat, state.origin.lon);
  if (state.dayMode === 1){ el = .85; az = 2.6; } else if (state.dayMode === 2){ el = .035; az = 4.3; } else if (state.dayMode === 3){ el = -.6; az = 0; }
  state.dayF = clamp((Math.sin(el) + .05)/.3, 0, 1); state.night = 1 - clamp((Math.sin(el) + .12)/.17, 0, 1);
  U.uNight.value = state.night;
  sd.set(Math.sin(az)*Math.cos(el), Math.sin(el), -Math.cos(az)*Math.cos(el)).normalize();
  SU.sunPosition.value.copy(sd);
  SU.rayleigh.value = .6 + 1.8*(1 - state.dayF*.5); SU.turbidity.value = 3 + 6*(1 - state.dayF);
  // lumière : soleil le jour, lune la nuit
  const lightDir = sd.y > .05 ? sd : new THREE.Vector3(-sd.x, Math.max(.4, -sd.y), -sd.z).normalize();
  sun.position.set(player.x + lightDir.x*400, player.y + lightDir.y*400, player.z + lightDir.z*400); sun.target.position.set(player.x, player.y, player.z);
  const golden = 4*state.dayF*(1 - state.dayF);
  sun.intensity = sd.y > .05 ? .3 + 3.0*state.dayF : .35;
  sun.color.set(sd.y > .05 ? '#fff1dc' : '#9fb4ff').lerp(new THREE.Color('#ff9a52'), sd.y > .05 ? golden*.6 : 0);
  hemi.intensity = .12 + .45*state.dayF;
  renderer.toneMappingExposure = .62 + .1*state.night;
  tmpC.copy(cNight).lerp(cDay, state.dayF).lerp(cDusk, golden*.55);
  scene.fog.color.copy(tmpC);
  moon.position.copy(camera.position).addScaledVector(lightDir.clone().set(-sd.x, -sd.y, -sd.z).normalize(), 6000);
  moon.visible = sd.y < .1;
  sunGlow.position.copy(camera.position).addScaledVector(sd, 6000); sunGlow.visible = sd.y > -.04;
  sunGlow.material.opacity = clamp((sd.y + .04)/.1, 0, 1)*(.55 + .45*golden); sunGlow.material.color.set('#fff6e0').lerp(new THREE.Color('#ff9a4a'), golden*.7);
  clouds.material.uniforms.uSun.value.set('#ffffff').lerp(new THREE.Color('#ffb27a'), golden*.8);
  // météo : nuages, lumière voilée, brouillard
  const oc = clamp((W.cover - .45)/.55, 0, 1);
  clouds.material.uniforms.uCover.value = W.cover; clouds.material.uniforms.uDark.value = Math.max(W.rain, W.snow*.5, oc*.4);
  sun.intensity *= 1 - .72*oc; hemi.intensity += .18*oc*state.dayF;
  sunGlow.material.opacity *= 1 - oc;
  SU.turbidity.value += oc*9;
  const q = QUALITY[state.quality];
  scene.fog.density = (isTouch ? .0009 : .00055)*(1 + W.fog*9 + W.rain*1.8 + W.snow*2.5);
  scene.fog.color.lerp(tmpC.set(state.night > .5 ? '#151a22' : '#a7adb3'), Math.max(W.fog, oc*.6));
  if (grade){ grade.uniforms.uWarm.value = golden*(1 - oc); grade.uniforms.uSat.value = 1.08 - .2*oc; }
  if (bloom){ bloom.strength = .18 + .32*state.night; bloom.threshold = 1.0; bloom.radius = .35; }
  updateEnv(sd);
  return t;
}

/* =========================== MINI-CARTE =========================== */
const mm = $('#minimap'), mg = mm.getContext('2d');
function resizeMap(){ const s = state.bigMap ? Math.min(420, innerWidth - 40, innerHeight - 140) : (innerWidth < 700 ? 140 : 200); mm.width = mm.height = s; }
const MZ = () => state.bigMap ? .55 : .75;
function drawMap(pois){
  const W = mm.width, z = MZ();
  mg.setTransform(1, 0, 0, 1, 0, 0); mg.fillStyle = '#3d4636'; mg.fillRect(0, 0, W, W);
  mg.setTransform(z, 0, 0, z, W/2 - player.x*z, W/2 - player.z*z);
  for (const t of tiles.values()) if (t.canvas) mg.drawImage(t.canvas, t.i*T - T/2, t.j*T - T/2, T, T);
  mg.fillStyle = '#ffffff';
  for (const c of carObstacles()){ mg.fillRect(c.x - 2, c.z - 2, 4, 4); }
  mg.setTransform(1, 0, 0, 1, 0, 0);
  mg.font = `${state.bigMap ? 16 : 13}px system-ui`; mg.textAlign = 'center'; mg.textBaseline = 'middle';
  for (const [, , p] of pois || []){ if (p.prio < 2) continue; const x = W/2 + (p.x - player.x)*z, y = W/2 + (p.z - player.z)*z; if (x > 8 && y > 8 && x < W - 8 && y < W - 8){ mg.beginPath(); mg.arc(x, y, p.prio >= 3 ? 3.5 : 2.5, 0, 7); mg.fillStyle = p.prio >= 3 ? '#ececef' : '#a3a4ab'; mg.fill(); mg.lineWidth = 1; mg.strokeStyle = '#121315'; mg.stroke(); } }
  for (const m of rideMarkers()){
    let x = W/2 + (m.x - player.x)*z, y = W/2 + (m.z - player.z)*z; const out = x < 10 || y < 10 || x > W - 10 || y > W - 10;
    if (out){ const dx = x - W/2, dy = y - W/2, k = (W/2 - 10)/Math.max(Math.abs(dx), Math.abs(dy)); x = W/2 + dx*k; y = W/2 + dy*k; }
    mg.beginPath(); mg.arc(x, y, out ? 5 : 7, 0, 7); mg.fillStyle = m.color; mg.fill(); mg.lineWidth = 2; mg.strokeStyle = '#121315'; mg.stroke();
    if (!out){ mg.beginPath(); mg.arc(x, y, 11 + Math.sin(state.time*4)*2, 0, 7); mg.strokeStyle = m.color; mg.lineWidth = 1.5; mg.stroke(); }
  }
  mg.save(); mg.translate(W/2, W/2); mg.rotate(-player.h + Math.PI);
  mg.fillStyle = '#f2c230'; mg.strokeStyle = '#121315'; mg.lineWidth = 1.5;
  mg.beginPath(); mg.moveTo(0, -9); mg.lineTo(6, 7); mg.lineTo(0, 3); mg.lineTo(-6, 7); mg.closePath(); mg.fill(); mg.stroke(); mg.restore();
  mg.fillStyle = '#fff'; mg.font = 'bold 12px system-ui'; mg.fillText('N', W/2, 12);
}
mm.addEventListener('click', e => {
  const r = mm.getBoundingClientRect(), z = MZ();
  const px = (e.clientX - r.left)*mm.width/r.width, pz = (e.clientY - r.top)*mm.height/r.height;
  spawnAt(player.x + (px - mm.width/2)/z, player.z + (pz - mm.height/2)/z, true); toast('✨ Téléportation !');
});

/* =========================== BOUCLE =========================== */
let last = performance.now(), hudT = 0, tileT = 0, smokeT = 0, labelT = 0, waterT = 0, lastPois = [];
const smokes = [], smokeGeo = new THREE.SphereGeometry(.25, 10, 8);
function loop(now){
  requestAnimationFrame(loop);
  const dt = Math.min(.05, (now - last)/1000); last = now;
  state.time += dt; U.uTime.value = state.time;
  if (!state.running){ render(); return; }
  physics(dt);
  updatePhoto();
  if (photo.ready && !state.photoReady){ photo.readyAt = now; state.photoLostWarned = false; const h = lowestAround(player.x, player.z); if (typeof h === 'number') player.y = player.yRoad = h; snapCamera(); toast('📸 Vrais bâtiments en 3D chargés !', 3000); }
  state.photoReady = photo.ready;
  if (photo.ready){ if (smoothGround(dt)) state.photoHit = now; }
  else player.y = 0;
  // la ville dessinée n'est cachée que si le sol en photo est vraiment là sous la voiture
  const photoShown = photo.ready && now - (state.photoHit || 0) < 2500 && photo.tiles && photo.tiles.visibleTiles.size >= 1;
  setOsmVisible(!photoShown);
  if (!photoShown) player.y = 0;
  if (photo.ready && !photoShown && !state.photoLostWarned && now - photo.readyAt > 6000){ state.photoLostWarned = true; toast('📸 Les photos 3D ne s’affichent pas ici : je remets la ville dessinée.', 5000); }
  const v = player.veh, sp = state.vehicle;
  v.root.position.set(player.x, player.y, player.z); v.root.rotation.y = player.h;
  if (v.lean) v.root.rotation.z = -player.steer*Math.min(1, Math.abs(player.v)/15)*.6;
  for (const w of v.wheels){ w.rotation.x += player.v*dt/w.userData.r; if (w.userData.front) w.rotation.y = player.steer; }
  updateTrain(dt);
  const lightsOn = state.lights ?? state.dayF < .5;
  v.headMat.emissiveIntensity = lightsOn ? 4 : .3;
  v.tailMat.emissiveIntensity = player.braking ? 5 : (lightsOn ? 2 : .3);
  v.spot.intensity = lightsOn ? 220 : 0;
  const flashing = sp.horn === 'siren' && keys.KeyH;
  v.flash.forEach((m, k) => m.emissiveIntensity = flashing ? ((Math.floor(now/170) + k) % 2 ? 8 : .1) : .2);
  sfx.horn(!!keys.KeyH); sfx.engine(player.v, sp.eng, true);
  if (keys.KeyH && !state.hornWas) rideEvent('horn'); state.hornWas = !!keys.KeyH;
  if (state.blink){
    const on = Math.floor(now/400) % 2 === 0;
    if (on !== state.blinkOn){ state.blinkOn = on; sfx.tone(on ? 1900 : 1500, .015, .08, 'square'); $('#blinkHud').style.opacity = on ? 1 : .15; }
    // le clignotant s'arrête tout seul après le virage, comme dans une vraie voiture
    const s2 = player.steer*state.blink; blinkPeak = Math.max(blinkPeak, s2); if (blinkPeak > .25 && s2 < .05) setBlink(0);
  }
  if (v.smoke && (smokeT -= dt) < 0){
    smokeT = .16 - Math.min(.1, Math.abs(player.v)/100);
    const p = new THREE.Mesh(smokeGeo, new THREE.MeshStandardMaterial({color:'#efefef', transparent:true, opacity:.45, depthWrite:false, roughness:1}));
    v.smoke.getWorldPosition(p.position); p.position.y += .5; p.userData.life = 2.4; scene.add(p); smokes.push(p);
  }
  for (let k = smokes.length - 1; k >= 0; k--){
    const p = smokes[k]; p.userData.life -= dt; p.position.y += dt*1.6; p.position.x += dt*.4; p.scale.multiplyScalar(1 + dt*.45); p.visible = state.camMode !== 2;
    p.material.opacity = Math.max(0, p.userData.life/2.4*.45);
    if (p.userData.life <= 0){ scene.remove(p); p.material.dispose(); smokes.splice(k, 1); }
  }
  updateNpc(dt); updateWorld(dt); updateLandmarks(); updateLook(dt, now); updateRide(dt);
  updateWeather(dt, camera); sfx.rain(W.rain);
  if ((state.wxT = (state.wxT || 0) - dt) < 0){ state.wxT = .5; setWeatherLook(W.wet, W.snowAcc, state.dayF); }
  // suspension : la caisse plonge au freinage, se cabre en accélérant et penche dans les virages
  { const acc = (player.v - (player.vPrev ?? player.v))/Math.max(dt, .001), yr = Math.atan2(Math.sin(player.h - (player.hPrev ?? player.h)), Math.cos(player.h - (player.hPrev ?? player.h)))/Math.max(dt, .001);
    player.vPrev = player.v; player.hPrev = player.h;
    const k = Math.min(1, dt*5), big = ['bus', 'truck', 'fire'].includes(sp.id) ? 1.5 : 1;
    player.pitch = (player.pitch || 0) + (clamp(-acc*.0045*big, -.05, .05) - (player.pitch || 0))*k;
    player.roll = (player.roll || 0) + (clamp(player.v*yr*.0035*big, -.06, .06) - (player.roll || 0))*k;
    v.root.rotation.order = 'YXZ'; v.root.rotation.x = player.pitch; if (!v.lean) v.root.rotation.z = player.roll; }
  radar(now);
  updateCamera(dt);
  sky.position.copy(camera.position); stars.position.copy(camera.position);
  clouds.position.x = camera.position.x; clouds.position.z = camera.position.z; clouds.material.uniforms.uOff.value.set(camera.position.x, -camera.position.z);
  if ((tileT -= dt) < 0){
    tileT = .5; pumpTiles();
    if (state.waitSpawn && tiles.get(tileKey(0, 0))?.status === 'ready'){
      state.waitSpawn = false;
      if (Math.hypot(player.x, player.z) < 40 && Math.abs(player.v) < 1.5) spawnAt(player.x, player.z, true);
    }
    const ps = photoStatus();
    if (ps){ $('#loading').textContent = ps; $('#loading').style.opacity = 1; }
    else if ($('#loading').textContent !== 'Chargement des rues') $('#loading').textContent = 'Chargement des rues';
  }
  if ((labelT -= dt) < 0){ labelT = .4; lastPois = updateLabels(camera, player.y); }
  if ((waterT -= dt) < 0){ waterT = .25; if (inWater(player.x, player.z)){ sfx.splash(); toast('💦 Plouf ! Tu es tombé dans l’eau… retour sur la route !', 3000); backToRoad(); } }
  if ((hudT -= dt) < 0){
    hudT = .2;
    const t = updateSky();
    $('#clk').textContent = t.str;
    const myTz = Intl.DateTimeFormat().resolvedOptions().timeZone, mine = new Date().toLocaleTimeString('fr-CH', {hour:'2-digit', minute:'2-digit'});
    const wl = weatherLabel();
    $('#clkc').textContent = `${state.place.name.split(' – ')[0]} · ${t.date}` + (wl ? ` · ${wl}` : '') + (myTz !== state.place.tz ? ` · chez toi ${mine}` : '');
    $('#spd').textContent = Math.round(Math.abs(player.v)*3.6);
    const lim = speedLimitHere(); $('#limit').hidden = !lim; if (lim){ $('#limit').textContent = lim; $('#speedo').classList.toggle('fast', Math.abs(player.v)*3.6 > lim + 3); }
    const dbg = photo.active && !(photo.ready && photo.tiles.visibleTiles.size);
    $('#attrib').classList.toggle('dbg', dbg);
    $('#attrib').innerHTML = photo.active ? (dbg ? esc(photoDebug()) : attributions()) : '';
    $('#npcInfo').textContent = `${carObstacles().length} voitures · ${pedList().length} piétons`;
    updateCarScreen(t);
  }
  drawMap(lastPois);
  render();
}
/* ---- rétroviseurs : une caméra filme derrière la voiture ---- */
const RW = isTouch ? 256 : 400, RH = isTouch ? 96 : 140;
const rearRT = new THREE.WebGLRenderTarget(RW, RH, {samples: isTouch ? 0 : 2});
const rearCam = new THREE.PerspectiveCamera(50, RW/RH, .3, 700);
const mirrorTex = rearRT.texture; mirrorTex.wrapS = THREE.RepeatWrapping; mirrorTex.repeat.x = -1; mirrorTex.offset.x = 1;   // image inversée comme un vrai miroir
const mirrorMat = new THREE.MeshBasicMaterial({map:mirrorTex});
const ovScene = new THREE.Scene(), ovCam = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
const ovFrame = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({color:'#121315'}));
const ovView = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({map:mirrorTex}));
ovView.position.z = .5; ovScene.add(ovFrame, ovView);
let rearTick = 0;
function renderMirrors(){
  const ck = player.veh?.cockpit, inside = state.camMode === 2 && ck, overlay = state.camMode === 0 && state.running;
  if (!inside && !overlay) return;
  if (ck && ck.mirrors[0].material !== mirrorMat) for (const m of ck.mirrors) m.material = mirrorMat;
  if (rearTick++ % (isTouch ? 3 : 2) === 0){
    const fx = Math.sin(player.h), fz = Math.cos(player.h), sp = state.vehicle;
    const back = sp.id === 'train' ? sp.len/2 + 3*4.3 + 1 : sp.len/2 + .4, hy = player.y + (inside ? ck.eye.y + .15 : 1.5);
    rearCam.position.set(player.x - fx*back, hy, player.z - fz*back);
    rearCam.lookAt(player.x - fx*(back + 40), hy - .9, player.z - fz*(back + 40));
    const au = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
    if (ck) ck.g.visible = false;
    renderer.setRenderTarget(rearRT); renderer.render(scene, rearCam); renderer.setRenderTarget(null);
    if (ck) ck.g.visible = !!inside;
    renderer.shadowMap.autoUpdate = au;
  }
  if (overlay){
    // rétroviseur en haut de l'écran en vue de derrière
    const W = innerWidth, H = innerHeight, narrow = W < 600, w = Math.min(narrow ? 150 : isTouch ? 200 : 300, W*.34), h = w*RH/RW;
    const top = isTouch ? (narrow ? 176 : 64) : 16;
    ovCam.right = W; ovCam.top = H; ovCam.updateProjectionMatrix();
    ovView.scale.set(w, h, 1); ovView.position.set(W/2, H - top - h/2, .5);
    ovFrame.scale.set(w + 6, h + 6, 1); ovFrame.position.set(W/2, H - top - h/2, 0);
    renderer.autoClear = false; renderer.clearDepth(); renderer.render(ovScene, ovCam); renderer.autoClear = true;
  }
}
function render(){ if (composer) composer.render(); else renderer.render(scene, camera); if (state.running) renderMirrors(); }

/* =========================== MENU =========================== */
let selPlace = CITIES[0], selVeh = VEHICLES[0];
const CITY_CC = {geneve:'CH', zurich:'CH', lausanne:'CH', berne:'CH', lisbonne:'PT', porto:'PT', newyork:'US', losangeles:'US', sanfran:'US',
  montreal:'CA', paris:'FR', monaco:'MC', londres:'GB', rome:'IT', madrid:'ES', barcelone:'ES', berlin:'DE', amsterdam:'NL', istanbul:'TR',
  dubai:'AE', tokyo:'JP', sydney:'AU', rio:'BR'};
const QUAL_TXT = {low:'Pour téléphone ou ancien ordinateur', med:'Ombres, reflets et halos', ultra:'Tout au maximum, plus de passants'};
const esc = t => String(t).replace(/[&<>"]/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;'}[c]));
function renderMenu(){
  $('#cities').innerHTML = CITIES.map((c, k) => `<button class="opt ${selPlace === c ? 'sel' : ''}" data-c="${k}"><span class="row"><span class="nm">${c.name}</span><span class="cc">${CITY_CC[c.id] || ''}</span></span><span class="ds">${c.ds}</span></button>`).join('');
  $('#vehicles').innerHTML = VEHICLES.map(v => `<button class="opt ${selVeh.id === v.id ? 'sel' : ''}" data-v="${v.id}"><span class="nm">${v.name}</span><span class="spec">${Math.round(v.maxV*3.6)} km/h · ${String(v.len).replace('.', ',')} m</span></button>`).join('');
  $('#quals').innerHTML = Object.entries(QUALITY).map(([k, q]) => `<button class="opt ${state.quality === k ? 'sel' : ''}" data-q="${k}"><span class="nm">${q.name}</span><span class="ds">${QUAL_TXT[k]}</span></button>`).join('');
  // plaque de rue et barre de départ
  const known = CITIES.includes(selPlace), city = selPlace.name.split(' – ')[0];
  $('#plateCity').textContent = known ? city : selPlace.name;
  $('#plateStreet').textContent = known ? selPlace.ds : 'Point choisi';
  $('#plateCc').textContent = CITY_CC[selPlace.id] || '';
  $('#startSum').innerHTML = `Départ <b>${esc(known ? city + ', ' + selPlace.ds : selPlace.name)}</b> · ${esc(selVeh.name)}`;
}
$('#cities').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (!b) return; selPlace = CITIES[+b.dataset.c]; document.querySelectorAll('#results button').forEach(x => x.classList.remove('sel')); renderMenu(); });
$('#vehicles').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; selVeh = VEHICLES.find(v => v.id === b.dataset.v); renderMenu(); });
$('#quals').addEventListener('click', e => { const b = e.target.closest('[data-q]'); if (!b) return; state.quality = b.dataset.q; renderMenu(); });
function cycleQuality(){ const k = Object.keys(QUALITY); state.quality = k[(k.indexOf(state.quality) + 1) % k.length]; applyQuality(); toast('Qualité : ' + QUALITY[state.quality].name); }

function guessTz(lat, lon){
  let best = null, bd = 1e9;
  for (const c of CITIES){ const d = Math.hypot(c.lat - lat, (c.lon - lon)*Math.cos(lat*Math.PI/180)); if (d < bd){ bd = d; best = c; } }
  if (bd < 7) return best;
  const off = Math.round(lon/15); return {tz: off === 0 ? 'UTC' : `Etc/GMT${off > 0 ? '-' : '+'}${Math.abs(off)}`, id:'custom'};
}
let lastCity = CITIES[0];
function cityOf(p){ return CITIES.includes(p) ? p : lastCity; }
async function geocode(q){
  const c = cityOf(selPlace), cname = c.name.split(' – ')[0];
  const tries = [];
  if (!/,/.test(q) && !q.toLowerCase().includes(cname.toLowerCase())) tries.push(q + ', ' + cname);
  tries.push(q);
  const vb = `&viewbox=${c.lon - .4},${c.lat + .3},${c.lon + .4},${c.lat - .3}`;
  for (const t of tries){
    try {
      const r = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=fr' + vb + '&q=' + encodeURIComponent(t));
      const js = await r.json();
      if (js.length) return js.map(it => ({lat:+it.lat, lon:+it.lon, name:it.name || it.display_name.split(',')[0], label:it.display_name}));
    } catch {}
  }
  try { // deuxième moteur de recherche
    const r = await fetch(`https://photon.komoot.io/api/?limit=6&lang=fr&lat=${c.lat}&lon=${c.lon}&q=` + encodeURIComponent(q));
    const js = await r.json();
    return (js.features || []).map(f => { const p = f.properties; return {lat:f.geometry.coordinates[1], lon:f.geometry.coordinates[0], name:p.name || p.street || q,
      label:[p.name, p.housenumber && p.street ? p.street + ' ' + p.housenumber : p.street, p.postcode, p.city, p.country].filter(Boolean).join(', ')}; });
  } catch { return null; }
}
function choosePoint(lat, lon, name){
  const near = guessTz(lat, lon);
  selPlace = {id: near.id || 'custom', key:'custom' + lat + lon, name, flag:'📍', lat, lon, tz: near.tz, left: near.left};
  document.querySelectorAll('#cities .opt').forEach(x => x.classList.remove('sel')); renderMenu();
}
async function search(){
  const q = $('#q').value.trim(); if (!q) return;
  const R = $('#results'); R.innerHTML = '<div class="msg">Recherche…</div>';
  const res = await geocode(q);
  if (res === null){ R.innerHTML = '<div class="msg">La recherche ne répond pas. Vérifie internet, ou choisis l’endroit sur la carte</div>'; return; }
  if (!res.length){ R.innerHTML = '<div class="msg">Aucun résultat. Vérifie l’orthographe, ou choisis l’endroit sur la carte</div>'; return; }
  R.innerHTML = '';
  for (const it of res){
    const b = document.createElement('button'); b.textContent = it.label;
    b.onclick = () => { R.querySelectorAll('button').forEach(x => x.classList.remove('sel')); b.classList.add('sel'); choosePoint(it.lat, it.lon, it.name); };
    R.appendChild(b);
  }
}
// carte pour choisir où apparaître
let lmap = null, lmarker = null, mapPick = null, mapFromGame = false;
function loadLeaflet(){
  if (window.L) return Promise.resolve();
  return new Promise((ok, ko) => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = './lib/leaflet/leaflet.css'; document.head.appendChild(css);
    const sc = document.createElement('script'); sc.src = './lib/leaflet/leaflet.js'; sc.onload = ok; sc.onerror = ko; document.head.appendChild(sc);
  });
}
async function openMap(fromGame){
  mapFromGame = fromGame;
  $('#mapModal').hidden = false; $('#mapGo').disabled = true; $('#mapInfo').textContent = 'Touche la carte à l’endroit voulu';
  try { await loadLeaflet(); } catch { $('#mapInfo').textContent = 'La carte ne se charge pas (internet ?).'; return; }
  let c = cityOf(selPlace), center = [c.lat, c.lon], zoom = 15;
  if (fromGame && state.place){ const [la, lo] = toLatLonPlayer(); center = [la, lo]; zoom = 16; }
  else if (!CITIES.includes(selPlace)){ center = [selPlace.lat, selPlace.lon]; zoom = 17; }
  if (!lmap){
    lmap = L.map('lmap', {zoomControl:true}).setView(center, zoom);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom:19, attribution:'© OpenStreetMap'}).addTo(lmap);
    L.Icon.Default.imagePath = './lib/leaflet/images/';
    lmap.on('click', e => {
      mapPick = e.latlng;
      if (lmarker) lmarker.setLatLng(e.latlng); else lmarker = L.marker(e.latlng).addTo(lmap);
      $('#mapGo').disabled = false; $('#mapInfo').textContent = `${e.latlng.lat.toFixed(5)}, ${e.latlng.lng.toFixed(5)}`;
    });
  } else { lmap.setView(center, zoom); }
  setTimeout(() => lmap.invalidateSize(), 50);
}
function toLatLonPlayer(){ return [state.origin.lat - player.z/state.mLat, state.origin.lon + player.x/state.mLon]; }
$('#mapBtn').onclick = () => openMap(false);
$('#bMap').onclick = () => { openMap(true); };
$('#mapClose').onclick = () => { $('#mapModal').hidden = true; };
$('#mapGo').onclick = () => {
  if (!mapPick) return;
  $('#mapModal').hidden = true;
  choosePoint(mapPick.lat, mapPick.lng, 'Point choisi');
  if (mapFromGame){ start(); }
  else { $('#results').innerHTML = '<div class="msg">Point choisi sur la carte</div>'; }
};
$('#qbtn').onclick = search;
$('#q').addEventListener('keydown', e => { if (e.key === 'Enter') search(); });

async function start(){
  sfx.init(); if (sfx.ctx?.state === 'suspended') sfx.ctx.resume();
  worldMaterials();
  const samePlace = state.place === selPlace && tiles.size;
  state.vehicle = selVeh;
  $('#menu').hidden = true; $('#hud').hidden = false; $('#touch').hidden = !isTouch;
  applyQuality(); resizeMap();
  sfx.setHornType(selVeh.horn);
  $('#vehname').textContent = selVeh.name;
  if (player.veh){ scene.remove(player.veh.root); for (const w of player.veh.wagons) scene.remove(w.g); }
  if (samePlace){ player.veh = buildVehicle(selVeh); spawnAt(player.x, player.z, true); rideVehicle(player.veh, false); state.running = true; return; }
  lastCity = CITIES.includes(selPlace) ? selPlace : lastCity;
  state.running = false; state.gen++; state.warned = false; state.waitSpawn = false;
  const myGen = state.gen;
  clearNpc(); clearWorld(); stopPhoto(); state.photoReady = false; setOsmVisible(true);
  state.place = selPlace; state.driveLeft = !!selPlace.left;
  state.origin = {lat:selPlace.lat, lon:selPlace.lon};
  state.mLat = 111320; state.mLon = 111320*Math.cos(selPlace.lat*Math.PI/180);
  fetchWeather(selPlace.lat, selPlace.lon);
  Object.assign(player, {x:0, z:0, h:0, v:0, steer:0, camH:0});
  player.veh = buildVehicle(selVeh);
  rideVehicle(player.veh, true);
  startWorld();
  $('#overlay').hidden = false;
  $('#ovtxt').textContent = `${selPlace.flag} Téléchargement de ${selPlace.name}…`;
  $('#ovsub').textContent = 'Les vraies rues, maisons, écoles, parcs et arbres arrivent depuis OpenStreetMap (quelques secondes)';
  // vraies photos 3D (si activé et clé fournie) : lancées tout de suite, en même temps que la carte
  const token = ($('#ionToken').value || '').trim();
  let photoErr = null, photoOK = false;
  if ($('#photoOn').checked && token){
    $('#ovsub').textContent = 'Vérification de ta clé Cesium…';
    photoErr = await checkToken(token);
    if (!photoErr){ saveToken(token); startPhoto(token, selPlace.lat, selPlace.lon, camera, renderer); photoOK = true; }
  }
  $('#ovsub').textContent = photoOK ? '📸 Les vrais bâtiments en photo et les rues arrivent… (quelques secondes)' : 'Les vraies rues, maisons, écoles, parcs et arbres arrivent depuis OpenStreetMap (quelques secondes)';
  // le premier kilomètre autour de toi est chargé avant de rouler (le reste arrive ensuite en arrière-plan)
  $('#ovbar').hidden = false; $('#ovbar i').style.width = '4%';
  const pre = await preloadArea(1, (n, tot) => {
    if (state.gen !== myGen) return;
    $('#ovbar i').style.width = Math.max(4, n/tot*100) + '%';
    $('#ovsub').textContent = `Le premier kilomètre autour de toi : ${n} sur ${tot} quartiers prêts${photoOK ? ' · photos 3D en route' : ''}`;
  });
  $('#ovbar').hidden = true;
  if (state.gen !== myGen) return;
  const slow = !pre.center;
  updateSky();
  if (slow || tiles.get(tileKey(0, 0))?.status !== 'ready'){ state.waitSpawn = true; spawnAt(0, 0, false); setTimeout(() => toast('⏳ Le serveur de cartes est lent : les rues arrivent, tu peux déjà rouler.', 5000), 3700); }
  else spawnAt(0, 0, true);
  if (photoErr) setTimeout(() => toast('📸 ' + photoErr + ' Je continue sans les photos.', 9000), 3700);
  else if (photoOK) setTimeout(() => toast('📸 Les vrais bâtiments en photo 3D arrivent…', 4000), 3700);
  $('#overlay').hidden = true;
  state.running = true;
  state.camMode = player.veh.cockpit && !['train', 'tractor'].includes(selVeh.id) ? 2 : 0; snapCamera();
  toast(`Bienvenue à <b>${selPlace.name}</b> ! ${selVeh.icon} Bonne balade 🚦`, 3500);
  pumpTiles(); loadCityWater();
  clearTimeout(state.helpT); $('#help').style.display = ''; state.helpT = setTimeout(() => $('#help').style.display = 'none', 20000);
}
function openMenu(){
  state.running = false; Object.keys(keys).forEach(k => keys[k] = false); sfx.engine(0, 50, false); sfx.horn(false); sfx.continuous(false); rideStop(); togglePanel(false);
  $('#menu').hidden = false; $('#hud').hidden = true; renderMenu();
}
$('#go').onclick = start;
$('#bMenu').onclick = openMenu;
$('#bCam').onclick = cycleCam;
$('#bDay').onclick = cycleDay;
$('#bQual').onclick = cycleQuality;
$('#bSnd').onclick = () => { state.muted = !state.muted; sfx.mute(state.muted); $('#bSndL').textContent = state.muted ? 'Muet' : 'Son'; $('#bSnd').classList.toggle('on', state.muted); };
$('#bWx').onclick = () => { const m = cycleWeather(); $('#bWxL').textContent = m; toast(m); };
$('#bNames').onclick = () => { state.showLabels = !state.showLabels; $('#bNames').classList.toggle('on', state.showLabels); toast(state.showLabels ? 'Noms des lieux affichés' : 'Noms des lieux cachés'); };

renderMenu();
$('#ionToken').value = savedToken(); $('#photoOn').checked = !!savedToken();
$('#checkTok').onclick = async () => {
  const t = $('#ionToken').value.trim(), m = $('#tokMsg');
  if (!t){ m.style.color = '#e5807a'; m.textContent = 'Colle d’abord ta clé dans la case'; return; }
  m.style.color = '#a3a4ab'; m.textContent = 'Vérification…';
  const err = await checkToken(t);
  if (err){ m.style.color = '#e5807a'; m.textContent = err; }
  else { saveToken(t); $('#photoOn').checked = true; m.style.color = '#7fc99a'; m.textContent = 'Clé valide, photos 3D activées'; }
};
$('#forgetToken').onclick = () => { saveToken(''); $('#ionToken').value = ''; $('#photoOn').checked = false; };
camera.position.set(0, 60, 120); camera.lookAt(0, 0, 0);
applyQuality();
requestAnimationFrame(loop);
initRide({sfx, cityTime, weather: weatherLabel, nearestRoad, speedLimit: () => state.limit || 0, currency: () => CUR[CITY_CC[state.place?.id] || state.place?.cc] || '€'});
window.__game = {state, player, tiles, keys, roadNet, photo, groundAt, camera}; Object.defineProperty(window, '__npc', {get: () => carObstacles()});
