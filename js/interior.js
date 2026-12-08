// Intérieurs des véhicules : sièges en cuir ou en tissu, portières, console, tableau de bord, écran central,
// taximètre, salon-bar de la limousine, cabine du bus avec ses rangées de sièges et ses portes, cabine du camion.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { cushionGeo, makePerson, sit } from './people.js?v=29';

/* ---------------- matières ---------------- */
const THEMES = {
  car:    {seat:'#2e3136', seat2:'#474b52', stitch:'#767b84', dash:'#202328', trim:'alu', carpet:'#1b1c1f', head:'#cfc8bb', door:'#2b2e33', ambient:'#3d9bff'},
  sport:  {seat:'#151517', seat2:'#a3141c', stitch:'#e0262f', dash:'#111214', trim:'carbon', carpet:'#121214', head:'#1d1e21', door:'#18191b', ambient:'#ff2a2a', perf:true},
  limo:   {seat:'#e6d9bf', seat2:'#d3bf9b', stitch:'#a8916a', dash:'#2b2320', trim:'wood', carpet:'#2a221d', head:'#eee5d3', door:'#4a3a2e', ambient:'#8a5cff'},
  taxi:   {seat:'#1d1e21', seat2:'#2c2d31', stitch:'#f5c211', dash:'#1e2024', trim:'alu', carpet:'#18191b', head:'#bdb5a6', door:'#26282c', ambient:'#ffb02e'},
  police: {seat:'#25272b', seat2:'#30343a', stitch:'#5576c8', dash:'#1d1f23', trim:'alu', carpet:'#18191b', head:'#a9a398', door:'#24262a', ambient:'#4d7dff'},
  bus:    {seat:'#1d3f86', seat2:'#2b55a8', stitch:'#e4b23a', dash:'#3a3d42', trim:'alu', carpet:'#43464b', head:'#e9e7e2', door:'#cfd2d6', fabric:true},
  truck:  {seat:'#3a3f46', seat2:'#4a5058', stitch:'#7d848c', dash:'#3a3e44', trim:'alu', carpet:'#202225', head:'#b9b3a8', door:'#30343a', fabric:true, ambient:'#ff9a2a'},
  fire:   {seat:'#2a2a2a', seat2:'#8a1a1a', stitch:'#d23a3a', dash:'#202226', trim:'alu', carpet:'#1c1c1c', head:'#9a9a9a', door:'#2e2e2e', ambient:'#ff3a2a'},
  tractor:{seat:'#2b2b2b', seat2:'#3a3a3a', stitch:'#555', dash:'#2f8f3a', trim:'alu', carpet:'#333', head:'#555', door:'#2f8f3a'},
  train:  {seat:'#6b4f3a', seat2:'#7d5c43', stitch:'#a07a55', dash:'#3a2f28', trim:'wood', carpet:'#2b2420', head:'#d8cdb8', door:'#5a4636'},
};
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const texOf = (c, rep = 1, srgb = true) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
function grain(g, w, h, a){ const d = g.getImageData(0, 0, w, h), p = d.data; for (let i = 0; i < p.length; i += 4){ const n = (Math.random() - .5)*a; p[i] += n; p[i+1] += n; p[i+2] += n; } g.putImageData(d, 0, 0); }
// cuir : canaux cousus (surpiqûre de couleur), perforations pour la sportive
function leather(base, stitch, perf){
  const [c, g] = cv(256, 256); g.fillStyle = base; g.fillRect(0, 0, 256, 256); grain(g, 256, 256, 10);
  for (let x = 40; x < 256; x += 44){
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x, 0, 3, 256);
    g.fillStyle = stitch; for (let y = 0; y < 256; y += 9){ g.fillRect(x - 5, y, 2, 5); g.fillRect(x + 6, y, 2, 5); }
    if (perf){ g.fillStyle = 'rgba(0,0,0,.45)'; for (let y = 4; y < 256; y += 7) for (let k = 10; k < 36; k += 7) g.fillRect(x + k, y, 2, 2); }
  }
  return texOf(c);
}
// tissu de bus : motif coloré typique
function busFabric(base){
  const [c, g] = cv(128, 128); g.fillStyle = base; g.fillRect(0, 0, 128, 128);
  const cols = ['#e4b23a', '#d2463c', '#3fb0c9', '#ffffff'];
  for (let k = 0; k < 70; k++){ g.fillStyle = cols[k % 4]; g.globalAlpha = .55; const x = Math.random()*128, y = Math.random()*128, s = 3 + Math.random()*5; g.fillRect(x, y, s, s*.4); g.fillRect(x + s*.3, y - s*.3, s*.4, s); }
  g.globalAlpha = 1; grain(g, 128, 128, 14); return texOf(c, 3);
}
function trimTex(kind){
  const [c, g] = cv(256, 64);
  if (kind === 'wood'){ const gr = g.createLinearGradient(0, 0, 256, 0); gr.addColorStop(0, '#5a3218'); gr.addColorStop(.5, '#7a4826'); gr.addColorStop(1, '#5e3519'); g.fillStyle = gr; g.fillRect(0, 0, 256, 64);
    for (let k = 0; k < 40; k++){ g.strokeStyle = `rgba(40,20,8,${.15 + Math.random()*.25})`; g.lineWidth = 1 + Math.random()*1.5; g.beginPath(); const y = Math.random()*64; g.moveTo(0, y); for (let x = 0; x <= 256; x += 16) g.lineTo(x, y + Math.sin(x*.05 + k)*4); g.stroke(); } }
  else if (kind === 'carbon'){ for (let y = 0; y < 64; y += 8) for (let x = 0; x < 256; x += 8){ g.fillStyle = ((x + y)/8) % 2 ? '#2b2c2f' : '#161719'; g.fillRect(x, y, 8, 8); } }
  else { g.fillStyle = '#9aa1a8'; g.fillRect(0, 0, 256, 64); for (let y = 0; y < 64; y++){ g.fillStyle = `rgba(255,255,255,${Math.random()*.18})`; g.fillRect(0, y, 256, 1); } }
  return texOf(c);
}
function noiseTex(base, a = 18, rep = 2){ const [c, g] = cv(128, 128); g.fillStyle = base; g.fillRect(0, 0, 128, 128); grain(g, 128, 128, a); return texOf(c, rep); }
// petit cadran secondaire (compte-tours, pression d'air)
const gaugeCache = new Map();
function gaugeTex(label, max){
  const k = label + max; if (gaugeCache.has(k)) return gaugeCache.get(k);
  const [c, g] = cv(128, 128); g.fillStyle = '#06090d'; g.beginPath(); g.arc(64, 64, 63, 0, 7); g.fill();
  g.strokeStyle = '#c9d6e6'; g.lineWidth = 3; g.beginPath(); g.arc(64, 64, 59, 0, 7); g.stroke();
  g.fillStyle = '#e8f1ff'; g.font = 'bold 15px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let v = 0; v <= max; v++){
    const a = (-225 + 270*v/max)*Math.PI/180; g.strokeStyle = v > max*.8 ? '#ff4d4d' : '#c9d6e6'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(64 + Math.cos(a)*44, 64 + Math.sin(a)*44); g.lineTo(64 + Math.cos(a)*55, 64 + Math.sin(a)*55); g.stroke();
    if (max <= 4 || v % 2 === 0) g.fillText(v, 64 + Math.cos(a)*32, 64 + Math.sin(a)*32);
  }
  g.font = '11px sans-serif'; g.fillStyle = '#8fa3bd'; g.fillText(label, 64, 92);
  const a = (-225 + 270*.3)*Math.PI/180; g.strokeStyle = '#ff3b30'; g.lineWidth = 3; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(a)*48, 64 + Math.sin(a)*48); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; gaugeCache.set(k, t); return t;
}
const matCache = new Map();
function themeMats(id){
  if (matCache.has(id)) return matCache.get(id);
  const t = THEMES[id] || THEMES.car, std = o => new THREE.MeshStandardMaterial(Object.assign({roughness:.8, metalness:0}, o));
  const seatMap = t.fabric ? busFabric(t.seat) : leather(t.seat, t.stitch, t.perf), seat2Map = t.fabric ? busFabric(t.seat2) : leather(t.seat2, t.stitch, t.perf);
  const M = {
    t, seat: std({map:seatMap, roughness: t.fabric ? .95 : .55}), seat2: std({map:seat2Map, roughness: t.fabric ? .95 : .5}),
    dash: std({map:noiseTex(t.dash, 10, 3), roughness:.75}), door: std({map:noiseTex(t.door, 12, 3), roughness:.7}),
    trim: std({map:trimTex(t.trim), roughness: t.trim === 'alu' ? .3 : .35, metalness: t.trim === 'alu' ? .8 : .1}),
    carpet: std({map:noiseTex(t.carpet, 30, 6), roughness:1}), head: std({map:noiseTex(t.head, 8, 4), roughness:.95}),
    chrome: new THREE.MeshStandardMaterial({color:'#e4e8ec', metalness:1, roughness:.18}),
    dark: std({color:'#141517', roughness:.6}), plastic: std({color:'#2a2c30', roughness:.55}),
    vent: std({color:'#0b0c0d', roughness:.5}),
    glass: new THREE.MeshStandardMaterial({color:'#a9c2d6', transparent:true, opacity:.1, roughness:.02, metalness:.1, depthWrite:false, side:THREE.DoubleSide, envMapIntensity:.8}),
    tint: new THREE.MeshStandardMaterial({color:'#101418', transparent:true, opacity:.55, roughness:.05, metalness:.2, depthWrite:false, side:THREE.DoubleSide}),
    glow: t.ambient ? new THREE.MeshBasicMaterial({color:t.ambient, toneMapped:false, userData:{base:new THREE.Color(t.ambient)}}) : null,
  };
  matCache.set(id, M); return M;
}

