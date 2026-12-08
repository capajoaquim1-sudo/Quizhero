// PNJ : circulation automobile et piétons
import * as THREE from 'three';
import { state, scene, player, mulberry, clamp, QUALITY } from './core.js?v=28';
import { roadNet, ROAD_SPEED, tiles, signals, lightPhase, insideAnyBuilding } from './world.js?v=28';
import { buildNpcCar, NPC_HEAD, NPC_TAIL } from './vehicles.js?v=28';

const rnd = mulberry(Date.now() & 0xffff);
export const cars = [];
const peds = [];
let hooks = {honk(){}, ground(){ return null; }};
export function setNpcHooks(h){ hooks = h; }

/* ------------------------- outils de parcours ------------------------- */
function segPts(a){
  const p = a.rd.pts, i = a.i;
  return a.dir > 0 ? [p[2*i], p[2*i+1], p[2*i+2], p[2*i+3]] : [p[2*i+2], p[2*i+3], p[2*i], p[2*i+1]];
}
function options(a, ok){
  const vb = a.dir > 0 ? a.i + 1 : a.i, key = a.rd.keys[vb], list = roadNet.graph.get(key) || [], out = [];
  const [ax, az, bx, bz] = segPts(a), h0 = Math.atan2(bx - ax, bz - az);
  for (const {rd, k} of list){
    if (!ok(rd)) continue;
    const cand = [];
    if (k + 1 < rd.n && !(rd === a.rd && k === a.i && a.dir < 0)) cand.push({rd, i:k, dir:1});
    if (k - 1 >= 0 && (!rd.oneway || a.ped) && !(rd === a.rd && k - 1 === a.i && a.dir > 0)) cand.push({rd, i:k - 1, dir:-1});
    for (const c of cand){
      const [cx, cz, dx, dz] = segPts(c); let d = Math.atan2(dx - cx, dz - cz) - h0; d = Math.atan2(Math.sin(d), Math.cos(d));
      c.turn = d; c.w = 1 + 3*Math.max(0, Math.cos(d)); out.push(c);
    }
  }
  return out;
}
function choose(opts){
  let s = 0; for (const o of opts) s += o.w; let r = rnd()*s;
  for (const o of opts){ r -= o.w; if (r <= 0) return o; } return opts[opts.length - 1];
}
const carRoad = rd => rd.drive && rd.kind !== 'pedestrian' && rd.w >= 4;
const pedRoad = rd => (rd.drive && rd.sidewalk) || (rd.foot && rd.kind !== 'track');
function randomStart(ok, minD, maxD){
  const R = roadNet.roads; if (!R.length) return null;
  for (let t = 0; t < 30; t++){
    const rd = R[Math.floor(rnd()*R.length)]; if (!ok(rd) || rd.n < 2) continue;
    const i = Math.floor(rnd()*(rd.n - 1)), x = rd.pts[2*i], z = rd.pts[2*i+1], d = Math.hypot(x - player.x, z - player.z);
    if (d < minD || d > maxD) continue;
    return {rd, i, dir: rd.oneway ? 1 : (rnd() < .5 ? 1 : -1), s:0};
  }
  return null;
}

// hauteur du sol (collines) en mode photos 3D
function groundY(a, dt){
  if ((a.gT -= dt) > 0) return;
  const h = hooks.ground(a.x, a.z, a.y);
  if (h === undefined) return;            // pas de budget ce tour-ci
  a.gT = .35 + rnd()*.2;
  if (h === null){ if (!state.photoReady) a.y = 0; return; }
  // pas de saut sur les bosses de la photo : on monte doucement, on descend un peu plus vite
  a.y = Math.abs(h - a.y) > 6 ? h : a.y + clamp(h - a.y, -.5, .25);
}

