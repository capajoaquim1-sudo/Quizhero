// Mode « vraies photos 3D » : bâtiments photographiés (Google Photorealistic 3D Tiles via Cesium ion)
import * as THREE from 'three';
import { TilesRenderer, CesiumIonAuthPlugin } from '../lib/tiles/index.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { computeBoundsTree, acceleratedRaycast } from '../lib/bvh/index.module.js';
import { scene, state, player, toast, isTouch as isTouchDev } from './core.js?v=30';

const GOOGLE_ASSET = 2275207;           // « Google Photorealistic 3D Tiles » dans Cesium ion
const DEG = Math.PI/180;
export const photo = {active:false, tiles:null, wrap:null, ready:false, error:null, mats:new Set(), models:0};

// Accélérateur de lancer de rayons (BVH), construit seulement pour les morceaux de photo touchés
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.Mesh.prototype.raycast = function(raycaster, intersects){
  if (this.userData.photo && !this.geometry.boundsTree){
    try { this.geometry.computeBoundsTree({maxLeafTris:8}); } catch { this.userData.photo = false; }
  }
  return acceleratedRaycast.call(this, raycaster, intersects);
};

const TOKEN_KEY = 'petittrain.cesiumToken';
export function savedToken(){ try { return localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; } }
export function saveToken(t){ try { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); } catch {} }

// Vérifie la clé avant de lancer, pour donner un message clair
export async function checkToken(token){
  try {
    const r = await fetch(`https://api.cesium.com/v1/assets/${GOOGLE_ASSET}/endpoint?access_token=${encodeURIComponent(token)}`);
    if (r.ok) return null;
    if (r.status === 401) return 'La clé Cesium n’est pas bonne. Copie-la à nouveau depuis « Access Tokens ».';
    if (r.status === 404 || r.status === 403) return 'Ajoute « Google Photorealistic 3D Tiles » à « My Assets » dans le site Cesium (Asset Depot).';
    return 'Cesium a répondu une erreur (' + r.status + ').';
  } catch {
    return 'Impossible de joindre Cesium. Sur un lien Claude, c’est bloqué : ouvre le jeu depuis le vrai site (GitHub Pages).';
  }
}

export function startPhoto(token, lat, lon, camera, renderer){
  stopPhoto();
  const tiles = new TilesRenderer();
  tiles.registerPlugin(new CesiumIonAuthPlugin({apiToken:token, assetId:GOOGLE_ASSET, autoRefreshToken:true}));
  const draco = new DRACOLoader(); draco.setDecoderPath(new URL('../addons/libs/draco/gltf/', import.meta.url).href);
  const loader = new GLTFLoader(tiles.manager); loader.setDRACOLoader(draco);
  tiles.manager.addHandler(/\.(gltf|glb)$/, loader);
  tiles.errorTarget = Math.max({low:20, med:12, ultra:6}[state.quality] ?? 12, isTouchDev ? 14 : 0);   // téléphone : moins lourd
  tiles.setLatLonToYUp(lat*DEG, lon*DEG);
  // la librairie donne X = nord, Z = est ; le jeu utilise X = est, Z = sud (vérifié avec une fausse ville de test)
  const wrap = new THREE.Group(); wrap.rotation.y = Math.PI/2; wrap.add(tiles.group); scene.add(wrap);
  // les photos sont à l'altitude réelle : on les descend tout de suite à peu près au niveau du jeu
  // (sinon elles restent hors de la vue de la caméra et ne se chargent pas)
  wrap.position.y = -(guessElevation(lat) + geoid(lat, lon));
  fetchElevation(lat, lon).then(h => { if (h !== null && photo.wrap === wrap && !photo.ready){ wrap.position.y = -(h + geoid(lat, lon)); wrap.updateMatrixWorld(true); } });
  tiles.setCamera(camera); tiles.setResolutionFromRenderer(camera, renderer);
  // caméra éclaireuse : très haut, elle regarde vers le bas et voit forcément les photos,
  // même si l'altitude estimée est fausse. Elle sert à trouver le vrai sol, puis on la retire.
  const scout = new THREE.PerspectiveCamera(70, 1, 5, 60000);
  tiles.setCamera(scout); tiles.setResolution(scout, 384, 384);
  tiles.addEventListener('load-model', ({scene:s}) => {
    photo.models++; photo.scenes.add(s);
    if (!photo.firstAt) photo.firstAt = performance.now();
    s.traverse(o => {
      if (!o.isMesh) return;
      o.userData.photo = true; o.castShadow = false; o.receiveShadow = false;
      // les photos sont déjà éclairées par le vrai soleil : on les affiche telles quelles
      const old = o.material;
      if (old && !old.isMeshBasicMaterial){
        o.material = new THREE.MeshBasicMaterial({map:old.map || null, color:'#ffffff', side:old.side, vertexColors:old.vertexColors});
        o.material.userData.mine = true; old.dispose();
      }
      o.material.toneMapped = false; o.material.fog = true; photo.mats.add(o.material);
    });
    applyNight(true);
  });
  tiles.addEventListener('dispose-model', ({scene:s}) => { photo.scenes.delete(s); }, false);
  tiles.addEventListener('dispose-model', ({scene:s}) => s.traverse(o => {
    if (!o.isMesh) return;
    photo.mats.delete(o.material);
    if (o.material.userData.mine) o.material.dispose();
    if (o.geometry.boundsTree) o.geometry.boundsTree = null;
  }));
  Object.assign(photo, {active:true, tiles, wrap, ready:false, error:null, camera, renderer, baseY:null, lastNight:-1, models:0,
    startedAt:performance.now(), firstAt:0, warnedSlow:false, scenes:new Set(), elevSrc:'estimée', lastErr:'', scout});
}
export function stopPhoto(){
  if (photo.tiles){ scene.remove(photo.wrap); photo.tiles.dispose(); }
  Object.assign(photo, {active:false, tiles:null, wrap:null, ready:false, mats:new Set()});
}