/* ---------------- petites briques ---------------- */
function bx(p, w, h, d, m, x, y, z, rx = 0, ry = 0, rz = 0){ const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); p.add(o); return o; }
function cu(p, w, h, d, m, x, y, z, rx = 0, e = .35){ const o = new THREE.Mesh(cushionGeo(w, h, d, e), m); o.position.set(x, y, z); o.rotation.x = rx; p.add(o); return o; }
function cyl(p, r, h, m, x, y, z, rx = 0, rz = 0, n = 14){ const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, n), m); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); p.add(o); return o; }
function beam(p, a, b, th, m){ const d = new THREE.Vector3().subVectors(b, a), L = d.length(); const o = new THREE.Mesh(new THREE.BoxGeometry(th, L, th), m); o.position.copy(a).add(b).multiplyScalar(.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); p.add(o); return o; }
// siège : y = assise, z = hanche ; tourné de rotY ; dos vers -z
function seat(parent, M, x, y, z, o = {}){
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = o.rot || 0; parent.add(g);
  const w = o.w ?? .5, floor = o.floor ?? .3, bk = o.back ?? .64;
  if (y - floor > .2) bx(g, w*.7, y - floor - .12, .36, M.dark, 0, (y + floor)/2 - .08, .18);
  cu(g, w, .13, .52, M.seat, 0, y - .06, .19, -.05);
  if (o.bolster) for (const s of [-1, 1]) cu(g, .09, .14, .48, M.seat2, s*(w/2 - .04), y - .01, .19);
  cu(g, w, bk, .14, M.seat, 0, y + bk/2 - .02, -.1, -.2);
  cu(g, w*.52, bk*.78, .03, M.seat2, 0, y + bk/2 - .02, -.03, -.2, .5);
  if (o.bolster) for (const s of [-1, 1]) cu(g, .08, bk*.9, .16, M.seat2, s*(w/2 - .03), y + bk/2, -.07, -.2);
  if (o.head !== false){
    const hy = y + bk + .08;
    cu(g, o.hw ?? .26, .18, .1, M.seat, 0, hy, -.2 - bk*.18, -.1, .45);
    for (const s of [-1, 1]) cyl(g, .007, .1, M.chrome, s*.07, hy - .12, -.18 - bk*.17);
  }
  return g;
}