/* ------------------------------ voitures ------------------------------ */
function spawnCar(){
  const st = randomStart(carRoad, 70, 260); if (!st) return;
  const big = ['primary', 'secondary', 'trunk'].includes(st.rd.kind);
  const r = rnd();
  const kind = big && r < .07 ? 'bus' : state.place?.id === 'newyork' && r < .3 ? 'taxi' : r < .45 ? 'sedan' : r < .68 ? 'hatch' : r < .88 ? 'suv' : 'van';
  const v = buildNpcCar(kind, rnd);
  const c = {...st, y:player.y, gT:0, v, len:v.len, wid:v.wid, speed:0, vmax:(ROAD_SPEED[st.rd.kind] || 8)*(.85 + rnd()*.25), x:0, z:0, h:0, wait:0, honked:0, next:null};
  place(c, true);
  cars.push(c);
}
function laneOff(c){ return c.rd.oneway ? 0 : Math.min(c.rd.w/4, 1.9)*(state.driveLeft ? -1 : 1); }
function place(c, snap){
  const [ax, az, bx, bz] = segPts(c), L = Math.hypot(bx - ax, bz - az) || 1, t = clamp(c.s/L, 0, 1);
  const fx = (bx - ax)/L, fz = (bz - az)/L, o = c.ped ? c.off : laneOff(c);
  const x = ax + (bx - ax)*t - fz*o, z = az + (bz - az)*t + fx*o;
  const th = Math.atan2(fx, fz);
  if (snap){ c.h = th; c.x = x; c.z = z; }
  else { let d = th - c.h; d = Math.atan2(Math.sin(d), Math.cos(d)); c.h += d*Math.min(1, lastDt*(c.ped ? 8 : 5)); c.x = x; c.z = z; }
  return L;
}
let lastDt = .016;
/* ---- virages en courbe pour les voitures (au lieu de pivoter d'un coup) ---- */
const laneOffRd = rd => rd.oneway ? 0 : Math.min(rd.w/4, 1.9)*(state.driveLeft ? -1 : 1);
function segInfo(a){ const [ax, az, bx, bz] = segPts(a), L = Math.hypot(bx - ax, bz - az) || 1; return {ax, az, L, fx:(bx - ax)/L, fz:(bz - az)/L, o:laneOffRd(a.rd)}; }
const ptOn = (S, s) => [S.ax + S.fx*s - S.fz*S.o, S.az + S.fz*s + S.fx*S.o];
function buildCurve(c){
  const A = segInfo(c), B = segInfo(c.next), Rin = Math.min(7, A.L*.45), Rout = Math.min(7, B.L*.45);
  if (Rin < .5 || Rout < .5) return null;
  const P0 = ptOn(A, A.L - Rin), P2 = ptOn(B, Rout), a1 = ptOn(A, A.L), a2 = ptOn(B, 0), cr = A.fx*B.fz - A.fz*B.fx;
  let P1;
  if (Math.abs(cr) < .08) P1 = [(P0[0] + P2[0])/2, (P0[1] + P2[1])/2];
  else { const t = ((a2[0] - a1[0])*B.fz - (a2[1] - a1[1])*B.fx)/cr; P1 = [a1[0] + A.fx*t, a1[1] + A.fz*t]; }
  return {P0, P1, P2, Rin, Rout, tot:Rin + Rout, for:c.next, rd:c.next.rd, i:c.next.i, dir:c.next.dir};
}
function bez(C, u){
  u = clamp(u, 0, 1); const a = (1 - u)*(1 - u), b = 2*(1 - u)*u, d = u*u;
  return [a*C.P0[0] + b*C.P1[0] + d*C.P2[0], a*C.P0[1] + b*C.P1[1] + d*C.P2[1],
    2*(1 - u)*(C.P1[0] - C.P0[0]) + 2*u*(C.P2[0] - C.P1[0]), 2*(1 - u)*(C.P1[1] - C.P0[1]) + 2*u*(C.P2[1] - C.P1[1])];
}
function placeCar(c, dt){
  const S = segInfo(c); let x, z, hx, hz;
  if (c.curve && c.curve.rd === c.rd && c.curve.i === c.i && c.curve.dir === c.dir && c.s < c.curve.Rout){
    [x, z, hx, hz] = bez(c.curve, (c.curve.Rin + c.s)/c.curve.tot);          // sortie du virage
  } else {
    if (c.next && typeof c.next === 'object' && (!c.curveNext || c.curveNext.for !== c.next) && S.L - c.s < 8) c.curveNext = buildCurve(c);
    const C = c.curveNext && c.curveNext.for === c.next ? c.curveNext : null;
    if (C && S.L - c.s < C.Rin) [x, z, hx, hz] = bez(C, (c.s - (S.L - C.Rin))/C.tot);   // entrée du virage
    else { [x, z] = ptOn(S, Math.min(c.s, S.L)); hx = S.fx; hz = S.fz; }
  }
  const th = Math.atan2(hx, hz); let d = th - c.h; d = Math.atan2(Math.sin(d), Math.cos(d));
  const nh = c.h + d*Math.min(1, dt*14);
  // roues avant qui braquent selon le virage
  const steer = clamp((nh - c.h)/Math.max(dt, .001)*2.6/Math.max(c.speed, 1.5), -.6, .6);
  c.steer = (c.steer || 0) + (steer - (c.steer || 0))*Math.min(1, dt*8);
  c.h = nh; c.x = x; c.z = z;
}
function removeCar(k){ const c = cars[k]; scene.remove(c.v.root); c.v.root.traverse(o => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); }); cars.splice(k, 1); }

