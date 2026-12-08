// Personnages articulés : famille, clients du taxi, passagers du bus (assis ou debout, qui parlent, saluent, marchent)
import * as THREE from 'three';

const matCache = new Map();
export function mat(c, r = .75){ const k = c + r; let m = matCache.get(k); if (!m){ m = new THREE.MeshStandardMaterial({color:c, roughness:r}); matCache.set(k, m); } return m; }
const geoCache = new Map();
const G = (k, f) => { let g = geoCache.get(k); if (!g){ g = f(); g.userData.shared = true; geoCache.set(k, g); } return g; };
// coussin arrondi (super-ellipsoïde) : boîte aux bords doux, normales lisses
export function cushionGeo(w, h, d, e = .35){
  return G(`c${w}|${h}|${d}|${e}`, () => {
    const g = new THREE.SphereGeometry(.5, 22, 14), p = g.attributes.position;
    for (let i = 0; i < p.count; i++){
      const f = v => Math.sign(v)*Math.pow(Math.abs(v*2), e)/2;
      p.setXYZ(i, f(p.getX(i))*w, f(p.getY(i))*h, f(p.getZ(i))*d);
    }
    g.computeVertexNormals(); return g;
  });
}
const cap = (r, l) => G(`k${r}|${l}`, () => new THREE.CapsuleGeometry(r, l, 4, 10));
const sph = (r, ts = 0, tl = Math.PI) => G(`s${r}|${ts}|${tl}`, () => new THREE.SphereGeometry(r, 18, 12, 0, Math.PI*2, ts, tl));
function mesh(parent, geo, m, x = 0, y = 0, z = 0){ const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o; }

export const SKINS = ['#f1c8a5', '#e8b48c', '#d49a6e', '#b57b52', '#8d5a3b', '#5e3b26', '#f5d5bc'];
export const HAIRS = ['#2a1b12', '#3b2416', '#5a3a22', '#8a5a2b', '#c9a15b', '#1a1a1a', '#a33f1f', '#d9d9d9'];
export const SHIRTS = ['#2f6f9e', '#c2456b', '#e0a21b', '#3fae6a', '#7b5ea7', '#d8d4cc', '#24282e', '#b5332e', '#1f8a8a', '#f2f0ea', '#e2763b', '#4b6a8f'];
export const PANTS = ['#2d3e66', '#3a3a3a', '#1f2329', '#6b5a45', '#40546e', '#262626', '#8a7d6b'];