/* ---------------- intérieur de voiture ---------------- */
function carInterior(T, D, out, v, spec, c, W, side, M){
  const p = v.prof, fl = .3, yS = c.eyeY - .76, zD = c.eyeZ - .2, id = spec.id;
  const pillar = new THREE.MeshPhysicalMaterial({color:p.color, metalness:.5, roughness:.32, clearcoat:1});
  const zc = (p.f + p.r0)/2, Lc = p.f - p.r0 - .1;
  // plancher, ciel de toit, montants, plage arrière
  bx(T, W - .1, .03, Lc, M.carpet, 0, fl, zc);
  const zt0 = p.r0 + p.rw, zt1 = p.f - p.ws;
  bx(T, p.cw - .06, .03, zt1 - zt0 + .12, M.head, 0, p.roof - .035, (zt0 + zt1)/2);
  bx(T, .14, .02, .08, new THREE.MeshStandardMaterial({color:'#fff8e6', emissive:'#fff1cc', emissiveIntensity:.25}), 0, p.roof - .055, zD - .1);
  for (const sd of [-1, 1]){
    const x = sd*(W/2 - .07);
    // portière : panneau, baguette, accoudoirs, poignées, haut-parleurs
    bx(T, .05, p.belt - fl, Lc, M.door, x, (p.belt + fl)/2, zc);
    bx(T, .07, .045, Lc, M.trim, sd*(W/2 - .09), p.belt - .03, zc);
    const rows = [zD]; if (id !== 'sport' && id !== 'limo') rows.push(Math.max(c.eyeZ - .9, p.r0 + .5));
    for (const zr of rows){
      bx(T, .1, .05, .55, M.seat2, sd*(W/2 - .12), yS + .2, zr + .12);
      bx(T, .02, .03, .13, M.chrome, sd*(W/2 - .1), yS + .36, zr + .48);
      const sp = new THREE.Mesh(new THREE.CircleGeometry(.07, 20), M.vent); sp.position.set(sd*(W/2 - .097), fl + .2, zr + .45); sp.rotation.y = -sd*Math.PI/2; T.add(sp);
    }
    if (id !== 'sport') bx(T, .012, p.belt - fl - .05, .012, M.vent, sd*(W/2 - .095), (p.belt + fl)/2, zD - .42);       // joint des portes
    // montant central et montant arrière
    if (id !== 'sport') bx(T, .06, p.roof - p.belt, .1, pillar, sd*(p.cw/2 - .05), (p.belt + p.roof)/2, zD - .45);
    beam(T, new THREE.Vector3(sd*(p.cw/2 - .06), p.belt, p.r0 + .08), new THREE.Vector3(sd*(p.cw/2 - .08), p.roof - .03, zt0 + .03), .1, pillar);
    // vitre latérale
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(zt1 - zt0 + .3, p.roof - p.belt - .04), M.glass); gl.position.set(sd*(W/2 - .05), (p.belt + p.roof)/2, (zt0 + zt1)/2); gl.rotation.y = Math.PI/2; D.inside.push(gl);
    // pare-soleil
    bx(T, .4, .014, .15, M.head, sd*Math.max(.3, W/2 - .52), p.roof - .05, zt1 - .1, .06);
  }
  // lunette arrière
  const rg = new THREE.Mesh(new THREE.PlaneGeometry(W - .2, Math.hypot(p.rw, p.roof - p.belt)), M.glass);
  rg.position.set(0, (p.belt + p.roof)/2, p.r0 + p.rw/2); rg.rotation.x = Math.atan2(p.rw, p.roof - p.belt); D.inside.push(rg);
  // console centrale : tunnel, accoudoir, porte-gobelets, levier de vitesse
  const zc0 = zD - .45, zc1 = c.eyeZ + .62;
  bx(T, .25, yS - fl, zc1 - zc0, M.dash, 0, (yS + fl)/2, (zc0 + zc1)/2);
  bx(T, .26, .015, zc1 - zc0, M.trim, 0, yS + .005, (zc0 + zc1)/2);
  cu(T, .22, .1, .34, M.seat2, 0, yS + .1, zD - .12, 0, .45);
  for (const s of [-1, 1]){ const h = new THREE.Mesh(new THREE.CircleGeometry(.038, 18), M.vent); h.rotation.x = -Math.PI/2; h.position.set(s*.055, yS + .014, zD + .22); T.add(h); }
  const gear = new THREE.Group(); gear.position.set(0, yS + .015, zD + .42); D.push(gear);
  bx(gear, .1, .012, .15, M.plastic, 0, .006, 0);
  const lever = new THREE.Group(); gear.add(lever);
  cyl(lever, .012, .11, M.chrome, 0, .06, 0); const kn = new THREE.Mesh(new THREE.SphereGeometry(.027, 16, 12), M.seat); kn.position.y = .12; kn.scale.set(1, .85, 1.2); lever.add(kn);
  const [pc, pg] = cv(64, 128); pg.fillStyle = '#0d0e10'; pg.fillRect(0, 0, 64, 128); pg.font = 'bold 22px sans-serif'; pg.textAlign = 'center';
  ['P', 'R', 'N', 'D'].forEach((l, k) => { pg.fillStyle = l === 'D' ? '#f2c230' : '#c9ccd2'; pg.fillText(l, 32, 28 + k*28); });
  const pl = new THREE.Mesh(new THREE.PlaneGeometry(.035, .07), new THREE.MeshBasicMaterial({map:texOf(pc), toneMapped:false})); pl.rotation.x = -Math.PI/2; pl.position.set(.065, .014, 0); gear.add(pl);
  out.gear = lever;
  // planche de bord : baguette décorative, aérateurs, warning, boîte à gants
  const dz0 = c.eyeZ + .5, face = dz0 + .144;
  bx(T, W - .34, .045, .012, M.trim, 0, c.dashTop - .25, face);
  for (const x of [-.11, .11, W/2 - .24, -(W/2 - .24)]){
    bx(T, .15, .06, .012, M.vent, x, c.dashTop - .33, face - .002);
    for (const dy of [-.015, .005, .025]) bx(T, .14, .005, .016, M.chrome, x, c.dashTop - .335 + dy, face - .006);
  }
  bx(T, .035, .03, .012, new THREE.MeshStandardMaterial({color:'#c2221b', emissive:'#ff2a1a', emissiveIntensity:.3}), 0, c.dashTop - .27, face - .004);
  bx(T, .09, .012, .01, M.chrome, -side*.85, c.dashTop - .4, face - .004);
  // pédales
  for (const [k, w] of [[.0, .07], [.12, .12]]) bx(T, w, .1, .02, M.chrome, side - .05 + k*Math.sign(side || 1), fl + .14, c.eyeZ + .95, -.5);
  // sièges avant
  const sp = {bolster: id === 'sport', floor:fl};
  out.driverSeat = seat(D.group, M, side, yS, zD, sp);
  seat(T, M, -side, yS, zD, sp);
  out.seats.push({x:-side, y:yS, z:zD + .02, rot:0, front:true});
  // banquette arrière
  if (id !== 'sport' && id !== 'limo'){
    const zR = Math.max(c.eyeZ - .9, p.r0 + .5), yR = yS - .02;
    bx(T, W - .3, yR - fl - .1, .4, M.dark, 0, (yR + fl)/2 - .06, zR + .2);
    cu(T, W - .26, .14, .52, M.seat, 0, yR - .06, zR + .2, -.05);
    cu(T, W - .26, .58, .15, M.seat, 0, yR + .27, zR - .1, -.2);
    for (const x of [-.45, .45]) cu(T, .44*.55, .44, .03, M.seat2, x, yR + .27, zR - .03, -.2, .5);
    for (const x of [-.45, 0, .45]) cu(T, x ? .24 : .2, .16, .1, M.seat, x, yR + .68, zR - .22, -.1, .45);
    bx(T, W - .16, .03, Math.max(.1, zR - .25 - p.r0), M.dash, 0, p.belt - .02, (zR - .25 + p.r0)/2);
    for (const x of [.45, -.45, 0]) out.seats.push({x, y:yR, z:zR + .02, rot:0});
  }
  if (id === 'limo') limoLounge(T, D, out, v, c, W, side, M, yS, zD, fl);
  if (id === 'taxi'){
    // taximètre sur la planche de bord
    const mx = -Math.sign(side || 1)*.42, my = c.dashTop + .02, mz = dz0 + .16;
    bx(T, .19, .06, .09, M.dark, mx, my, mz);
    const [mc, mg] = cv(256, 64), mt = texOf(mc); mt.wrapS = mt.wrapT = THREE.ClampToEdgeWrapping; mt.repeat.set(1, 1);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(.17, .042), new THREE.MeshBasicMaterial({map:mt, toneMapped:false})); scr.position.set(mx, my, mz - .047); scr.rotation.set(.15, Math.PI, 0); D.push(scr);
    out.meter = {c:mc, g:mg, t:mt}; drawMeter(out, 'LIBRE', '', '#3ad06a');
  }
  if (id === 'police'){
    const lx = -side*.26;
    bx(T, .04, .25, .04, M.dark, lx, yS + .12, c.eyeZ + .45);
    const lap = new THREE.Group(); lap.position.set(lx, yS + .26, c.eyeZ + .42); lap.rotation.y = Math.PI - side*.6; T.add(lap);
    bx(lap, .3, .015, .2, M.plastic, 0, 0, 0);
    const [lc, lg] = cv(256, 160); lg.fillStyle = '#0d2a5c'; lg.fillRect(0, 0, 256, 160); lg.fillStyle = '#ffffff'; lg.font = 'bold 28px sans-serif'; lg.fillText('POLICE', 20, 44);
    lg.font = '16px sans-serif'; lg.fillStyle = '#9fc2ff'; ['Patrouille en cours', 'Secteur centre', 'Aucune alerte'].forEach((s, k) => lg.fillText(s, 20, 80 + k*24));
    const ls = new THREE.Mesh(new THREE.PlaneGeometry(.29, .18), new THREE.MeshBasicMaterial({map:texOf(lc), toneMapped:false})); ls.position.set(0, .095, -.1); ls.rotation.x = -.25; lap.add(ls);
  }
  if (M.glow){   // éclairage d'ambiance : liserés lumineux sur les portières et la planche de bord
    for (const sd of [-1, 1]) bx(D.group, .01, .008, Lc*.7, M.glow, sd*(W/2 - .13), p.belt - .06, zc + .2);
    bx(D.group, W - .4, .004, .006, M.glow, 0, c.dashTop - .226, face - .006);
  }
}
// salon de la limousine : cloison, banquettes, bar à cocktails, ciel étoilé, néons
function limoLounge(T, D, out, v, c, W, side, M, yS, zD, fl){
  const p = v.prof, zP = zD - .5, zR = p.r0 + .55, wood = M.trim;
  // cloison avec vitre teintée et écran
  bx(T, W - .14, p.belt - fl + .05, .05, M.door, 0, (p.belt + fl)/2 + .02, zP);
  bx(T, W - .14, .04, .06, wood, 0, p.belt + .06, zP);
  const tg = new THREE.Mesh(new THREE.PlaneGeometry(W - .2, p.roof - p.belt - .12), M.tint); tg.position.set(0, (p.belt + p.roof)/2 + .02, zP); D.push(tg);
  const [tc, tx] = cv(256, 144); const gr = tx.createLinearGradient(0, 0, 256, 144); gr.addColorStop(0, '#24123f'); gr.addColorStop(1, '#0d1b3a'); tx.fillStyle = gr; tx.fillRect(0, 0, 256, 144);
  tx.fillStyle = '#ffffff'; tx.font = '600 26px sans-serif'; tx.textAlign = 'center'; tx.fillText('Bienvenue', 128, 64); tx.font = '16px sans-serif'; tx.fillStyle = '#c9b6ff'; tx.fillText('Bonne soirée à bord', 128, 96);
  const tv = new THREE.Mesh(new THREE.PlaneGeometry(.36, .2), new THREE.MeshBasicMaterial({map:texOf(tc), toneMapped:false})); tv.position.set(0, p.belt - .14, zP - .03); tv.rotation.y = Math.PI; D.push(tv);
  // banquette du fond
  bx(T, W - .3, yS - fl - .1, .45, M.dark, 0, (yS + fl)/2 - .06, zR + .2);
  cu(T, W - .24, .15, .56, M.seat, 0, yS - .06, zR + .2, -.05);
  cu(T, W - .24, .56, .16, M.seat, 0, yS + .27, zR - .1, -.22);
  for (const x of [-.55, 0, .55]){ cu(T, .3, .44, .03, M.seat2, x, yS + .27, zR - .02, -.22, .5); out.seats.push({x, y:yS, z:zR + .02, rot:0}); }
  // banquette latérale (face au bar)
  const xs = W/2 - .34;
  for (const z of [zR + 1.15, zR + 1.8, zR + 2.45]){
    if (z > zP - .45) continue;
    const g = new THREE.Group(); g.position.set(xs, 0, z); g.rotation.y = -Math.PI/2; T.add(g);
    cu(g, .56, .14, .5, M.seat, 0, yS - .06, .15, -.05); cu(g, .56, .5, .14, M.seat, 0, yS + .24, -.12, -.2);
    out.seats.push({x:xs - .02, y:yS, z, rot:-Math.PI/2});
  }
  bx(T, .45, yS - fl - .1, (zP - .45) - (zR + .8), M.dark, xs, (yS + fl)/2 - .06, (zP - .45 + zR + .8)/2);
  // bar à cocktails
  const xb = -(W/2 - .24), z0 = zR + .75, z1 = zP - .15, zb = (z0 + z1)/2, Lb = z1 - z0;
  bx(T, .34, .5, Lb, M.door, xb, fl + .25, zb); bx(T, .37, .025, Lb + .02, wood, xb, fl + .51, zb);
  if (M.glow) bx(D.group, .01, .01, Lb, M.glow, xb + .175, fl + .06, zb);
  const top = fl + .525, glassM = c2 => new THREE.MeshStandardMaterial({color:c2, transparent:true, opacity:.55, roughness:.05, metalness:.1});
  [['#2f6b3a', -.4], ['#a4651c', -.3], ['#d9e7ee', -.2]].forEach(([col, dz]) => {
    const m = glassM(col); cyl(D.group, .032, .2, m, xb, top + .1, zb + dz*Lb/1.6); cyl(D.group, .012, .07, m, xb, top + .23, zb + dz*Lb/1.6);
  });
  cyl(D.group, .07, .15, M.chrome, xb, top + .075, zb - .02);                      // seau à glace + champagne
  cyl(D.group, .028, .26, glassM('#1d3b22'), xb + .01, top + .16, zb - .02);
  const prof = [new THREE.Vector2(.035, 0), new THREE.Vector2(.035, .005), new THREE.Vector2(.004, .01), new THREE.Vector2(.004, .09), new THREE.Vector2(.06, .15), new THREE.Vector2(.058, .152)];
  const cone = new THREE.LatheGeometry(prof, 16), drink = new THREE.ConeGeometry(.048, .045, 16); drink.rotateX(Math.PI);
  [['#ff8a2a', .15], ['#2ab7ff', .25], ['#ff4fa3', .35]].forEach(([col, dz]) => {
    const z = zb + dz*Lb/1.2, gm = new THREE.Mesh(cone, glassM('#e8f1f6')); gm.position.set(xb + .04, top, z); D.push(gm);
    const dm = new THREE.Mesh(drink, new THREE.MeshStandardMaterial({color:col, emissive:col, emissiveIntensity:.35, transparent:true, opacity:.85})); dm.position.set(xb + .04, top + .13, z); D.push(dm);
    const ol = new THREE.Mesh(new THREE.SphereGeometry(.009, 8, 6), new THREE.MeshStandardMaterial({color:'#6f8a2b'})); ol.position.set(xb + .05, top + .14, z + .01); D.push(ol);
  });
  // ciel de toit étoilé
  const N = 160, pos = new Float32Array(N*3), zt0 = p.r0 + p.rw, zt1 = zP;
  for (let k = 0; k < N; k++) pos.set([(Math.random() - .5)*(W - .3), p.roof - .052, zt0 + Math.random()*(zt1 - zt0)], k*3);
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  D.push(new THREE.Points(sg, new THREE.PointsMaterial({color:'#fff6e0', size:.012, sizeAttenuation:true, toneMapped:false})));
  if (M.glow) for (const sd of [-1, 1]) bx(D.group, .01, .01, zP - zR, M.glow, sd*(W/2 - .12), p.roof - .06, (zP + zR)/2);
}

