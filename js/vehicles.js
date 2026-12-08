// Modèles 3D des véhicules (joueur et PNJ)
import * as THREE from 'three';
import { scene } from './core.js?v=28';
import { getTextures } from './textures.js?v=28';
import { buildInterior, buildMoto } from './interior.js?v=28';
let blobMat = null;
function blob(parent, len, wid){
  blobMat ??= new THREE.MeshBasicMaterial({map:getTextures().blob, transparent:true, depthWrite:false, opacity:.7, polygonOffset:true, polygonOffsetFactor:-6, polygonOffsetUnits:-6});
  const m = new THREE.Mesh(new THREE.PlaneGeometry(wid*1.7, len*1.2), blobMat); m.rotation.x = -Math.PI/2; m.position.y = .03; m.renderOrder = 1; parent.add(m); return m;
}

export const VEHICLES = [
  {id:'train',  name:'Petit train',      icon:'🚂', ds:'Loco + 3 wagons, 50 km/h', len:4.6, wid:2.1, maxV:14, accel:2.6, brake:7,  wb:2.8, steer:.62, eng:55,  horn:'train'},
  {id:'car',    name:'Voiture',          icon:'🚗', ds:'Polyvalente, 160 km/h',    len:4.5, wid:1.85,maxV:45, accel:7,   brake:12, wb:2.7, steer:.6,  eng:70},
  {id:'sport',  name:'Voiture de sport', icon:'🏎️', ds:'Ultra rapide, 270 km/h',   len:4.5, wid:1.95,maxV:75, accel:12,  brake:16, wb:2.6, steer:.55, eng:95},
  {id:'limo',   name:'Limousine',        icon:'🚘', ds:'Très longue, 150 km/h',    len:7.6, wid:2.0, maxV:42, accel:5,   brake:10, wb:5.2, steer:.5,  eng:60},
  {id:'taxi',   name:'Taxi',             icon:'🚕', ds:'Jaune comme à New York',   len:4.7, wid:1.85,maxV:45, accel:7,   brake:12, wb:2.8, steer:.6,  eng:70},
  {id:'police', name:'Police',           icon:'🚓', ds:'Avec sirène (H)',          len:4.8, wid:1.88,maxV:55, accel:9,   brake:14, wb:2.8, steer:.6,  eng:80,  horn:'siren'},
  {id:'bus',    name:'Bus',              icon:'🚌', ds:'12 mètres, 90 km/h',        len:12,  wid:2.55,maxV:25, accel:2.5, brake:7,  wb:6.5, steer:.62, eng:40,  horn:'big'},
  {id:'truck',  name:'Camion',           icon:'🚚', ds:'Gros porteur, 100 km/h',   len:9.5, wid:2.5, maxV:28, accel:3,   brake:7,  wb:5.5, steer:.6,  eng:38,  horn:'big'},
  {id:'fire',   name:'Pompiers',         icon:'🚒', ds:'Grande échelle + sirène',  len:10,  wid:2.5, maxV:32, accel:3.5, brake:8,  wb:5.6, steer:.6,  eng:42,  horn:'siren'},
  {id:'moto',   name:'Moto',             icon:'🏍️', ds:'Se faufile partout',       len:2.1, wid:.8,  maxV:70, accel:13,  brake:14, wb:1.4, steer:.7,  eng:110},
  {id:'tractor',name:'Tracteur',         icon:'🚜', ds:'Lent mais rigolo',         len:3.8, wid:2.2, maxV:11, accel:3,   brake:8,  wb:2.3, steer:.65, eng:35},
];

/* -------- matériaux -------- */
const paintCache = new Map(), stdCache = new Map();
export function paint(c){
  let m = paintCache.get(c);
  if (!m){ m = new THREE.MeshPhysicalMaterial({color:c, metalness:.55, roughness:.32, clearcoat:1, clearcoatRoughness:.06, envMapIntensity:1.2}); paintCache.set(c, m); }
  return m;
}
const S = c => { let m = stdCache.get(c); if (!m){ m = new THREE.MeshStandardMaterial({color:c, roughness:.7}); stdCache.set(c, m); } return m; };
const GLASS = new THREE.MeshPhysicalMaterial({color:'#0e1720', metalness:.3, roughness:.04, envMapIntensity:1.8, clearcoat:1});
// vitres du joueur : transparentes, on voit le conducteur et les passagers depuis dehors
const PGLASS = new THREE.MeshPhysicalMaterial({color:'#1c2a36', metalness:.2, roughness:.03, envMapIntensity:1.6, clearcoat:1, transparent:true, opacity:.4, depthWrite:false});
const CHROME = new THREE.MeshStandardMaterial({color:'#e4e8ec', metalness:1, roughness:.18});
const TYRE = new THREE.MeshStandardMaterial({color:'#151515', roughness:.9});
const RIM = new THREE.MeshStandardMaterial({color:'#b8bec6', metalness:.9, roughness:.25});
const DARK = new THREE.MeshStandardMaterial({color:'#1b1d20', roughness:.6});
// feux partagés des PNJ
export const NPC_HEAD = new THREE.MeshStandardMaterial({color:'#fffbe8', emissive:'#fff1c4', emissiveIntensity:.2});
export const NPC_TAIL = new THREE.MeshStandardMaterial({color:'#5a0000', emissive:'#ff1a1a', emissiveIntensity:.3});