/* o = {kid, teen, old, female, skin, hair, hairStyle, shirt, pants, shoes, glasses, hat, beard, dress} */
export function makePerson(o = {}){
  const s = o.kid ? .66 : o.teen ? .9 : o.female ? .95 : 1;
  const root = new THREE.Group(), body = new THREE.Group(); body.scale.setScalar(s); root.add(body);
  const skin = mat(o.skin || SKINS[0], .6), shirt = mat(o.shirt || SHIRTS[0]), pants = mat(o.pants || PANTS[0]), shoe = mat(o.shoes || '#1c1c1e', .5), hair = mat(o.hair || HAIRS[0], .85);
  const pelvis = new THREE.Group(); pelvis.position.y = .9; body.add(pelvis);
  mesh(pelvis, cushionGeo(.34, .2, .21, .45), o.dress ? shirt : pants, 0, .02, 0);
  mesh(pelvis, cushionGeo(o.female ? .33 : .37, .54, .21, .5), shirt, 0, .3, 0);
  if (o.dress) mesh(pelvis, G('dress', () => new THREE.CylinderGeometry(.17, .25, .42, 16)), shirt, 0, -.12, 0);
  // tête
  const head = new THREE.Group(); head.position.y = .58; pelvis.add(head);
  mesh(head, G('neck', () => new THREE.CylinderGeometry(.045, .05, .1, 10)), skin, 0, .02, 0);
  const hd = mesh(head, sph(.112), skin, 0, .15, 0); hd.scale.set(.95, 1.08, 1);
  const eye = mat('#1b1714', .3);
  for (const sd of [-1, 1]) mesh(head, sph(.014), eye, sd*.04, .16, .1);
  mesh(head, sph(.018), skin, 0, .13, .112);
  mesh(head, G('mouth', () => new THREE.BoxGeometry(.04, .008, .01)), mat('#8a3b34', .5), 0, .095, .105);
  const st = o.hairStyle || (o.female ? 'long' : 'short');
  if (st !== 'bald'){ const c = mesh(head, sph(.122, 0, Math.PI*.52), hair, 0, .16, -.012); c.scale.set(1, 1.05, 1.06); }
  else { const c = mesh(head, sph(.118, Math.PI*.42, Math.PI*.2), hair, 0, .15, -.02); c.scale.set(1.02, 1, 1.04); }
  if (st === 'long') mesh(head, cushionGeo(.22, .26, .08, .6), hair, 0, .04, -.08);
  if (st === 'bun') mesh(head, sph(.055), hair, 0, .27, -.07);
  if (st === 'pigtails') for (const sd of [-1, 1]) mesh(head, sph(.045), hair, sd*.12, .12, -.03);
  if (st === 'curly'){ const c = mesh(head, sph(.135, 0, Math.PI*.5), hair, 0, .16, -.01); c.scale.set(1.05, 1.05, 1.05); }
  if (o.beard) mesh(head, cushionGeo(.16, .08, .08, .6), hair, 0, .07, .07);
  if (o.glasses){ const gm = mat('#202124', .3); for (const sd of [-1, 1]){ const r = mesh(head, G('lens', () => new THREE.TorusGeometry(.028, .005, 6, 16)), gm, sd*.042, .16, .112); } mesh(head, G('bridge', () => new THREE.BoxGeometry(.03, .005, .005)), gm, 0, .162, .114); }
  if (o.hat){ const hm = mat(o.hat, .8); mesh(head, G('brim', () => new THREE.CylinderGeometry(.17, .17, .015, 18)), hm, 0, .25, 0); mesh(head, G('crown', () => new THREE.CylinderGeometry(.105, .115, .1, 18)), hm, 0, .3, 0); }
  // bras (manches courtes : avant-bras en peau)
  const arms = [];
  for (const sd of [-1, 1]){
    const sh = new THREE.Group(); sh.position.set(sd*(o.female ? .19 : .21), .52, 0); pelvis.add(sh);
    mesh(sh, cap(.048, .2), shirt, 0, -.13, 0);
    const el = new THREE.Group(); el.position.y = -.29; sh.add(el);
    mesh(el, cap(.04, .19), o.longSleeves ? shirt : skin, 0, -.12, 0);
    mesh(el, sph(.045), skin, 0, -.27, 0);
    arms.push({sh, el, sd});
  }
  // jambes
  const legs = [];
  for (const sd of [-1, 1]){
    const hip = new THREE.Group(); hip.position.set(sd*.09, -.02, 0); pelvis.add(hip);
    mesh(hip, cap(.066, .3), pants, 0, -.2, 0);
    const kn = new THREE.Group(); kn.position.y = -.43; hip.add(kn);
    mesh(kn, cap(.056, .3), o.dress ? skin : pants, 0, -.2, 0);
    mesh(kn, G('shoe', () => new THREE.BoxGeometry(.1, .08, .24)), shoe, 0, -.42, .05);
    legs.push({hip, kn, sd});
  }
  const p = {root, body, pelvis, head, arms, legs, s, o, t:Math.random()*10, talk:0, wave:0, walk:0, seated:false};
  stand(p);
  return p;
}
export function stand(p){
  p.seated = false; p.pelvis.rotation.x = 0;
  for (const a of p.arms){ a.sh.rotation.set(0, 0, a.sd*.08); a.el.rotation.set(-.15, 0, 0); }
  for (const l of p.legs){ l.hip.rotation.set(0, 0, 0); l.kn.rotation.set(0, 0, 0); }
}
// assis : la hanche est posée au point du siège (x, y, z), le dos vers -z
export function sitArms(p){ for (const a of p.arms){ a.sh.rotation.set(-.45, 0, a.sd*.05); a.el.rotation.set(-1.05, 0, 0); } }
export function sit(p, x, y, z, rotY = 0){
  p.seated = true; p.pelvis.rotation.x = -.1;
  for (const l of p.legs){ l.hip.rotation.set(-Math.PI/2 + .08, 0, l.sd*.05); l.kn.rotation.set(Math.PI/2 - .05, 0, 0); }
  for (const a of p.arms){ a.sh.rotation.set(-.45, 0, a.sd*.05); a.el.rotation.set(-1.05, 0, 0); }
  p.root.position.set(x, y - .9*p.s + .05*p.s, z); p.root.rotation.set(0, rotY, 0);
}
// animation : parler (la tête bouge), saluer (le bras se lève), marcher
export function animate(p, dt){
  p.t += dt;
  const h = p.head;
  if (p.talk > 0){ p.talk -= dt; h.rotation.x = Math.sin(p.t*11)*.05; } else h.rotation.x *= .9;
  if (p.lookAt !== undefined) h.rotation.y += (p.lookAt - h.rotation.y)*Math.min(1, dt*4);
  if (p.wave > 0){
    p.wave -= dt; const a = p.arms[1];
    a.sh.rotation.set(0, 0, -2.5 - (p.seated ? 0 : 0)); a.el.rotation.set(0, 0, Math.sin(p.t*8)*.45 - .3);
    if (p.wave <= 0){ if (p.seated) sit(p, p.root.position.x, p.root.position.y + .9*p.s - .05*p.s, p.root.position.z, p.root.rotation.y); else stand(p); }
  }
  // assis : les bras se tendent pour se tenir quand on freine fort, ou se lèvent « comme dans un manège »
  if (p.seated && p.wave <= 0 && (p.brace > 0 || p.cheer > 0)){
    if (p.brace > 0){ p.brace -= dt; for (const a of p.arms){ a.sh.rotation.set(-1.25, 0, a.sd*.12); a.el.rotation.set(-.2, 0, 0); } }
    else { p.cheer -= dt; for (const a of p.arms){ a.sh.rotation.set(-2.9, 0, a.sd*(.35 + Math.sin(p.t*9)*.08)); a.el.rotation.set(-.15, 0, 0); } }
    if (!(p.brace > 0) && !(p.cheer > 0)){ p.brace = p.cheer = 0; sitArms(p); }
  }
  if (p.walk > 0){
    const w = Math.sin(p.t*7.5);
    for (const l of p.legs){ l.hip.rotation.x = w*.5*l.sd; l.kn.rotation.x = Math.max(0, -w*l.sd)*.7; }
    for (const a of p.arms){ a.sh.rotation.x = -w*.4*a.sd; }
  } else if (!p.seated && p.wave <= 0){ for (const l of p.legs){ l.hip.rotation.x *= .8; l.kn.rotation.x *= .8; } }
  else if (!p.seated) {}
  // respiration
  p.body.position.y = Math.sin(p.t*1.6)*.004;
}