/* ---------------- cabine du bus ---------------- */
function busInterior(T, D, out, v, spec, c, W, side, M, left){
  const L = spec.len, fl = .42, ceil = 2.86, ds = left ? 1 : -1;          // ds : côté des portes (droite de la route)
  const doors = [[L/2 - 1.05, 1.25], [0, 1.35]];
  const inDoor = z => doors.some(([dz, w]) => Math.abs(z - dz) < w/2 + .05);
  bx(T, W - .08, .04, L - .3, M.carpet, 0, fl - .02, 0);
  for (const [dz, w] of doors) bx(T, w, .005, .08, new THREE.MeshStandardMaterial({color:'#f2c230'}), ds*(W/2 - .1), fl + .002, dz, 0, Math.PI/2);
  bx(T, W - .06, .03, L - .3, M.head, 0, ceil, 0);
  const lightM = new THREE.MeshStandardMaterial({color:'#fffdf2', emissive:'#fffbe8', emissiveIntensity:.6});
  for (const x of [-.55, .55]) bx(T, .14, .012, L - 1.6, lightM, x, ceil - .02, -.2);
  // parois : bas, bandeau vitré avec montants, haut
  for (const sd of [-1, 1]){
    const x = sd*(W/2 - .05);
    let z = -L/2 + .25; const zEnd = L/2 - .3;
    while (z < zEnd){
      let z2 = Math.min(zEnd, z + .5);
      if (!(sd === ds && inDoor((z + z2)/2))) bx(T, .04, 1.2, z2 - z, M.door, x, fl + .6, (z + z2)/2);
      z = z2;
    }
    bx(T, .04, .2, L - .6, M.door, x, ceil - .12, 0);
    for (let zz = -L/2 + .4; zz < L/2 - .3; zz += 1.3) if (!(sd === ds && inDoor(zz))) bx(T, .05, 1.04, .06, M.dark, x, 2.14, zz);
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(L - .6, 1.0), M.glass); gl.position.set(sd*(W/2 - .07), 2.14, 0); gl.rotation.y = Math.PI/2; D.inside.push(gl);
  }
  bx(T, W - .1, 1.2, .04, M.door, 0, fl + .6, -L/2 + .22);
  bx(T, W - .1, ceil - 2.6, .05, M.dark, 0, (ceil + 2.6)/2, L/2 - .1);              // caisson de la girouette, vu de l'intérieur
  bx(T, W - .1, .26, .04, M.door, 0, ceil - .13, -L/2 + .22);
  // portes vitrées qui s'ouvrent (visibles dehors et dedans)
  out.doors = [];
  const frameM = new THREE.MeshStandardMaterial({color:'#2a2c30', roughness:.5}), dg = new THREE.MeshStandardMaterial({color:'#9fb4c4', transparent:true, opacity:.35, roughness:.05, metalness:.2, side:THREE.DoubleSide, depthWrite:false});
  for (const [dz, w] of doors){
    const leaves = [];
    for (const s of [-1, 1]){
      const g = new THREE.Group(), lw = w/2 - .02;
      for (const y of [-1.08, 1.08, -.05]) bx(g, .05, y ? .09 : .05, lw, frameM, 0, y, 0);
      for (const z of [-lw/2 + .03, lw/2 - .03]) bx(g, .05, 2.25, .06, frameM, 0, 0, z);
      const gp = new THREE.Mesh(new THREE.BoxGeometry(.02, 2.08, lw - .06), dg); g.add(gp);
      g.position.set(ds*(W/2 + .015), .35 + 1.15, dz + s*w/4); D.push(g); leaves.push({g, s, z:dz + s*w/4, lw});
    }
    out.doors.push({leaves, open:0, target:0});
  }
  // sièges : paires face à la route, banquette du fond surélevée
  const yS = fl + .45, rows = [];
  for (let z = L/2 - 2.45; z > -L/2 + 1.5; z -= .82) rows.push(z);
  for (const sd of [-1, 1]) for (const z of rows){
    if (sd === ds && (inDoor(z) || inDoor(z + .4))) continue;
    for (const k of [0, 1]){
      const x = sd*(W/2 - .32 - k*.46);
      seat(T, M, x, yS, z, {w:.42, back:.55, head:false, floor:fl, hw:.2});
      out.seats.push({x, y:yS, z:z + .02, rot:0, bus:true});
    }
    cyl(T, .012, .38, M.chrome, sd*(W/2 - .78 - .2), yS + .58, z - .14, 0, Math.PI/2);
  }
  bx(T, W - .2, .25, 1.0, M.door, 0, fl + .125, -L/2 + .75);
  const yB = yS + .25;
  cu(T, W - .3, .14, .45, M.seat, 0, yB - .06, -L/2 + .85, -.05); cu(T, W - .3, .55, .14, M.seat, 0, yB + .25, -L/2 + .5, -.2);
  for (const x of [-.9, -.45, 0, .45, .9]) out.seats.push({x, y:yB, z:-L/2 + .72, rot:0, bus:true});
  // barres jaunes, mains courantes, boutons d'arrêt
  const yel = new THREE.MeshStandardMaterial({color:'#f2c230', roughness:.35, metalness:.3}), red = new THREE.MeshStandardMaterial({color:'#d8261c', emissive:'#ff2a1a', emissiveIntensity:.2});
  for (let z = L/2 - 2.2; z > -L/2 + 1.2; z -= 2.46) for (const x of [-.5, .5]){ cyl(T, .02, ceil - fl, yel, x, (ceil + fl)/2, z); bx(T, .05, .07, .05, red, x, 1.4, z + .03); }
  for (const x of [-.62, .62]) cyl(T, .018, L - 2.4, yel, x, 2.25, -.4, Math.PI/2);
  for (const [dz] of doors){ cyl(T, .02, ceil - fl, yel, ds*(W/2 - .3), (ceil + fl)/2, dz); bx(T, .1, .18, .08, yel, ds*(W/2 - .3) - ds*.06, 1.25, dz + .05); }
  // poste de conduite surélevé, cloison derrière le chauffeur, écran « prochain arrêt »
  const zD = c.eyeZ - .2, yD = c.eyeY - .76;
  bx(T, .95, yD - fl - .1, 1.0, M.dash, side, (yD + fl)/2 - .05, zD + .2);
  out.driverSeat = seat(D.group, M, side, yD, zD, {floor: yD - .45});
  bx(T, .04, 1.3, .9, M.door, side - Math.sign(side || 1)*.55, fl + .65, zD - .1);
  bx(T, .9, 1.0, .04, M.door, side, fl + .5, zD - .55);
  const [bc, bg] = cv(512, 128), bt = texOf(bc); bt.repeat.set(1, 1); bt.wrapS = bt.wrapT = THREE.ClampToEdgeWrapping;
  bx(T, .74, .22, .06, M.dark, 0, ceil - .2, L/2 - 1.95);
  const bs = new THREE.Mesh(new THREE.PlaneGeometry(.7, .175), new THREE.MeshBasicMaterial({map:bt, toneMapped:false})); bs.position.set(0, ceil - .2, L/2 - 1.985); bs.rotation.y = Math.PI; D.push(bs);
  out.busScreen = {c:bc, g:bg, t:bt}; drawBusScreen(out, 'Ligne 1', 'Bienvenue à bord', '');
  bx(T, .26, .34, .2, M.plastic, -side*.1, 1.2, L/2 - .75);
}