// altitude du sol au-dessus de la mer (service gratuit Open-Meteo)
async function fetchElevation(lat, lon){
  const ac = new AbortController(); const to = setTimeout(() => ac.abort(), 5000);
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lat.toFixed(5)}&longitude=${lon.toFixed(5)}`, {signal:ac.signal});
    const j = await r.json(); clearTimeout(to);
    const h = j && j.elevation && j.elevation[0]; if (isFinite(h)){ photo.elevSrc = 'open-meteo'; return h; }
  } catch { clearTimeout(to); }
  try { // secours
    const r = await fetch(`https://api.opentopodata.org/v1/srtm90m?locations=${lat.toFixed(5)},${lon.toFixed(5)}`);
    const j = await r.json(); const h = j && j.results && j.results[0] && j.results[0].elevation;
    if (isFinite(h)){ photo.elevSrc = 'opentopodata'; return h; }
  } catch {}
  photo.elevSrc = 'estimée'; return null;
}
// écart approximatif entre le niveau de la mer et l'ellipsoïde GPS selon la région
function geoid(lat, lon){
  if (lat > 34 && lat < 62 && lon > -12 && lon < 32) return 48;      // Europe
  if (lat > 24 && lat < 50 && lon > -130 && lon < -60) return -32;   // Amérique du Nord
  if (lat > 30 && lat < 46 && lon > 128 && lon < 146) return 37;     // Japon
  if (lat < -10 && lon > 110 && lon < 156) return 22;                // Australie
  if (lat > 12 && lat < 32 && lon > 34 && lon < 60) return -30;      // Golfe
  if (lat < 5 && lat > -35 && lon > -75 && lon < -34) return -6;     // Brésil
  if (lat > 36 && lat < 43 && lon > 26 && lon < 45) return 35;       // Turquie
  return 0;
}
function guessElevation(){ return 150; }

// la nuit, on assombrit les photos (elles sont prises en plein jour)
function applyNight(force){
  if (!force && Math.abs(state.night - photo.lastNight) < .02) return;
  const k = 1 - .78*state.night, c = new THREE.Color(k*(1 - .05*state.night), k*(1 - .02*state.night), k);
  for (const m of photo.mats) m.color.copy(c);
  photo.lastNight = state.night;
}

const ray = new THREE.Raycaster();
const MAX_PIECE = 15000;    // on ignore les morceaux géants (plus de 15 km) : ils passent sous le sol à cause de la courbure de la Terre
function pieceSize(o){ const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); const s = o.matrixWorld.getMaxScaleOnAxis(); return g.boundingSphere.radius*s; }
function precise(hits){ for (const h of hits) if (pieceSize(h.object) <= MAX_PIECE) return h; return null; }
const DOWN = new THREE.Vector3(0, -1, 0), O = new THREE.Vector3();
let budget = 0;
function castDown(x, y, z, far){
  O.set(x, y, z); ray.set(O, DOWN); ray.far = far;
  const hit = precise(ray.intersectObject(photo.wrap, true));
  return hit ? hit.point.y : null;
}
// hauteur du sol sous (x, z), en partant un peu au-dessus de refY pour ne pas se poser sur les arbres
export function groundAt(x, z, refY = 0, force = false){
  if (!photo.active || !photo.wrap) return null;
  if (!force && budget <= 0) return undefined;
  budget--;
  for (const [up, far] of [[3, 123], [60, 260], [700, 2500]]){
    const h = castDown(x, refY + up, z, far);
    if (h !== null) return h;
  }
  return null;
}
// le sol est la surface la plus basse autour du point (les arbres et les toits sont plus hauts)
function castLoaded(x, y, z, far){
  let best = null;
  const g = photo.tiles.group; photo.wrap.updateMatrixWorld(true);
  for (const sc of photo.scenes){
    const attached = sc.parent === g; if (!attached) g.add(sc);
    sc.updateMatrixWorld(true);
    O.set(x, y, z); ray.set(O, DOWN); ray.far = far;
    sc.traverse(o => { if (!o.isMesh || pieceSize(o) > MAX_PIECE) return; const hits = []; THREE.Mesh.prototype.raycast.call(o, ray, hits);
      for (const h of hits) if (best === null || h.point.y > best) best = h.point.y; });
    if (!attached) g.remove(sc);
  }
  return best;
}
export function lowestAround(x, z){
  let best = null;
  for (const [dx, dz] of [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]]){
    let h = castDown(x + dx, 30000, z + dz, 60000);
    if (h === null && photo.scenes.size) h = castLoaded(x + dx, 30000, z + dz, 60000);
    if (h !== null && (best === null || h < best)) best = h;
  }
  return best;
}