function updateCars(dt){
  const q = QUALITY[state.quality];
  if (cars.length < q.cars && roadNet.roads.length && rnd() < .3) spawnCar();
  for (let k = cars.length - 1; k >= 0; k--){
    const c = cars[k];
    if (!tiles.has(c.rd.tile) || Math.hypot(c.x - player.x, c.z - player.z) > 340){ removeCar(k); continue; }
    if (!c.next){ const o = options(c, carRoad); c.next = o.length ? choose(o) : (c.rd.oneway ? 'end' : 'uturn'); }
    const [ax, az, bx, bz] = segPts(c), L = Math.hypot(bx - ax, bz - az) || 1, left = L - c.s;
    const fx = Math.sin(c.h), fz = Math.cos(c.h);
    let target = c.vmax;
    if (c.next === 'uturn' || (c.next !== 'end' && Math.abs(c.next.turn) > .5)) target = Math.min(target, 3.5 + left*.5);
    // véhicule ou joueur devant
    let blockedByPlayer = false;
    const check = (ox, oz, olen) => {
      const rx = ox - c.x, rz = oz - c.z, along = rx*fx + rz*fz, lat = rx*fz - rz*fx;
      if (along > 0 && along < 8 + c.speed*1.6 && Math.abs(lat) < 2.1){ const gap = along - (c.len + olen)/2 - 1.8; target = Math.min(target, Math.max(0, gap*1.1)); return true; }
      return false;
    };
    for (const o of cars) if (o !== c && Math.abs(o.x - c.x) < 30 && Math.abs(o.z - c.z) < 30) check(o.x, o.z, o.len);
    if (check(player.x, player.z, state.vehicle.len)) blockedByPlayer = true;
    for (const p of peds) if (Math.abs(p.x - c.x) < 14 && Math.abs(p.z - c.z) < 14){
      const rx = p.x - c.x, rz = p.z - c.z, along = rx*fx + rz*fz, lat = rx*fz - rz*fx;
      if (along > 0 && along < 9 && Math.abs(lat) < 1.6) target = Math.min(target, Math.max(0, along - c.len/2 - 1.5));
    }
    // feux rouges
    for (const s of signals){
      if (Math.abs(s.cx - c.x) > 30 || Math.abs(s.cz - c.z) > 30) continue;
      if (s.fx*fx + s.fz*fz < .75) continue;
      const rx = s.cx - c.x, rz = s.cz - c.z, along = rx*fx + rz*fz, lat = rx*fz - rz*fx;
      if (along < c.len/2 - .5 || along > 30 || Math.abs(lat) > c.rd.w/2 + 3) continue;
      const ph = lightPhase(s.axis);
      if (ph === 0 || (ph === 1 && along > 9)) target = Math.min(target, Math.max(0, (along - c.len/2 - 3.5)*.9));
    }
    c.braking = target < c.speed - .5;
    c.speed += clamp(target - c.speed, -7*dt, 2.6*dt);
    if (c.speed < 0) c.speed = 0;
    c.wait = blockedByPlayer && c.speed < .3 ? c.wait + dt : 0;
    if (c.wait > 2.5 && performance.now() - c.honked > 4000){ c.honked = performance.now(); hooks.honk(Math.hypot(c.x - player.x, c.z - player.z)); }
    c.s += c.speed*dt;
    const Lc = segInfo(c).L;
    if (c.s > Lc){
      c.s -= Lc;
      if (c.next === 'end') c.dead = true;
      else if (c.next === 'uturn'){
        // cul-de-sac : loin de toi la voiture disparaît, sinon elle fait demi-tour en douceur
        if (Math.hypot(c.x - player.x, c.z - player.z) > 45) c.dead = true; else { c.dir = -c.dir; c.s = 0; }
        c.curve = null;
      } else { c.curve = c.curveNext && c.curveNext.for === c.next ? c.curveNext : null; c.rd = c.next.rd; c.i = c.next.i; c.dir = c.next.dir; }
      c.next = null; c.curveNext = null;
    }
    if (c.dead){ removeCar(k); continue; }
    placeCar(c, dt);
    groundY(c, dt);
    c.v.root.position.set(c.x, c.y, c.z); c.v.root.rotation.y = c.h;
    for (const w of c.v.wheels){ w.rotation.x += c.speed*dt/w.userData.r; if (w.userData.front) w.rotation.y = c.steer || 0; }
  }
  NPC_HEAD.emissiveIntensity = .2 + state.night*2.5;
  NPC_TAIL.emissiveIntensity = .3 + state.night*1.6;
}
export function carObstacles(){ return cars; }
export function bumpCar(c){ c.speed = 0; c.wait = 3; }