/* ---------------- cabine de camion / pompiers / tracteur / locomotive ---------------- */
function cabInterior(T, D, out, v, spec, c, W, side, M){
  const id = spec.id, zD = c.eyeZ - .2, yS = c.eyeY - .76, fl = yS - .45;
  const zf = c.dashZ1 + .05, zb = c.cabZ0 ?? (id === 'train' ? -1.92 : id === 'tractor' ? -1.35 : zD - .7), Wc = id === 'tractor' ? 1.45 : id === 'train' ? 1.95 : W;
  bx(T, Wc - .1, .04, zf - zb, M.carpet, 0, fl, (zf + zb)/2);
  bx(T, Wc - .08, .03, zf - zb, M.head, 0, c.roofY, (zf + zb)/2);
  bx(T, Wc - .08, c.roofY - fl, .05, M.door, 0, (c.roofY + fl)/2, zb);
  const belt = c.belt ?? c.dashTop - .05;
  for (const sd of [-1, 1]){
    bx(T, .05, belt - fl, zf - zb, M.door, sd*(Wc/2 - .05), (belt + fl)/2, (zf + zb)/2);
    bx(T, .08, .05, .5, M.seat2, sd*(Wc/2 - .1), yS + .2, zD + .15);
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(zf - zb, c.roofY - belt), M.glass); gl.position.set(sd*(Wc/2 - .04), (belt + c.roofY)/2, (zf + zb)/2); gl.rotation.y = Math.PI/2; D.inside.push(gl);
    bx(T, .06, c.roofY - belt, .08, M.dark, sd*(Wc/2 - .06), (belt + c.roofY)/2, zb + .05);
  }
  out.driverSeat = seat(D.group, M, side, yS, zD, {floor:fl});
  if (id === 'truck'){
    // couchette derrière les sièges, avec rideau
    cu(T, Wc - .2, .14, .62, M.seat2, 0, fl + .55, zb + .36, 0, .5);
    bx(T, Wc - .2, .5, .03, new THREE.MeshStandardMaterial({color:'#5a3f2e', roughness:1}), 0, c.roofY - .3, zb + .7);
  }
  if (id === 'truck' || id === 'fire'){
    seat(T, M, -side, yS, zD, {floor:fl}); out.seats.push({x:-side, y:yS, z:zD + .02, rot:0, front:true});
    if (id === 'fire'){ seat(T, M, 0, yS, zD - .05, {floor:fl, w:.42}); out.seats.push({x:0, y:yS, z:zD - .03, rot:0}); }
  }
  if (id === 'truck' || id === 'fire'){
    // poste de conduite de poids lourd : bloc compteurs, interrupteurs, radio, liseré lumineux
    const dz0 = c.eyeZ + .5, sx = side, sgn = Math.sign(side || 1);
    bx(T, .62, .04, .22, M.dash, sx, c.dashTop + .07, dz0 + .08, -.12);
    for (const [dx, lab, mx] of [[-.19, 'x1000', 3], [.19, 'bar', 10]]){
      const d = new THREE.Mesh(new THREE.CircleGeometry(.055, 28), new THREE.MeshBasicMaterial({map:gaugeTex(lab, mx), toneMapped:false}));
      d.position.set(sx + dx, c.dashTop - .055, dz0 + .02); d.rotation.set(-.25, Math.PI, 0); D.push(d);
    }
    const tog = [new THREE.MeshStandardMaterial({color:'#d8261c', emissive:'#ff2a1a', emissiveIntensity:.5}), new THREE.MeshStandardMaterial({color:'#2bb24c', emissive:'#2bd24c', emissiveIntensity:.5}), M.chrome];
    for (let k = 0; k < 6; k++){ const x = -sgn*(.28 + k*.07); bx(T, .04, .05, .03, M.plastic, x, c.dashTop - .2, dz0 + .135); bx(T, .016, .03, .02, tog[k % 3], x, c.dashTop - .18, dz0 + .12, .5); }
    if (M.glow) bx(D.group, W - .5, .005, .006, M.glow, 0, c.dashTop - .27, dz0 + .145);
    // console de toit : radio CB et rangements
    bx(T, W - .5, .1, .32, M.dash, 0, c.roofY - .06, c.eyeZ + .3);
    bx(T, .26, .055, .01, M.dark, 0, c.roofY - .06, c.eyeZ + .14);
    const [rc, rg] = cv(128, 32); rg.fillStyle = '#071008'; rg.fillRect(0, 0, 128, 32); rg.fillStyle = '#5dff7a'; rg.font = 'bold 20px monospace'; rg.textBaseline = 'middle'; rg.fillText(id === 'fire' ? 'CANAL 18' : 'CB  19', 10, 17);
    const rt = texOf(rc); rt.wrapS = rt.wrapT = THREE.ClampToEdgeWrapping; rt.repeat.set(1, 1);
    const rd = new THREE.Mesh(new THREE.PlaneGeometry(.12, .03), new THREE.MeshBasicMaterial({map:rt, toneMapped:false})); rd.position.set(-.05, c.roofY - .06, c.eyeZ + .134); rd.rotation.y = Math.PI; D.push(rd);
    if (id === 'truck'){
      // petit canard en plastique sur la planche de bord
      const yel = new THREE.MeshStandardMaterial({color:'#ffd21a', roughness:.4}), dx = -sgn*.55, dzz = dz0 + .2, dy = c.dashTop - .02;
      const body = new THREE.Mesh(new THREE.SphereGeometry(.045, 16, 12), yel); body.scale.set(1, .8, 1.25); body.position.set(dx, dy + .035, dzz); D.push(body);
      const hd = new THREE.Mesh(new THREE.SphereGeometry(.028, 14, 10), yel); hd.position.set(dx, dy + .085, dzz - .03); D.push(hd);
      const bk = new THREE.Mesh(new THREE.ConeGeometry(.012, .03, 10), new THREE.MeshStandardMaterial({color:'#ff7a12'})); bk.rotation.x = -Math.PI/2; bk.position.set(dx, dy + .08, dzz - .062); D.push(bk);
      for (const e of [-1, 1]){ const ey = new THREE.Mesh(new THREE.SphereGeometry(.005, 6, 4), M.dark); ey.position.set(dx + e*.012, dy + .095, dzz - .052); D.push(ey); }
    } else {
      // commandes de la sirène et des gyrophares
      const pb = new THREE.Group(); pb.position.set(-sgn*.32, c.dashTop + .0, dz0 + .1); pb.rotation.x = -.5; D.push(pb);
      bx(pb, .3, .02, .14, M.dark, 0, 0, 0);
      [['#ff2a1a', -.1], ['#2a5cff', -.035], ['#ffb02e', .035], ['#ffffff', .1]].forEach(([col, x]) => bx(pb, .05, .02, .05, new THREE.MeshStandardMaterial({color:col, emissive:col, emissiveIntensity:.6}), x, .015, 0));
      // casque de pompier posé sur le siège du milieu
      const hm = new THREE.Mesh(new THREE.SphereGeometry(.14, 18, 12, 0, Math.PI*2, 0, Math.PI/2), new THREE.MeshStandardMaterial({color:'#e8e0c8', roughness:.4, metalness:.2}));
      hm.position.set(-sgn*.85, c.dashTop - .03, dz0 + .26); D.push(hm);
      const br = new THREE.Mesh(new THREE.CylinderGeometry(.19, .19, .012, 20), hm.material); br.position.copy(hm.position); D.push(br);
    }
  }
  if (id === 'train'){
    // manettes en laiton de la locomotive
    const brass = new THREE.MeshStandardMaterial({color:'#c9a646', metalness:.9, roughness:.3});
    for (const [x, a] of [[-.35, .4], [-.2, -.2], [.3, .3]]){ const l = cyl(T, .012, .22, brass, x, c.dashTop + .1, c.eyeZ + .55, a); const k = new THREE.Mesh(new THREE.SphereGeometry(.03, 12, 8), M.dark); k.position.set(x, c.dashTop + .21, c.eyeZ + .55 + Math.sin(a)*.1); T.add(k); }
    for (const x of [-.5, .5]){ const g = new THREE.Mesh(new THREE.CircleGeometry(.06, 24), new THREE.MeshStandardMaterial({color:'#f4ecd8'})); g.position.set(x, c.dashTop + .15, c.dashZ1 - .02); g.rotation.y = Math.PI; T.add(g); }
  }
}