function box(parent, w, h, l, mat, x = 0, y = 0, z = 0){
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), typeof mat === 'string' ? S(mat) : mat);
  m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m;
}
const geoCache = new Map();
function wheel(parent, r, w, x, z, front){
  const g = new THREE.Group(); g.rotation.order = 'YXZ'; g.position.set(x, r, z);
  const k = r.toFixed(2) + w.toFixed(2);
  let G = geoCache.get(k);
  if (!G){
    const t = new THREE.CylinderGeometry(r, r, w, 22); t.rotateZ(Math.PI/2);
    const h = new THREE.CylinderGeometry(r*.62, r*.62, w*1.04, 16); h.rotateZ(Math.PI/2);
    const s = new THREE.BoxGeometry(w*1.06, r*1.15, r*.16);
    const s2 = s.clone(); s2.rotateX(Math.PI/2);
    G = {t, h, s, s2}; for (const q of Object.values(G)) q.userData.shared = true; geoCache.set(k, G);
  }
  const tm = new THREE.Mesh(G.t, TYRE); tm.castShadow = true; g.add(tm);
  g.add(new THREE.Mesh(G.h, RIM), new THREE.Mesh(G.s, CHROME), new THREE.Mesh(G.s2, CHROME));
  g.userData = {r, front}; parent.add(g); return g;
}
function lightsOn(v, parent, wid, len, y, hw = .36, shared = false){
  const hl = shared ? NPC_HEAD : new THREE.MeshStandardMaterial({color:'#fffbe8', emissive:'#fff1c4', emissiveIntensity:.3});
  const tl = shared ? NPC_TAIL : new THREE.MeshStandardMaterial({color:'#5a0000', emissive:'#ff1a1a', emissiveIntensity:.3});
  for (const s of [-1, 1]){
    box(parent, hw, .14, .08, hl, s*(wid/2 - hw/2 - .1), y, len/2 - .02);
    box(parent, hw, .14, .08, tl, s*(wid/2 - hw/2 - .1), y, -len/2 + .02);
  }
  v.headMat = hl; v.tailMat = tl;
}
// carrosserie sculptée par profil latéral extrudé
function profileBody(parent, o){
  const {len:L, wid:W, color} = o, cl = o.clear ?? .3, belt = o.belt ?? 1.0, roof = o.roof ?? 1.45;
  const hood = o.hood ?? 1.1, trunk = o.trunk ?? .9, ws = o.ws ?? .75, rw = o.rw ?? .6;
  const sh = new THREE.Shape();
  sh.moveTo(L/2, cl + .1);
  sh.lineTo(L/2, belt - .22); sh.quadraticCurveTo(L/2, belt - .05, L/2 - .3, belt - .02);
  sh.lineTo(L/2 - hood, belt);
  if (o.open){ const ny = Math.max(cl + .06, .22); sh.lineTo(L/2 - hood, ny); sh.lineTo(-L/2 + trunk, ny); }   // creux de l'habitacle
  sh.lineTo(-L/2 + trunk, belt);
  sh.lineTo(-L/2 + .15, belt - .04); sh.quadraticCurveTo(-L/2, belt - .08, -L/2, belt - .3);
  sh.lineTo(-L/2, cl + .1); sh.quadraticCurveTo(-L/2, cl, -L/2 + .2, cl);
  sh.lineTo(L/2 - .2, cl); sh.quadraticCurveTo(L/2, cl, L/2, cl + .1);
  const g = new THREE.ExtrudeGeometry(sh, {depth:W - .12, bevelEnabled:true, bevelThickness:.06, bevelSize:.06, bevelSegments:3, curveSegments:6});
  g.rotateY(-Math.PI/2); g.translate((W - .12)/2, 0, 0);
  const body = new THREE.Mesh(g, paint(color)); body.castShadow = true; body.receiveShadow = true; parent.add(body);
  // habitacle vitré
  const c = new THREE.Shape(), f = L/2 - hood, r0 = -L/2 + trunk;
  c.moveTo(f + .02, belt); c.lineTo(f - ws, roof); c.lineTo(r0 + rw, roof); c.lineTo(r0, belt); c.lineTo(f + .02, belt);
  const cw = W*.86;
  const cg = new THREE.ExtrudeGeometry(c, {depth:cw, bevelEnabled:true, bevelThickness:.04, bevelSize:.04, bevelSegments:2});
  cg.rotateY(-Math.PI/2); cg.translate(cw/2, 0, 0);
  const cab = new THREE.Mesh(cg, o.open ? PGLASS : GLASS); cab.castShadow = !o.open; parent.add(cab);
  if (o.open) for (const sd of [-1, 1]) box(parent, .07, belt - cl - .1, f - r0 + .02, paint(color), sd*(W/2 - .03), (belt + cl + .1)/2, (f + r0)/2);   // flancs des portières
  const rg = new THREE.BoxGeometry(cw*.98, .06, (f - ws) - (r0 + rw) + .1); rg.translate(0, roof + .04, ((f - ws) + (r0 + rw))/2);
  const rm = new THREE.Mesh(rg, paint(o.roofColor || color)); rm.castShadow = true; parent.add(rm);
  box(parent, W*.98, .12, .12, CHROME, 0, cl + .35, L/2 + .02);      // pare-chocs
  box(parent, W*.98, .12, .12, DARK, 0, cl + .3, -L/2 - .02);
  box(parent, W*.5, .2, .04, DARK, 0, belt - .25, L/2 + .02);         // calandre
  for (const s of [-1, 1]) box(parent, .14, .1, .22, paint(color), s*(W/2 + .02), belt + .02, f - .2); // rétros
  // détails : montants entre les vitres, baguette chromée, passages de roue, poignées, plaques, grille
  const mz = ((f - ws) + (r0 + rw))/2;
  for (const sd of [-1, 1]){
    box(parent, .05, roof - belt, .1, paint(o.roofColor || color), sd*cw/2, (belt + roof)/2, mz);                 // montant central
    box(parent, .02, .025, (f - r0) - .1, CHROME, sd*(cw/2 + .02), belt + .03, (f + r0)/2);                        // baguette chromée
    for (const z of [mz + .35, mz - .55]) box(parent, .03, .035, .16, CHROME, sd*(W/2 - .02), belt - .12, z);      // poignées
    const r = o.r ?? .34, wz = L/2 - r*2.2;
    for (const z of [wz, -wz]){
      const arch = new THREE.Mesh(archGeo(r), DARK); arch.position.set(sd*(W/2 - .03), r, z); parent.add(arch);
    }
  }
  plate(parent, 0, cl + .2, L/2 + .09); plate(parent, 0, belt - .38, -L/2 - .09, true);
  for (let k = 0; k < 3; k++) box(parent, W*.46, .018, .02, CHROME, 0, belt - .32 + k*.06, L/2 + .045);           // barres de calandre
  return {f, ws, belt, roof, wid:W, len:L, color, r0, rw, cl, cw, open:!!o.open, hide: o.open ? [cab, rm] : [body, cab, rm]};
}
const archCache = new Map();
function archGeo(r){
  let g = archCache.get(r);
  if (!g){ g = new THREE.TorusGeometry(r + .07, .055, 6, 14, Math.PI); g.rotateY(Math.PI/2); g.userData.shared = true; archCache.set(r, g); }
  return g;
}
let plateMat = null;
function plate(parent, x, y, z, rear){
  if (!plateMat){
    const c = document.createElement('canvas'); c.width = 256; c.height = 56; const g = c.getContext('2d');
    g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, 256, 56); g.strokeStyle = '#222'; g.lineWidth = 3; g.strokeRect(3, 3, 250, 50);
    g.fillStyle = '#1b1b1b'; g.font = 'bold 34px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('GE 482 157', 128, 30);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    plateMat = new THREE.MeshStandardMaterial({map:t, roughness:.4});
  }
  const m = box(parent, .52, .11, .015, plateMat, x, y, z); if (rear) m.rotation.y = Math.PI; return m;
}
function carWheels(v, g, o){
  const r = o.r ?? .34, wz = o.wz ?? o.len/2 - r*2.2, wx = o.wid/2 - .14;
  for (const s of [-1, 1]) v.wheels.push(wheel(g, r, .26, s*wx, wz, true), wheel(g, r, .26, s*wx, -wz + (o.rearOff ?? 0), false));
}
function addSpot(v, len){
  const sp = new THREE.SpotLight('#fff1d0', 0, 90, .5, .45, 1.1);
  sp.position.set(0, 1.0, len/2); sp.target.position.set(0, 0, len/2 + 25);
  v.root.add(sp, sp.target); v.spot = sp;
}

