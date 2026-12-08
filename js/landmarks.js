// Monuments construits à la main : Tour Eiffel, Jet d'eau de Genève
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene, state, U, toLocal } from './core.js?v=27';

const LANDMARKS = [
  {id:'eiffel', lat:48.85826, lon:2.29450, exclude:70, build:buildEiffel},
  {id:'jet',    lat:46.20736, lon:6.15592, exclude:0,  build:buildJet},
];
let active = [];

export function landmarkExcludes(x, z){
  for (const l of active) if (l.exclude && Math.hypot(x - l.x, z - l.z) < l.exclude) return true;
  return false;
}
export function buildLandmarks(){
  clearLandmarks();
  for (const L of LANDMARKS){
    const [x, z] = toLocal(L.lat, L.lon);
    if (Math.hypot(x, z) > 8000) continue;
    const obj = L.build(); obj.position.set(x, 0, z); scene.add(obj);
    active.push({...L, x, z, obj});
  }
}
export function setLandmarksVisible(v){ for (const l of active) l.obj.visible = v; }
export function clearLandmarks(){ for (const l of active) scene.remove(l.obj); active = []; }
export function updateLandmarks(){
  for (const l of active) l.obj.userData.update?.();
}

/* ---------------- Tour Eiffel (treillis métallique procédural) ---------------- */
const UPV = new THREE.Vector3(0, 1, 0);
function beam(list, a, b, th){
  const d = new THREE.Vector3().subVectors(b, a), L = d.length(); if (L < .01) return;
  const g = new THREE.BoxGeometry(th, L, th);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UPV, d.normalize()));
  g.translate((a.x + b.x)/2, (a.y + b.y)/2, (a.z + b.z)/2);
  list.push(g);
}
function buildEiffel(){
  const prof = [[0, 62], [57, 37], [115, 21], [180, 12.5], [240, 7.5], [276, 5.2], [300, 2.2]];
  const hw = y => { for (let k = 0; k < prof.length - 1; k++){ const [y0, w0] = prof[k], [y1, w1] = prof[k+1]; if (y <= y1){ const t = (y - y0)/(y1 - y0); return w0 + (w1 - w0)*Math.pow(t, .85); } } return 2.2; };
  const legW = y => y < 57 ? 15 - y*.1 : y < 115 ? 9 - (y - 57)*.06 : Math.max(1.2, 5.5 - (y - 115)*.025);
  const parts = [], corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  const P = (sx, sz, y, off = 0) => new THREE.Vector3(sx*(hw(y) - off), y, sz*(hw(y) - off));
  const levels = []; for (let y = 0; y < 276; y += y < 60 ? 5 : y < 120 ? 6 : 8) levels.push(y); levels.push(276);
  for (let li = 0; li < levels.length - 1; li++){
    const y0 = levels[li], y1 = levels[li + 1];
    for (const [sx, sz] of corners){
      // 4 montants par pilier
      const w0 = legW(y0)/2, w1 = legW(y1)/2;
      for (const [ox, oz] of [[0, 0], [1, 0], [0, 1], [1, 1]]){
        const a = P(sx, sz, y0); a.x -= sx*ox*w0*2; a.z -= sz*oz*w0*2;
        const b = P(sx, sz, y1); b.x -= sx*ox*w1*2; b.z -= sz*oz*w1*2;
        beam(parts, a, b, y0 < 115 ? .9 : .6);
      }
      // croisillons du pilier
      const a = P(sx, sz, y0), b = P(sx, sz, y1);
      const a2 = a.clone(); a2.x -= sx*w0*2; const b2 = b.clone(); b2.x -= sx*w1*2;
      beam(parts, a, b2, .35); beam(parts, a2, b, .35);
      const a3 = a.clone(); a3.z -= sz*w0*2; const b3 = b.clone(); b3.z -= sz*w1*2;
      beam(parts, a, b3, .35); beam(parts, a3, b, .35);
    }
    // croisillons entre piliers au-dessus du 1er étage
    if (y0 >= 57) for (let c = 0; c < 4; c++){
      const [sx, sz] = corners[c], [tx, tz] = corners[(c + 1) % 4];
      beam(parts, P(sx, sz, y0), P(tx, tz, y1), .3); beam(parts, P(tx, tz, y0), P(sx, sz, y1), .3);
    }
  }
  // arches de la base
  for (let c = 0; c < 4; c++){
    const [sx, sz] = corners[c], [tx, tz] = corners[(c + 1) % 4];
    let prev = null;
    for (let k = 0; k <= 20; k++){
      const t = k/20, ang = t*Math.PI, y = 8 + Math.sin(ang)*31;
      const a = P(sx, sz, y, legW(y)/2), b = P(tx, tz, y, legW(y)/2);
      const p = a.lerp(b, t);
      if (prev) beam(parts, prev, p, 1.1); prev = p;
    }
  }
  // plateformes
  for (const [y, h] of [[57, 5], [115, 3.5], [276, 3]]){
    const w = hw(y)*2 + 4, g = new THREE.BoxGeometry(w, h, w); g.translate(0, y + h/2, 0); parts.push(g);
    for (let k = 0; k < 40; k++){ const a = k/40*Math.PI*2, r = w/2, g2 = new THREE.BoxGeometry(.3, 1.2, .3); g2.translate(Math.cos(a)*r*.98, y + h + .6, Math.sin(a)*r*.98); parts.push(g2); }
  }
  const tip = new THREE.CylinderGeometry(.4, 1.8, 24, 8); tip.translate(0, 300 + 12, 0); parts.push(tip);
  const top = new THREE.BoxGeometry(6, 10, 6); top.translate(0, 281, 0); parts.push(top);
  const geo = mergeGeometries(parts.map(g => g.toNonIndexed()));
  const mat = new THREE.MeshStandardMaterial({color:'#6f5a43', metalness:.55, roughness:.55, emissive:'#ffad3d', emissiveIntensity:0});
  const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = true; mesh.receiveShadow = true;
  const grp = new THREE.Group(); grp.add(mesh);
  // scintillement (5 premières minutes de chaque heure, la nuit)
  const N = 900, pos = new Float32Array(N*3), rnd = new Float32Array(N);
  for (let k = 0; k < N; k++){ const y = Math.random()*290, s = hw(y), side = Math.floor(Math.random()*4), t = Math.random()*2 - 1;
    const [sx, sz] = corners[side]; pos[3*k] = side % 2 ? sx*s : t*s; pos[3*k+1] = y; pos[3*k+2] = side % 2 ? t*s : sz*s; rnd[k] = Math.random(); }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); pg.setAttribute('rnd', new THREE.BufferAttribute(rnd, 1));
  const pm = new THREE.ShaderMaterial({uniforms:{uTime:U.uTime, uOn:{value:0}}, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
    vertexShader:`uniform float uTime; uniform float uOn; attribute float rnd; varying float vA;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        vA = uOn * step(0.82, fract(sin(floor(uTime * 12.0) * 0.37 + rnd * 91.0) * 43758.5));
        gl_PointSize = 900.0 / -mv.z; }`,
    fragmentShader:`varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); if (vA < 0.01 || d > 0.5) discard; gl_FragColor = vec4(vec3(1.6, 1.6, 1.8) * (1.0 - d*2.0), vA); }`});
  const sparkle = new THREE.Points(pg, pm); sparkle.frustumCulled = false; grp.add(sparkle);
  grp.userData.update = () => {
    mat.emissiveIntensity = state.night*.9;
    const m = new Date().getMinutes(); pm.uniforms.uOn.value = state.night > .5 && m < 5 ? 1 : 0;
  };
  return grp;
}