/* ---------------- fusion : quelques maillages au lieu de centaines ---------------- */
function mergeInto(target, T){
  T.updateMatrixWorld(true);
  const by = new Map();
  T.traverse(o => {
    if (!o.isMesh) return;
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count*2), 2));
    g.applyMatrix4(o.matrixWorld);
    (by.get(o.material) || by.set(o.material, []).get(o.material)).push(g);
  });
  for (const [m, list] of by){
    const g = mergeGeometries(list); if (!g) continue;
    const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; target.add(mesh);
  }
}

/* ---------------- point d'entrée ---------------- */
export function buildInterior(v, spec, c, W, side, g, gIn, left){
  const M = themeMats(spec.id), T = new THREE.Group(), out = {seats:[], glow:M.glow};
  const D = [], dyn = new THREE.Group(); D.group = dyn; D.inside = []; g.add(dyn);
  if (v.prof) carInterior(T, D, out, v, spec, c, W, side, M);
  else if (spec.id === 'bus') busInterior(T, D, out, v, spec, c, W, side, M, left);
  else cabInterior(T, D, out, v, spec, c, W, side, M);
  for (const o of D) dyn.add(o);
  for (const o of D.inside) gIn.add(o);
  mergeInto(g, T);
  // écran central (radar de recul, navigation, radio)
  const [sc, sg] = cv(512, 288), st = texOf(sc); st.wrapS = st.wrapT = THREE.ClampToEdgeWrapping; st.repeat.set(1, 1);
  const dz0 = c.eyeZ + .5, big = spec.id === 'bus' || spec.id === 'truck' || spec.id === 'fire';
  // dans les grands véhicules, l'écran est rapproché du conducteur et tourné vers lui
  const sgn = Math.sign(side || 1), sx = c.center ? .32 : big ? side - sgn*.27 : 0, sw = big ? .3 : .27, ry = big ? -sgn*.35 : 0;
  const sy = c.dashTop + (big ? .1 : .05), sz = dz0 + (big ? .06 : .102);
  const fr = bx(dyn, sw + .02, sw*.58 + .02, .02, M.dark, 0, 0, 0); fr.rotation.order = 'YXZ'; fr.rotation.set(.25, ry, 0); fr.position.set(sx + Math.sin(ry)*.013, sy, sz + Math.cos(ry)*.013);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(sw, sw*.5625), new THREE.MeshBasicMaterial({map:st, toneMapped:false}));
  scr.rotation.order = 'YXZ'; scr.position.set(sx, sy, sz); scr.rotation.set(-.25, Math.PI + ry, 0); dyn.add(scr);
  out.screen = {c:sc, g:sg, t:st};
  // le conducteur, visible depuis l'extérieur à travers les vitres
  const look = spec.id === 'bus' ? {shirt:'#8fb3d9', pants:'#2d3e66', hair:'#3b2416', hat:null} : spec.id === 'police' ? {shirt:'#1f3a6e', pants:'#1f2329', hair:'#2a1b12', hat:'#1a2a4a'} :
    spec.id === 'fire' ? {shirt:'#2b2b2b', pants:'#2b2b2b', hair:'#5a3a22', hat:'#c8141c'} : {shirt:'#2f6f9e', pants:'#2d3e66', hair:'#5a3a22', teen:true};
  if (g === gIn) return out;
  const drv = makePerson({...look, skin:'#f1c8a5'});
  sit(drv, side, c.eyeY - .76, c.eyeZ - .2);
  for (const a of drv.arms){ a.sh.rotation.set(-1.15, 0, a.sd*.15); a.el.rotation.set(-.35, 0, 0); }
  g.add(drv.root); out.driver = drv;
  return out;
}