export function buildVehicle(spec){
  const v = {spec, root:new THREE.Group(), wheels:[], wagons:[], flash:[]};
  const g = v.root;
  switch (spec.id){
    case 'car': v.prof = profileBody(g, {len:4.5, wid:1.85, color:'#1f5fbf', open:true}); carWheels(v, g, {len:4.5, wid:1.85}); lightsOn(v, g, 1.85, 4.5, .85); break;
    case 'sport':
      v.prof = profileBody(g, {len:4.5, wid:1.95, color:'#d4141c', clear:.18, belt:.78, roof:1.15, hood:1.5, trunk:.7, ws:.95, rw:.9, open:true});
      box(g, 1.9, .06, .35, DARK, 0, 1.05, -2.0); box(g, .08, .26, .08, DARK, -.7, .9, -2.0); box(g, .08, .26, .08, DARK, .7, .9, -2.0);
      carWheels(v, g, {len:4.5, wid:1.95, r:.34}); lightsOn(v, g, 1.95, 4.5, .62, .4); break;
    case 'limo': v.prof = profileBody(g, {len:7.6, wid:2.0, color:'#0c0d10', hood:1.4, trunk:1.1, belt:1.02, roof:1.5, open:true});
      box(g, 2.04, .04, 7.0, CHROME, 0, .7, 0); carWheels(v, g, {len:7.6, wid:2.0, wz:2.75}); lightsOn(v, g, 2.0, 7.6, .85); break;
    case 'taxi': v.prof = profileBody(g, {len:4.7, wid:1.85, color:'#f5c211', open:true});
      box(g, .7, .22, .3, new THREE.MeshStandardMaterial({color:'#fff', emissive:'#ffe680', emissiveIntensity:.8}), 0, 1.6, -.25);
      box(g, 1.88, .1, 2.4, DARK, 0, .75, -.1); carWheels(v, g, {len:4.7, wid:1.85}); lightsOn(v, g, 1.85, 4.7, .85); break;
    case 'police': v.prof = profileBody(g, {len:4.8, wid:1.88, color:'#f4f6f8', open:true});
      box(g, 1.92, .32, 2.6, paint('#1c3aa6'), 0, .72, -.1);
      for (const [x, c] of [[-.35, '#ff2020'], [.35, '#2050ff']]){ const m = new THREE.MeshStandardMaterial({color:c, emissive:c, emissiveIntensity:.2}); box(g, .55, .14, .3, m, x, 1.58, -.25); v.flash.push(m); }
      carWheels(v, g, {len:4.8, wid:1.88}); lightsOn(v, g, 1.88, 4.8, .85); break;
    case 'bus': buildBus(v, g, '#d8322a', 12, 2.55, false, true); break;
    case 'truck': {
      const W = 2.5;
      openCab(v, g, paint('#1f6fc8'), W, .5, 2.82, 2.55, 4.75, 1.98, 1.75);
      box(g, W, 3.0, 6.8, S('#eeeeee'), 0, .7 + 1.5, -.9); box(g, W + .02, .5, 6.6, paint('#ff8c1a'), 0, 2.2, -.9);
      box(g, W, .3, 9.4, DARK, 0, .55, 0); lightsOn(v, g, W, 9.5, .9, .4);
      for (const s of [-1, 1]) v.wheels.push(wheel(g, .52, .36, s*(W/2 - .18), 3.4, true), wheel(g, .52, .36, s*(W/2 - .18), -2.6, false), wheel(g, .52, .36, s*(W/2 - .18), -3.8, false));
      break; }
    case 'fire': {
      const W = 2.5;
      openCab(v, g, paint('#c8141c'), W, .5, 2.88, 2.42, 4.9, 2.05, 1.8);
      box(g, W + .01, .16, 2.46, S('#f2f2f2'), 0, 1.25, 3.66);
      box(g, W, 2.0, 7.2, paint('#b8121a'), 0, .6 + 1.0, -1.2); box(g, W + .02, .18, 7.2, CHROME, 0, 1.3, -1.2);
      const lad = box(g, 1.0, .25, 8.5, CHROME, 0, 2.85, -.4); lad.rotation.x = -.04;
      for (let z = -4.2; z < 3.8; z += .6) box(g, 1.0, .06, .06, RIM, 0, 3.0, z);
      lightsOn(v, g, W, 10, .9, .4);
      for (const [x, c] of [[-.6, '#ff2020'], [.6, '#2050ff']]){ const m = new THREE.MeshStandardMaterial({color:c, emissive:c, emissiveIntensity:.2}); box(g, .5, .2, .3, m, x, 2.98, 4.4); v.flash.push(m); }
      for (const s of [-1, 1]) v.wheels.push(wheel(g, .55, .36, s*(W/2 - .18), 3.5, true), wheel(g, .55, .36, s*(W/2 - .18), -2.8, false), wheel(g, .55, .36, s*(W/2 - .18), -4.0, false));
      break; }
    case 'moto': {
      box(g, .32, .4, 1.3, DARK, 0, .72, 0); box(g, .42, .34, .75, paint('#ff6a00'), 0, .98, .25);
      box(g, .5, .6, .38, S('#2b3f7a'), 0, 1.38, -.15);
      const head = new THREE.Mesh(new THREE.SphereGeometry(.2, 16, 12), paint('#f5c211')); head.position.set(0, 1.9, -.05); head.castShadow = true; g.add(head);
      (v.hideInside ??= []).push(box(g, .7, .05, .05, CHROME, 0, 1.25, .55)); lightsOn(v, g, .35, 2.1, .95, .15);
      v.hideInside.push(g.children[g.children.indexOf(head) - 1], head);
      v.wheels.push(wheel(g, .33, .14, 0, .75, true), wheel(g, .33, .16, 0, -.7, false)); v.lean = true;
      v.seats = [{x:0, y:1.13, z:-.62, rot:0, moto:true}]; break; }
    case 'tractor': {
      box(g, 1.3, .9, 2.4, paint('#2f8f3a'), 0, 1.0, .6); box(g, 1.5, 1.3, 1.3, PGLASS, 0, 2.05, -.75).castShadow = false;
      box(g, 1.6, .08, 1.4, paint('#2f8f3a'), 0, 2.75, -.75); box(g, .14, .9, .14, DARK, .4, 1.9, 1.3);
      lightsOn(v, g, 1.3, 3.8, 1.2, .25);
      for (const s of [-1, 1]) v.wheels.push(wheel(g, .45, .32, s*.85, 1.25, true), wheel(g, .82, .5, s*.9, -.9, false));
      break; }
    case 'train': {
      box(g, 2.0, 1.4, 3.2, paint('#d62828'), 0, 1.1, .6);
      const boiler = new THREE.Mesh(new THREE.CylinderGeometry(.75, .75, 2.6, 24), paint('#1d3557')); boiler.rotation.x = Math.PI/2; boiler.position.set(0, 1.75, 1.0); boiler.castShadow = true; g.add(boiler);
      const chim = new THREE.Mesh(new THREE.CylinderGeometry(.22, .32, .9, 16), DARK); chim.position.set(0, 2.7, 1.8); g.add(chim);
      box(g, 2.0, 1.2, 1.5, paint('#f4a261'), 0, 2.1, -1.2); box(g, 2.1, .1, 1.7, paint('#d62828'), 0, 2.75, -1.2);
      box(g, 2.0, .55, 1.4, GLASS, 0, 2.25, -1.2); box(g, 2.1, .3, .3, CHROME, 0, .55, 2.3);
      lightsOn(v, g, 2.0, 4.6, 1.0, .3);
      for (const s of [-1, 1]) v.wheels.push(wheel(g, .42, .25, s*.95, 1.6, true), wheel(g, .42, .25, s*.95, -1.4, false));
      v.smoke = chim;
      for (const c of ['#2a9d8f', '#e9c46a', '#8338ec']){
        const w = new THREE.Group(), L = 3.6;
        box(w, 2.0, .7, L, paint(c), 0, .75, 0); box(w, 2.1, .1, L + .2, S('#fefae0'), 0, 2.55, 0);
        for (const sx of [-.95, .95]) for (const sz of [-L/2 + .1, L/2 - .1]) box(w, .08, 1.5, .08, S('#fefae0'), sx, 1.8, sz);
        for (let b = -1; b <= 1; b += 2) box(w, 1.8, .5, .3, S('#6b4f3a'), 0, 1.25, b*.8);
        box(w, .2, .2, .6, DARK, 0, .5, L/2 + .3);
        const wh = []; for (const s of [-1, 1]) for (const z of [-1.1, 1.1]) wh.push(wheel(w, .36, .22, s*.95, z, false));
        scene.add(w); v.wagons.push({g:w, L, F:{x:0, z:0}, R:{x:0, z:0}, wheels:wh});
        for (const b of [-1, 1]) for (const x of [-.5, .5]) (v.seats ??= []).push({x, y:1.5, z:b*.8 + .05, rot:0, wagon:v.wagons.length - 1});
      }
      break; }
  }
  addSpot(v, spec.len);
  blob(g, spec.len, spec.wid);
  buildCockpit(v, spec);
  scene.add(g);
  return v;
}
// cabine creuse (camion, pompiers) : parois peintes et grandes vitres, on voit le chauffeur depuis dehors
function openCab(v, g, pm, W, y0, y1, z0, z1, belt, wsB){
  const t = .06, zm = (z0 + z1)/2, Lz = z1 - z0;
  for (const sd of [-1, 1]){
    const x = sd*(W/2 - t/2);
    box(g, t, belt - y0, Lz, pm, x, (belt + y0)/2, zm);
    box(g, t, y1 - belt, .16, pm, x, (belt + y1)/2, z0 + .08);
    box(g, t, y1 - belt, .09, pm, x, (belt + y1)/2, z1 - .045);
    box(g, t, .1, Lz, pm, x, y1 - .05, zm);
    const gl = box(g, .03, y1 - belt - .1, Lz - .25, PGLASS, sd*(W/2 - .015), (belt + y1 - .1)/2, (z0 + .16 + z1 - .09)/2); gl.castShadow = false;
    // portière : joints, poignée, marchepieds
    for (const z of [z0 + .55, z1 - .12]) box(g, t + .012, belt - y0 - .35, .014, DARK, x, (belt + y0 + .35)/2, z);
    box(g, t + .03, .035, .16, CHROME, x + sd*.01, belt - .25, z0 + .75);
    for (const y of [y0 + .1, y0 + .45]) box(g, .2, .04, .45, CHROME, sd*(W/2 - .06), y, z1 - .45);
    // grand rétroviseur sur son bras
    box(g, .3, .03, .03, CHROME, sd*(W/2 + .12), belt + .15, z1 - .08);
    box(g, .07, .44, .22, DARK, sd*(W/2 + .27), belt + .12, z1 - .08);
  }
  box(g, W, y1 - y0, t, pm, 0, (y0 + y1)/2, z0 + t/2);
  box(g, W, t, Lz, pm, 0, y1 - t/2, zm);
  box(g, W - .02, t, Lz, DARK, 0, y0 + t/2, zm);
  box(g, W, wsB - y0, t, pm, 0, (y0 + wsB)/2, z1 - t/2);
  box(g, W, .12, t, pm, 0, y1 - .06, z1 - t/2);
  // calandre chromée
  box(g, W*.72, .55, .03, DARK, 0, y0 + .75, z1 + .005);
  for (let k = 0; k < 5; k++) box(g, W*.7, .025, .035, CHROME, 0, y0 + .53 + k*.11, z1 + .01);
  const ws = box(g, W - .12, y1 - .12 - wsB, .04, PGLASS, 0, (wsB + y1 - .12)/2, z1 - .02); ws.castShadow = false;
  (v.hideInside ??= []).push(ws);
}
export const BUS_DOORS = L => [[L/2 - 1.05, 1.25], [0, 1.35]];
function buildBus(v, g, color, L, W, shared = false, open = false){
  if (!open){
    box(g, W, 2.55, L, paint(color), 0, .35 + 1.28, 0);
    box(g, W + .03, 1.0, L - 1.8, GLASS, 0, 2.15, -.3);
    box(g, W + .04, .16, L, S('#f2f2f2'), 0, 1.38, 0);
  } else {
    // caisse creuse : on voit les passagers par les vitres, les portes s'ouvrent pour de vrai
    const pm = paint(color), ds = isLeft() ? 1 : -1, doors = BUS_DOORS(L);
    const gap = (z0, z1, sd) => { const out = []; let a = z0; if (sd === ds) for (const [dz, w] of [...doors].sort((p, q) => p[0] - q[0])){ out.push([a, dz - w/2]); a = dz + w/2; } out.push([a, z1]); return out; };
    for (const sd of [-1, 1]){
      for (const [a, b] of gap(-L/2, L/2, sd)){
        if (b - a < .02) continue;
        box(g, .06, 1.3, b - a, pm, sd*(W/2 - .03), 1.0, (a + b)/2);
        box(g, .07, .16, b - a, S('#f2f2f2'), sd*(W/2 - .025), 1.38, (a + b)/2);
        const gl = box(g, .03, 1.0, b - a, PGLASS, sd*(W/2 - .015), 2.15, (a + b)/2); gl.castShadow = false;
      }
      for (let z = -L/2 + .2; z < L/2 - .4; z += 1.3) if (!(sd === ds && doors.some(([dz, w]) => Math.abs(z - dz) < w/2 + .05))) box(g, .07, 1.0, .08, DARK, sd*(W/2 - .03), 2.15, z);
      box(g, .06, .26, L, pm, sd*(W/2 - .03), 2.78, 0);
    }
    box(g, W, .06, L, pm, 0, 2.88, 0); box(g, W, .06, L, DARK, 0, .36, 0);
    box(g, W, 1.03, .06, pm, 0, .865, L/2 - .03); box(g, W, .28, .06, pm, 0, 2.76, L/2 - .03);
    box(g, W, 2.55, .06, pm, 0, 1.63, -L/2 + .03);
  }
  (v.hideInside ??= []).push(box(g, W - .1, 1.25, .06, open ? PGLASS : GLASS, 0, 2.0, L/2));
  box(g, W*.92, .32, L*.55, S('#c9c9c9'), 0, 3.06, -.6);
  lightsOn(v, g, W, L, .9, .4, shared);
  for (const s of [-1, 1]) v.wheels.push(wheel(g, .5, .32, s*(W/2 - .18), L/2 - 2.4, true), wheel(g, .5, .32, s*(W/2 - .18), -L/2 + 2.8, false));
}