/* ---- le chien de la famille ---- */
export function makeDog(color = '#b07a3e'){
  const root = new THREE.Group(), m = mat(color, .9), dark = mat('#2a1d14', .6);
  const body = mesh(root, cushionGeo(.22, .22, .5, .6), m, 0, .36, 0);
  const head = new THREE.Group(); head.position.set(0, .52, .26); root.add(head);
  mesh(head, sph(.11), m, 0, 0, 0);
  mesh(head, cushionGeo(.1, .08, .12, .6), m, 0, -.03, .1);
  mesh(head, sph(.025), dark, 0, -.01, .17);
  for (const sd of [-1, 1]){ mesh(head, sph(.016), dark, sd*.045, .03, .09); const e = mesh(head, cushionGeo(.06, .12, .03, .6), dark, sd*.08, .06, -.02); e.rotation.z = sd*.4; }
  for (const [x, z] of [[-.07, .17], [.07, .17], [-.07, -.17], [.07, -.17]]) mesh(root, cap(.035, .22), m, x, .15, z);
  const tail = new THREE.Group(); tail.position.set(0, .45, -.25); root.add(tail);
  const tm = mesh(tail, cap(.025, .16), m, 0, .08, -.03); tm.rotation.x = -.6;
  const p = {root, head, tail, dog:true, t:Math.random()*10, talk:0, wave:0, walk:0, seated:true, s:.6};
  return p;
}
export function animateDog(p, dt){
  p.t += dt; p.tail.rotation.z = Math.sin(p.t*(p.talk > 0 ? 18 : 7))*.6;
  if (p.talk > 0){ p.talk -= dt; p.head.rotation.x = Math.sin(p.t*14)*.12; } else p.head.rotation.x *= .9;
}
export function sitDog(p, x, y, z, rotY = 0){ p.root.position.set(x, y - .05, z); p.root.rotation.set(0, rotY, 0); }

// apparence au hasard pour les clients et les passagers du bus
export function randomLook(rnd = Math.random){
  const pick = a => a[Math.floor(rnd()*a.length)];
  const female = rnd() < .5, age = rnd(), old = age > .82, kid = age < .1;
  return {female, old, kid, skin: pick(SKINS), hair: old ? pick(['#d9d9d9', '#bfbfbf', '#9a9a9a']) : pick(HAIRS),
    hairStyle: old && !female && rnd() < .5 ? 'bald' : female ? pick(['long', 'bun', 'short', 'long', 'curly']) : pick(['short', 'short', 'curly']),
    shirt: pick(SHIRTS), pants: pick(PANTS), glasses: old ? rnd() < .7 : rnd() < .2, beard: !female && !kid && rnd() < .25, hat: old && rnd() < .3 ? pick(['#6b5a45', '#2b2b2b']) : null,
    dress: female && rnd() < .3, longSleeves: rnd() < .4};
}