/* ---------------- affichages ---------------- */
export function drawMeter(o, main, sub, color = '#ff3b30'){
  if (!o.meter) return; const {g, t} = o.meter;
  g.fillStyle = '#050505'; g.fillRect(0, 0, 256, 64);
  g.fillStyle = color; g.font = 'bold 36px ui-monospace, Menlo, monospace'; g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillText(main, 246, 34);
  g.font = 'bold 14px sans-serif'; g.textAlign = 'left'; g.fillStyle = '#f2c230'; g.fillText(sub, 8, 16);
  t.needsUpdate = true;
}
export function drawBusScreen(o, line, name, sub){
  if (!o.busScreen) return; const {g, t} = o.busScreen;
  g.fillStyle = '#05070a'; g.fillRect(0, 0, 512, 128);
  g.fillStyle = '#f2c230'; g.font = '600 24px sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(line, 16, 26);
  g.fillStyle = '#ffffff'; g.font = '600 40px sans-serif'; g.fillText(name.length > 22 ? name.slice(0, 21) + '…' : name, 16, 76);
  g.fillStyle = '#ff9f43'; g.font = '20px sans-serif'; g.fillText(sub, 16, 112);
  t.needsUpdate = true;
}
// d = {time, temp, radar:{front, rear, left, right}, nav:{title, name, dist, bearing, sub}, music, speed, place}
export function drawScreen(o, d){
  if (!o.screen) return; const {g, t} = o.screen, Wd = 512, Hd = 288;
  const bgc = g.createLinearGradient(0, 0, 0, Hd); bgc.addColorStop(0, '#0d1520'); bgc.addColorStop(1, '#070a0f'); g.fillStyle = bgc; g.fillRect(0, 0, Wd, Hd);
  g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(0, 0, Wd, 36);
  g.font = '600 20px sans-serif'; g.textBaseline = 'middle'; g.fillStyle = '#e8edf2'; g.textAlign = 'left'; g.fillText(d.time || '', 14, 19);
  g.textAlign = 'right'; g.fillStyle = '#9fb0c2'; g.fillText(d.temp || '', Wd - 14, 19);
  g.textAlign = 'center';
  if (d.radar){
    // vue de dessus de la voiture avec les capteurs, comme dans une vraie voiture
    const r = d.radar, cx = Wd/2, cy = 160, cw = 54, ch = 110, col = x => x < .5 ? '#ff4d3d' : x < 1.2 ? '#ff9f2a' : x < 3 ? '#f2d03a' : 'rgba(255,255,255,.12)';
    g.fillStyle = '#c9d1da'; g.beginPath(); g.roundRect(cx - cw/2, cy - ch/2, cw, ch, 14); g.fill();
    g.fillStyle = '#26323e'; g.fillRect(cx - cw/2 + 7, cy - ch/2 + 22, cw - 14, 22); g.fillRect(cx - cw/2 + 7, cy + ch/2 - 34, cw - 14, 16);
    g.lineWidth = 7; g.lineCap = 'round';
    for (let k = 0; k < 3; k++){
      const lvF = r.front < .5 ? 3 : r.front < 1.2 ? 2 : r.front < 3 ? 1 : 0, lvR = r.rear < .5 ? 3 : r.rear < 1.2 ? 2 : r.rear < 3 ? 1 : 0;
      g.strokeStyle = lvF >= 3 - k ? col(r.front) : 'rgba(255,255,255,.1)'; g.beginPath(); g.arc(cx, cy - ch/2 + 10, 34 + k*16, -Math.PI*.78, -Math.PI*.22); g.stroke();
      g.strokeStyle = lvR >= 3 - k ? col(r.rear) : 'rgba(255,255,255,.1)'; g.beginPath(); g.arc(cx, cy + ch/2 - 10, 34 + k*16, Math.PI*.22, Math.PI*.78); g.stroke();
    }
    g.strokeStyle = col(r.left); g.beginPath(); g.moveTo(cx + cw/2 + 14, cy - 30); g.lineTo(cx + cw/2 + 14, cy + 30); g.stroke();
    g.strokeStyle = col(r.right); g.beginPath(); g.moveTo(cx - cw/2 - 14, cy - 30); g.lineTo(cx - cw/2 - 14, cy + 30); g.stroke();
    const f = x => x < 3 ? x.toFixed(1) + ' m' : '—';
    g.font = '600 22px sans-serif'; g.fillStyle = '#e8edf2'; g.textAlign = 'left'; g.fillText('Avant ' + f(r.front), 20, 120); g.fillText('Arrière ' + f(r.rear), 20, 210);
  } else if (d.nav){
    const n = d.nav, ax = 96, ay = 160;
    g.save(); g.translate(ax, ay); g.rotate(n.bearing || 0);
    g.fillStyle = '#f2c230'; g.beginPath(); g.moveTo(0, -46); g.lineTo(32, 10); g.lineTo(10, 4); g.lineTo(10, 44); g.lineTo(-10, 44); g.lineTo(-10, 4); g.lineTo(-32, 10); g.closePath(); g.fill(); g.restore();
    g.textAlign = 'left'; g.fillStyle = '#9fb0c2'; g.font = '18px sans-serif'; g.fillText(n.title || '', 176, 92);
    g.fillStyle = '#ffffff'; g.font = '600 28px sans-serif'; const nm = n.name || ''; g.fillText(nm.length > 20 ? nm.slice(0, 19) + '…' : nm, 176, 132);
    g.fillStyle = '#f2c230'; g.font = '600 40px sans-serif'; g.fillText(n.dist || '', 176, 186);
    g.fillStyle = '#9fb0c2'; g.font = '18px sans-serif'; g.fillText(n.sub || '', 176, 232);
  } else {
    // rue actuelle, ville, limitation et radio
    g.textAlign = 'left'; g.fillStyle = '#9fb0c2'; g.font = '18px sans-serif'; g.fillText('Tu roules sur', 24, 82);
    let st = d.street || d.city || ''; g.fillStyle = '#ffffff'; let fs = 34; g.font = `600 ${fs}px sans-serif`;
    while (g.measureText(st).width > (d.limit ? 360 : 460) && fs > 20){ fs -= 2; g.font = `600 ${fs}px sans-serif`; }
    if (g.measureText(st).width > (d.limit ? 360 : 460)) st = st.slice(0, 24) + '…';
    g.fillText(st, 24, 124);
    g.fillStyle = '#9fb0c2'; g.font = '20px sans-serif'; g.fillText(d.street ? d.city : '', 24, 160);
    if (d.limit){
      g.fillStyle = '#f7f7f4'; g.beginPath(); g.arc(Wd - 70, 118, 46, 0, 7); g.fill();
      g.strokeStyle = '#c8102e'; g.lineWidth = 11; g.beginPath(); g.arc(Wd - 70, 118, 40, 0, 7); g.stroke();
      g.fillStyle = '#151515'; g.textAlign = 'center'; g.font = '600 32px sans-serif'; g.fillText(d.limit, Wd - 70, 120);
    }
    g.textAlign = 'left'; g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(0, Hd - 64, Wd, 64);
    g.fillStyle = d.music ? '#f2c230' : '#5d6b7a'; g.font = '20px sans-serif'; g.fillText(d.music ? 'Radio  ·  ' + d.music : 'Radio en pause', 24, Hd - 32);
    g.textAlign = 'right'; g.fillStyle = '#e8edf2'; g.font = '600 24px sans-serif'; g.fillText((d.speed ?? 0) + ' km/h', Wd - 24, Hd - 32);
  }
  t.needsUpdate = true;
}