/* -------- voitures des habitants -------- */
const NPC_COLORS = ['#f2f2f2', '#f2f2f2', '#111214', '#111214', '#8d939a', '#5e646b', '#1f3e73', '#7a1414', '#2d4a3a', '#c9c1b0', '#3a2f2a', '#b8b8b8', '#0f2a4a', '#9a2b1d'];
export function buildNpcCar(kind, rnd){
  const v = {root:new THREE.Group(), wheels:[], flash:[]}, g = v.root;
  const c = NPC_COLORS[Math.floor(rnd()*NPC_COLORS.length)];
  let len = 4.4, wid = 1.82;
  switch (kind){
    case 'hatch': len = 3.9; profileBody(g, {len, wid:1.75, color:c, hood:.95, trunk:.25, ws:.7, rw:.35, roof:1.5}); wid = 1.75; break;
    case 'suv': len = 4.7; wid = 1.95; profileBody(g, {len, wid, color:c, clear:.42, belt:1.2, roof:1.8, hood:1.15, trunk:.35, ws:.65, rw:.3}); break;
    case 'van': len = 5.2; wid = 2.0; profileBody(g, {len, wid, color: rnd() < .6 ? '#f2f2f2' : c, clear:.35, belt:1.15, roof:2.3, hood:.8, trunk:.1, ws:.9, rw:.05}); break;
    case 'taxi': len = 4.7; profileBody(g, {len, wid, color:'#f5c211'}); box(g, .6, .2, .28, NPC_HEAD, 0, 1.58, -.25); break;
    case 'bus': len = 12; wid = 2.55; buildBus(v, g, ['#d8322a', '#1d6fb8', '#2f8f4e', '#f1b01b'][Math.floor(rnd()*4)], 12, 2.55, true); break;
    default: profileBody(g, {len, wid, color:c});
  }
  if (kind !== 'bus'){ carWheels(v, g, {len, wid, r: kind === 'suv' ? .38 : .33}); lightsOn(v, g, wid, len, .85, .34, true); }
  v.len = len; v.wid = wid;
  blob(g, len, wid);
  scene.add(g);
  return v;
}