export function updatePhoto(){
  if (!photo.active) return;
  budget = 3;
  const t = photo.tiles;
  t.setResolutionFromRenderer(photo.camera, photo.renderer);
  if (photo.scout){
    photo.scout.position.set(player.x, 2500 + (photo.wrap.position.y < 0 ? 0 : photo.wrap.position.y), player.z + .01);
    photo.scout.lookAt(player.x, -3000, player.z); photo.scout.updateMatrixWorld();
  }
  photo.camera.updateMatrixWorld();
  t.update();
  applyNight(false);
  const now = performance.now();
  // quand assez de morceaux sont arrivés : on met le sol à la hauteur 0 et on affiche les photos
  if (!photo.ready && photo.models > 0 && (photo.models >= 12 || now - photo.firstAt > 7000)){
    const h = lowestAround(player.x, player.z);
    // un sol à plus de 3 km de l'altitude prévue est forcément faux
    if (h !== null && Math.abs(h) < 3000){
      photo.wrapY0 ??= photo.wrap.position.y;
      photo.baseY = h; photo.wrap.position.y -= h; photo.wrap.updateMatrixWorld(true); photo.ready = true; photo.readyT = now;
      if (photo.scout){ t.deleteCamera(photo.scout); photo.scout = null; }
    }
  }
  // prêt mais rien d'affiché pendant 8 secondes : on annule la mesure et on recommence
  if (photo.ready && t.visibleTiles.size === 0 && now - photo.readyT > 8000){
    photo.wrap.position.y = photo.wrapY0; photo.wrap.updateMatrixWorld(true); photo.ready = false; photo.firstAt = now - 7000; photo.retries = (photo.retries || 0) + 1;
    if (!photo.scout){ photo.scout = new THREE.PerspectiveCamera(70, 1, 5, 60000); t.setCamera(photo.scout); t.setResolution(photo.scout, 384, 384); }
  }
  if (t.visibleTiles.size) photo.readyT = now;
  if (!photo.ready && !photo.warnedSlow && now - photo.startedAt > 25000){
    photo.warnedSlow = true;
    toast(photo.models ? '📸 Les photos 3D arrivent lentement… patiente encore un peu.' : '📸 Aucune photo 3D reçue. Vérifie ta clé avec « ✅ Valider la clé » dans le menu.', 7000);
  }
}
export function photoDebug(){
  const t = photo.tiles; if (!t) return '';
  const st = t.stats || {};
  return `Photos 3D v2 · affichés ${t.visibleTiles.size} · reçus ${photo.models} · en cours ${st.downloading || 0}/${st.parsing || 0} · échecs ${st.failed || 0} · vue ${st.inFrustum || 0} · alt ${photo.elevSrc} ${Math.round(-photo.wrap.position.y)} m` + (photo.retries ? ` · essais ${photo.retries}` : '') + (photo.lastErr ? ' · ' + photo.lastErr : '');
}
addEventListener('error', e => { if (photo.active) photo.lastErr = String(e.message || '').slice(0, 60); });
addEventListener('unhandledrejection', e => { if (photo.active) photo.lastErr = String(e.reason && (e.reason.message || e.reason) || '').slice(0, 60); });
export function photoStatus(){
  if (!photo.active) return '';
  return photo.ready ? '' : `Photos 3D : ${photo.models} morceaux reçus`;
}
export function attributions(){
  if (!photo.tiles) return '';
  return photo.tiles.getAttributions().map(a => a.type === 'image' ? `<img src="${a.value}" style="height:14px;vertical-align:middle">` : a.type === 'html' ? a.value : String(a.value).replace(/</g, '&lt;')).join(' · ');
}