/* ---------------- poste de pilotage de la moto ---------------- */
// guidon qui tourne, poignées, gants, rétroviseurs, écran couleur, petite bulle, fourche
export function buildMoto(v, g, color){
  const M = themeMats('sport'), out = {mirrors:[]};
  const rub = new THREE.MeshStandardMaterial({color:'#121214', roughness:.9}), glove = new THREE.MeshStandardMaterial({color:'#1e2a44', roughness:.8});
  const body = new THREE.MeshPhysicalMaterial({color, metalness:.5, roughness:.3, clearcoat:1});
  const bars = new THREE.Group(); bars.position.set(0, 1.27, .52); g.add(bars); out.bars = bars;
  // fourche et té de fourche
  for (const s of [-1, 1]){ const f = cyl(bars, .022, .62, M.chrome, s*.1, -.28, .08, -.32); f.rotation.x = -.32; }
  bx(bars, .3, .03, .1, M.dark, 0, .0, .0);
  // guidon, poignées, leviers, gants
  cyl(bars, .014, .62, M.dark, 0, .04, -.07, 0, Math.PI/2);
  for (const s of [-1, 1]){
    cyl(bars, .016, .05, M.dark, s*.06, .02, -.05);
    cyl(bars, .021, .12, rub, s*.29, .04, -.07, 0, Math.PI/2);
    const lv = bx(bars, .16, .008, .02, M.chrome, s*.25, .045, -.0); lv.rotation.y = -s*.15;
    const h = cu(bars, .1, .06, .11, glove, s*.29, .065, -.08, 0, .5); h.rotation.z = -s*.15;
    cu(bars, .04, .035, .06, glove, s*.25, .07, -.12, 0, .5);
    // rétroviseurs sur leurs tiges
    beam(bars, new THREE.Vector3(s*.22, .05, -.05), new THREE.Vector3(s*.3, .27, .02), .012, M.dark);
    bx(bars, .14, .085, .04, M.dark, s*.31, .3, .03);
    const mg = new THREE.Mesh(new THREE.PlaneGeometry(.125, .07), new THREE.MeshStandardMaterial({color:'#9fb4c8', metalness:1, roughness:.05}));
    mg.position.set(s*.31, .3, .008); mg.rotation.y = Math.PI; bars.add(mg); out.mirrors.push(mg);
  }
  // tableau de bord : écran couleur dans son carénage
  const cl = new THREE.Group(); cl.position.set(0, .13, .03); cl.rotation.x = -.55; bars.add(cl);
  bx(cl, .25, .16, .05, body, 0, 0, .02);
  bx(cl, .23, .14, .01, M.dark, 0, 0, -.006);
  const [sc, sg] = cv(512, 288), st = texOf(sc); st.wrapS = st.wrapT = THREE.ClampToEdgeWrapping; st.repeat.set(1, 1);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(.21, .118), new THREE.MeshBasicMaterial({map:st, toneMapped:false})); scr.position.z = -.012; scr.rotation.y = Math.PI; cl.add(scr);
  out.screen = {c:sc, g:sg, t:st};
  // voyants
  [['#2bd24c', -.08], ['#2a7cff', -.04], ['#ffb02e', .04], ['#ff2a1a', .08]].forEach(([c2, x]) => bx(cl, .018, .01, .006, new THREE.MeshBasicMaterial({color:c2, toneMapped:false}), x, .08, -.008));
  // petite bulle teintée
  const bub = new THREE.Mesh(new THREE.PlaneGeometry(.3, .2), M.tint); bub.position.set(0, .32, .14); bub.rotation.x = -.35; bars.add(bub);
  bx(bars, .3, .015, .015, body, 0, .225, .105, -.35);
  // aiguille fictive (la vitesse est affichée sur l'écran)
  out.needle = new THREE.Group(); g.add(out.needle);
  return out;
}