/* -------- intérieur : tableau de bord, volant qui tourne, compteur -------- */
function beam(parent, a, b, th, mat){
  const d = new THREE.Vector3().subVectors(b, a), L = d.length();
  const m = new THREE.Mesh(new THREE.BoxGeometry(th, L, th), mat);
  m.position.copy(a).add(b).multiplyScalar(.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  parent.add(m); return m;
}
function dialTexture(maxKmh){
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  const gr = g.createRadialGradient(128, 128, 10, 128, 128, 128); gr.addColorStop(0, '#1b2430'); gr.addColorStop(1, '#05070a');
  g.fillStyle = gr; g.beginPath(); g.arc(128, 128, 126, 0, 7); g.fill();
  g.strokeStyle = '#c9d6e6'; g.lineWidth = 4; g.beginPath(); g.arc(128, 128, 120, 0, 7); g.stroke();
  g.fillStyle = '#e8f1ff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 22px sans-serif';
  const step = maxKmh > 200 ? 40 : 20;
  for (let k = 0; k <= maxKmh; k += step/2){
    const a = (-225 + 270*k/maxKmh)*Math.PI/180, big = k % step === 0;
    g.strokeStyle = k > maxKmh*.8 ? '#ff4d4d' : '#c9d6e6'; g.lineWidth = big ? 4 : 2;
    g.beginPath(); g.moveTo(128 + Math.cos(a)*(big ? 96 : 104), 128 + Math.sin(a)*(big ? 96 : 104)); g.lineTo(128 + Math.cos(a)*116, 128 + Math.sin(a)*116); g.stroke();
    if (big) g.fillText(k, 128 + Math.cos(a)*74, 128 + Math.sin(a)*74);
  }
  g.font = '16px sans-serif'; g.fillStyle = '#8fa3bd'; g.fillText('km/h', 128, 178);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const COCKPITS = {
  bus:   {eyeZ:5.0, eyeY:2.3, dashTop:2.06, dashZ1:5.9, roofY:3.0, wheelR:.24, look:1.7},
  truck: {eyeZ:3.85, eyeY:2.45, dashTop:2.21, dashZ1:4.62, roofY:2.75, wheelR:.22, belt:1.98, cabZ0:2.6, look:1.8, mir:[1.52, 2.1, 4.555]},
  fire:  {eyeZ:4.0, eyeY:2.5, dashTop:2.26, dashZ1:4.8, roofY:2.81, wheelR:.22, belt:2.05, cabZ0:2.47, look:1.8, mir:[1.52, 2.17, 4.705]},
  tractor:{eyeZ:-.75, eyeY:2.35, dashTop:2.0, dashZ1:-.15, roofY:2.7, wheelR:.2, center:true, belt:1.75, look:1.6},
  train: {eyeZ:-1.3, eyeY:2.45, dashTop:2.08, dashZ1:-.5, roofY:2.7, wheelR:0, center:true, belt:1.9, look:1.5},
};
function buildCockpit(v, spec){
  if (spec.id === 'moto'){
    const g = new THREE.Group(); g.visible = false; v.root.add(g);
    const m = buildMoto(v, g, '#ff6a00');
    v.cockpit = {g, ig:g, wheel:null, needle:m.needle, bars:m.bars, mirrors:m.mirrors, screen:m.screen, eye:new THREE.Vector3(0, 1.66, -.12), maxKmh:260, look:2.6, lamp:new THREE.Vector3(0, 1.75, .1), lampK:.12};
    return;
  }
  let c = COCKPITS[spec.id];
  if (v.prof){ const p = v.prof; c = {eyeZ:p.f - p.ws - .5, eyeY:p.belt + (p.roof - p.belt)*.55, dashTop:p.belt + .06, dashZ1:p.f - .05, roofY:p.roof - .02, wheelR:.19}; }
  if (!c) return;
  const W = spec.wid, side = c.center ? 0 : (W/2 - .5)*(isLeft() ? -1 : 1);
  // g : ce qu'on ne voit que du siège ; ig : l'habitacle, visible aussi depuis dehors à travers les vitres
  const open = !!v.prof || ['bus', 'tractor', 'truck', 'fire'].includes(spec.id);
  const g = new THREE.Group(); g.visible = false; v.root.add(g);
  const ig = open ? new THREE.Group() : g; if (open) v.root.add(ig);
  if (v.prof){ const p = v.prof; (v.hideInside ??= []).push(...p.hide); }
  const dashM = new THREE.MeshStandardMaterial({color:'#202328', roughness:.75}), trim = new THREE.MeshStandardMaterial({color:'#121315', roughness:.5});
  const dz0 = c.eyeZ + .5, dz1 = c.dashZ1;
  // planche de bord : dessus incliné vers le pare-brise, face arrondie côté conducteur
  const dl = Math.max(.3, dz1 - dz0), dash = new THREE.Mesh(new THREE.BoxGeometry(W - .16, .14, dl), dashM);
  dash.position.set(0, c.dashTop - .1, dz0 + dl/2 + .06); dash.rotation.x = .08; ig.add(dash);
  const roll = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, W - .18, 16), dashM); roll.rotation.z = Math.PI/2; roll.position.set(0, c.dashTop - .1, dz0 + .08); ig.add(roll);
  // bas de planche (genoux)
  const low = new THREE.Mesh(new THREE.BoxGeometry(W - .16, Math.max(.2, c.dashTop - .17 - .25), Math.max(.3, dz1 - dz0 - .1)), dashM);
  low.position.set(0, (c.dashTop - .17 + .25)/2, dz0 + .15 + Math.max(.3, dz1 - dz0 - .1)/2); ig.add(low);
  // visière arrondie au-dessus du compteur
  const brow = new THREE.Mesh(new THREE.TorusGeometry(.115, .022, 8, 24, Math.PI), trim); brow.position.set(side, c.dashTop - .02, dz0 + .02); ig.add(brow);
  const dial = new THREE.Mesh(new THREE.CircleGeometry(.085, 32), new THREE.MeshBasicMaterial({map:dialTexture(Math.round(spec.maxV*3.6/20)*20), toneMapped:false}));
  dial.position.set(side, c.dashTop - .07, dz0 + .015); dial.rotation.y = Math.PI; dial.rotation.x = -.25; ig.add(dial);
  const needlePivot = new THREE.Group(); needlePivot.position.copy(dial.position); needlePivot.rotation.copy(dial.rotation); ig.add(needlePivot);
  const needle = new THREE.Mesh(new THREE.BoxGeometry(.006, .07, .002), new THREE.MeshBasicMaterial({color:'#ff3b30', toneMapped:false})); needle.position.y = .03; needle.position.z = .003;
  const nh = new THREE.Group(); nh.add(needle); needlePivot.add(nh);
  // vrai habitacle : sièges, portières, console, écran central, taximètre, bar de la limousine, cabine du bus
  const inter = buildInterior(v, spec, c, W, side, ig, g, isLeft());
  // volant
  let wheelG = null;
  if (c.wheelR){
    const leather = new THREE.MeshStandardMaterial({color:'#1a1a1c', roughness:.55});
    const mount = new THREE.Group(); mount.position.set(side, v.prof ? c.eyeY - .3 : c.dashTop - .16, c.eyeZ + .45); mount.rotation.x = .42; ig.add(mount);
    wheelG = new THREE.Group(); mount.add(wheelG);
    wheelG.add(new THREE.Mesh(new THREE.TorusGeometry(c.wheelR, .024, 12, 40), leather));
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(.055, .055, .05, 20), trim); hub.rotation.x = Math.PI/2; wheelG.add(hub);
    for (const a of [0, Math.PI*2/3, Math.PI*4/3]){ const sp = new THREE.Mesh(new THREE.BoxGeometry(.03, c.wheelR, .02), leather); sp.position.set(Math.sin(a)*c.wheelR/2, -Math.cos(a)*c.wheelR/2, 0); sp.rotation.z = a; wheelG.add(sp); }
    const logo = new THREE.Mesh(new THREE.CircleGeometry(.02, 16), new THREE.MeshStandardMaterial({color:'#c8ccd2', metalness:1, roughness:.2})); logo.position.z = -.027; logo.rotation.y = Math.PI; wheelG.add(logo);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(.035, .045, .35, 12), trim); col.rotation.x = Math.PI/2; col.position.z = .18; mount.add(col);
  }
  // montants du pare-brise, toit, rétroviseur
  if (!v.prof) for (const s of [-1, 1]) beam(g, new THREE.Vector3(s*(W/2 - .1), c.dashTop, dz1 - .05), new THREE.Vector3(s*(W/2 - .14), c.roofY - .03, c.eyeZ + .25), .045, trim);
  if (v.prof) for (const s of [-1, 1]) beam(ig, new THREE.Vector3(s*(v.prof.cw/2 - .06), c.dashTop - .04, dz1 - .02), new THREE.Vector3(s*(v.prof.cw/2 - .1), c.roofY - .04, c.eyeZ + .3), .04, trim);
  const header = new THREE.Mesh(new THREE.BoxGeometry(W - .2, .04, .1), trim); header.position.set(0, c.roofY - .04, c.eyeZ + .25); g.add(header);
  const mirror = new THREE.Mesh(new THREE.BoxGeometry(.24, .07, .03), trim); mirror.position.set(0, c.roofY - .12, c.eyeZ + .3); g.add(mirror);
  // rétroviseur central : en haut du pare-brise, au milieu, tourné vers le conducteur
  const my = Math.min(c.roofY - .1, c.eyeY + .12), mz = c.eyeZ + .6, yaw = Math.atan2(side, -.6);
  mirror.position.set(0, my, mz + .012); mirror.rotation.y = yaw; mirror.scale.set(1.15, 1.1, 1);
  const mglass = new THREE.Mesh(new THREE.PlaneGeometry(.26, .068), new THREE.MeshStandardMaterial({color:'#9fb4c8', metalness:1, roughness:.05}));
  mglass.position.set(Math.sin(yaw)*.025, my, mz + Math.cos(yaw)*.025); mglass.rotation.y = yaw; g.add(mglass);
  const stem = new THREE.Mesh(new THREE.BoxGeometry(.025, Math.max(.02, c.roofY - my - .02), .025), trim); stem.position.set(0, (my + c.roofY)/2, mz + .03); g.add(stem);
  const mirrors = [mglass];
  if (v.prof){   // rétroviseurs extérieurs, visibles depuis le siège
    for (const sd of [-1, 1]){
      const m = new THREE.Mesh(new THREE.PlaneGeometry(.12, .075), mglass.material); m.position.set(sd*(W/2 + .02), v.prof.belt + .02, v.prof.f - .2 - .115); m.rotation.y = Math.PI; g.add(m); mirrors.push(m);
    }
  }
  if (c.mir) for (const sd of [-1, 1]){   // grands rétroviseurs du camion
    const m = new THREE.Mesh(new THREE.PlaneGeometry(.18, .38), mglass.material); m.position.set(sd*c.mir[0], c.mir[1], c.mir[2]); m.rotation.y = Math.PI; g.add(m); mirrors.push(m);
  }
  v.cockpit = {g, ig, always:open, wheel:wheelG, needle:nh, mirrors, eye:new THREE.Vector3(side, c.eyeY, c.eyeZ), maxKmh:Math.round(spec.maxV*3.6/20)*20, look:c.look ?? 1.1,
    lamp:new THREE.Vector3(0, c.roofY - .12, spec.id === 'bus' ? c.eyeZ - 1.2 : c.eyeZ + .25), ...inter};
  v.seats = [...(v.seats || []), ...inter.seats];
}
let leftFn = () => false;
export function setDriveSide(fn){ leftFn = fn; }
const isLeft = () => leftFn();