/* ------------------------------ piétons ------------------------------ */
const PARTS = (() => {
  const leg = new THREE.CapsuleGeometry(.072, .7, 4, 10); leg.translate(0, -.43, 0);
  const arm = new THREE.CapsuleGeometry(.048, .52, 4, 8); arm.translate(0, -.31, 0);
  const torso = new THREE.CapsuleGeometry(.16, .3, 6, 12); torso.scale(1.3, 1, .78);
  const head = new THREE.SphereGeometry(.115, 16, 12); head.scale(1, 1.12, 1);
  const hair = new THREE.SphereGeometry(.123, 14, 10, 0, Math.PI*2, 0, Math.PI*.55);
  return {leg, arm, torso, head, hair};
})();
const SKIN = ['#f1c9a5', '#e0ac85', '#c68a5f', '#8d5a3b', '#5c3a26', '#f6d7bf'];
const TOP = ['#c0392b', '#2c3e50', '#27ae60', '#f39c12', '#8e44ad', '#ecf0f1', '#1f2d3d', '#d35400', '#16a085', '#7f8c8d', '#e84393', '#0984e3', '#fdcb6e'];
const BOTTOM = ['#24384f', '#1b1b1b', '#3e4a5a', '#b9a684', '#5a4636', '#2f3542'];
const HAIR = ['#1b1b1b', '#3b2a1e', '#6b4a2b', '#c9a15b', '#8a8a8a', '#b5461f'];
let pedMesh = null;
const MAXP = 90;
function initPedMeshes(){
  if (pedMesh) return;
  const mk = (geo) => { const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({roughness:.8}), MAXP*2); m.castShadow = true; m.count = 0; m.frustumCulled = false; scene.add(m); return m; };
  pedMesh = {leg:mk(PARTS.leg), arm:mk(PARTS.arm), torso:mk(PARTS.torso), head:mk(PARTS.head), hair:mk(PARTS.hair)};
}
function spawnPed(){
  const st = randomStart(pedRoad, 25, 150); if (!st) return;
  const kid = rnd() < .18;
  const p = {...st, ped:true, side: rnd() < .5 ? 1 : -1, speed:(kid ? 1.5 : 1.15) + rnd()*.5, phase:rnd()*6, x:0, z:0, h:0,
    scale: kid ? .62 + rnd()*.1 : .92 + rnd()*.16, dx:0, dz:0, jump:0, chk:0, y:player.y, gT:0,
    col:{skin:new THREE.Color(SKIN[Math.floor(rnd()*SKIN.length)]), top:new THREE.Color(TOP[Math.floor(rnd()*TOP.length)]),
      bottom:new THREE.Color(BOTTOM[Math.floor(rnd()*BOTTOM.length)]), hair:new THREE.Color(HAIR[Math.floor(rnd()*HAIR.length)])}};
  setPedOffset(p); place(p, true);
  if (insideAnyBuilding(p.x, p.z)) return;
  peds.push(p);
}
function setPedOffset(p){ p.off = p.rd.drive ? p.side*(p.rd.w/2 + 1.5) : (rnd() - .5)*p.rd.w*.5; }
const m4 = new THREE.Matrix4(), mR = new THREE.Matrix4(), mP = new THREE.Matrix4(), mS = new THREE.Matrix4();
function updatePeds(dt){
  initPedMeshes();
  const q = QUALITY[state.quality];
  if (peds.length < Math.min(q.peds, MAXP) && roadNet.roads.length && rnd() < .5) spawnPed();
  const pfx = Math.sin(player.h), pfz = Math.cos(player.h);
  for (let k = peds.length - 1; k >= 0; k--){
    const p = peds[k];
    if (!tiles.has(p.rd.tile) || Math.hypot(p.x - player.x, p.z - player.z) > 200){ peds.splice(k, 1); continue; }
    // esquive du véhicule du joueur
    const rx = p.x - player.x, rz = p.z - player.z, along = rx*pfx*Math.sign(player.v || 1) + rz*pfz*Math.sign(player.v || 1), lat = rx*pfz - rz*pfx;
    if (Math.abs(player.v) > 1.2 && along > 0 && along < 4 + Math.abs(player.v)*.6 && Math.abs(lat) < state.vehicle.wid/2 + 1.2 && p.jump <= 0){
      const s = lat >= 0 ? 1 : -1; p.dx += pfz*s*2.6; p.dz += -pfx*s*2.6; p.jump = .5;
    }
    p.jump = Math.max(0, p.jump - dt);
    p.dx *= Math.pow(.6, dt); p.dz *= Math.pow(.6, dt);
    const stop = p.jump > 0 ? 0 : 1;
    p.s += p.speed*dt*stop;
    if (p.s > place(p, false)){
      p.s = 0;
      const o = options(p, pedRoad);
      if (o.length){ const c = choose(o); p.rd = c.rd; p.i = c.i; p.dir = c.dir; setPedOffset(p); } else p.dir = -p.dir;
    }
    place(p, false);
    if ((p.chk -= dt) < 0){ p.chk = .4; if (insideAnyBuilding(p.x, p.z)){ p.off *= .5; if (Math.abs(p.off) < .5) p.dir = -p.dir; } }
    p.x += p.dx; p.z += p.dz;
    groundY(p, dt);
    p.phase += dt*p.speed*5.2*stop;
  }
  // matrices des membres
  const M = pedMesh; let n = 0;
  for (const p of peds){
    const sw = Math.sin(p.phase)*.55, y = p.jump > 0 ? Math.sin(p.jump/.5*Math.PI)*.45 : Math.abs(Math.sin(p.phase))*.03;
    m4.makeRotationY(p.h).setPosition(p.x, p.y + y, p.z); m4.multiply(mS.makeScale(p.scale, p.scale, p.scale));
    const put = (mesh, idx, px, py, pz, rot, color) => {
      mP.makeTranslation(px, py, pz); if (rot) mP.multiply(mR.makeRotationX(rot));
      mesh.setMatrixAt(idx, mP.premultiply(m4)); mesh.setColorAt(idx, color);
    };
    put(M.leg, 2*n, -.1, .9, 0, sw, p.col.bottom); put(M.leg, 2*n + 1, .1, .9, 0, -sw, p.col.bottom);
    put(M.arm, 2*n, -.27, 1.48, 0, -sw*.8, p.col.top); put(M.arm, 2*n + 1, .27, 1.48, 0, sw*.8, p.col.top);
    put(M.torso, n, 0, 1.2, 0, 0, p.col.top); put(M.head, n, 0, 1.66, 0, 0, p.col.skin); put(M.hair, n, 0, 1.69, 0, 0, p.col.hair);
    n++;
  }
  M.leg.count = M.arm.count = 2*n; M.torso.count = M.head.count = M.hair.count = n;
  for (const k in M){ M[k].instanceMatrix.needsUpdate = true; if (M[k].instanceColor) M[k].instanceColor.needsUpdate = true; }
}
export function pedList(){ return peds; }

export function updateNpc(dt){ lastDt = dt; updateCars(dt); updatePeds(dt); }
export function clearNpc(){ for (let k = cars.length - 1; k >= 0; k--) removeCar(k); peds.length = 0; }