/* ---------------- Jet d'eau (particules animées dans le shader) ---------------- */
function buildJet(){
  const grp = new THREE.Group();
  const N = 6000, rnd = new Float32Array(N*3);
  for (let k = 0; k < N*3; k++) rnd[k] = Math.random();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N*3), 3));
  g.setAttribute('rnd', new THREE.BufferAttribute(rnd, 3));
  const m = new THREE.ShaderMaterial({uniforms:{uTime:U.uTime, uNight:U.uNight}, transparent:true, depthWrite:false,
    vertexShader:`uniform float uTime; attribute vec3 rnd; varying float vA;
      void main(){
        float T = 10.6, t = mod(uTime + rnd.x * T, T);
        float spread = 1.0 + t * 0.35;
        vec3 v = vec3((rnd.y - 0.5) * 2.2, 52.0 * (0.9 + rnd.z * 0.1), (rnd.z - 0.5) * 2.2);
        vec3 p = v * t + vec3(t * t * 0.55, -4.9 * t * t, t * t * 0.15);
        p.xz += (rnd.yz - 0.5) * spread;
        vA = p.y > 0.0 ? (0.55 - t * 0.03) : 0.0;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = (1.8 + t * 0.9) * 260.0 / -mv.z; }`,
    fragmentShader:`uniform float uNight; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5 || vA <= 0.0) discard;
      vec3 c = mix(vec3(0.95, 0.97, 1.0), vec3(0.75, 0.85, 1.3), uNight); gl_FragColor = vec4(c, vA * (1.0 - d * 2.0)); }`});
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; grp.add(pts);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.5, 1.2, 16), new THREE.MeshStandardMaterial({color:'#8a8a86'})); base.position.y = .6; grp.add(base);
  const lamp = new THREE.PointLight('#bcd4ff', 0, 160, 1.4); lamp.position.set(0, 40, 0); grp.add(lamp);
  grp.userData.update = () => { lamp.intensity = state.night * 2500; };
  return grp;
}
