// Mode « vraies photos 3D » : bâtiments photographiés (Google Photorealistic 3D Tiles via Cesium ion)
import * as THREE from 'three';
import { TilesRenderer, CesiumIonAuthPlugin } from '../lib/tiles/index.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { scene, state, isTouch } from './core.js';

const GOOGLE_ASSET = 2275207;           // « Google Photorealistic 3D Tiles » dans Cesium ion
const DEG = Math.PI/180;
export const photo = {active:false, tiles:null, wrap:null, ready:false, error:null, mats:new Set(), models:0};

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
    return 'Impossible de joindre Cesium. Sur un lien Claude, c’est sûrement bloqué : il faut ouvrir le jeu depuis un vrai site.';
  }
}

export function startPhoto(token, lat, lon, camera, renderer){
  stopPhoto();
  const tiles = new TilesRenderer();
  tiles.registerPlugin(new CesiumIonAuthPlugin({apiToken:token, assetId:GOOGLE_ASSET, autoRefreshToken:true}));
  const draco = new DRACOLoader(); draco.setDecoderPath(new URL('../addons/libs/draco/gltf/', import.meta.url).href);
  const loader = new GLTFLoader(tiles.manager); loader.setDRACOLoader(draco);
  tiles.manager.addHandler(/\.(gltf|glb)$/, loader);
  tiles.errorTarget = {low:24, med:12, ultra:6}[state.quality] ?? 12;
  tiles.lruCache.minSize = isTouch ? 300 : 900; tiles.lruCache.maxSize = isTouch ? 500 : 1600;
  tiles.setLatLonToYUp(lat*DEG, lon*DEG);
  // la librairie donne X = nord, Z = est ; le jeu utilise X = est, Z = sud
  const wrap = new THREE.Group(); wrap.rotation.y = Math.PI/2; wrap.add(tiles.group); scene.add(wrap);
  tiles.setCamera(camera); tiles.setResolutionFromRenderer(camera, renderer);
  tiles.addEventListener('load-model', ({scene:s}) => {
    photo.models++;
    s.traverse(o => {
      if (!o.material) return;
      for (const m of [].concat(o.material)){ m.toneMapped = false; m.fog = true; photo.mats.add(m); }
      o.castShadow = false; o.receiveShadow = false;
    });
    applyNight();
  });
  tiles.addEventListener('dispose-model', ({scene:s}) => s.traverse(o => { if (o.material) for (const m of [].concat(o.material)) photo.mats.delete(m); }));
  Object.assign(photo, {active:true, tiles, wrap, ready:false, error:null, camera, renderer, baseY:null, lastNight:-1, models:0});
}
export function stopPhoto(){
  if (photo.tiles){ scene.remove(photo.wrap); photo.tiles.dispose(); }
  Object.assign(photo, {active:false, tiles:null, wrap:null, ready:false, mats:new Set()});
}

// la nuit, on assombrit les photos (elles sont prises en plein jour)
function applyNight(){
  const k = 1 - .78*state.night, c = new THREE.Color(k*(1 - .05*state.night), k*(1 - .02*state.night), k);
  for (const m of photo.mats) m.color.copy(c);
  photo.lastNight = state.night;
}

const ray = new THREE.Raycaster(); ray.firstHitOnly = true;
const DOWN = new THREE.Vector3(0, -1, 0), O = new THREE.Vector3();
let budget = 0;
// hauteur du sol sous (x, z), en partant un peu au-dessus de refY pour ne pas se poser sur les arbres
export function groundAt(x, z, refY = 0, force = false){
  if (!photo.active || !photo.wrap) return null;
  if (!force && budget <= 0) return undefined;
  budget--;
  for (const up of [3, 60, 400]){
    O.set(x, refY + up, z); ray.set(O, DOWN); ray.far = up + 120;
    const hit = ray.intersectObject(photo.wrap, true)[0];
    if (hit) return hit.point.y;
  }
  return null;
}

export function updatePhoto(){
  if (!photo.active) return;
  budget = 6;
  const t = photo.tiles;
  t.setResolutionFromRenderer(photo.camera, photo.renderer);
  photo.camera.updateMatrixWorld();
  t.update();
  if (Math.abs(state.night - photo.lastNight) > .02) applyNight();
  // au premier chargement : on met le sol à la hauteur 0
  if (photo.baseY === null && photo.models > 0){
    const h = groundAt(0, 0, 9000, true);
    if (h !== null && h !== undefined){ photo.baseY = h; photo.wrap.position.y -= h; photo.wrap.updateMatrixWorld(true); photo.ready = true; }
  }
}
export function attributions(){
  if (!photo.tiles) return '';
  return photo.tiles.getAttributions().map(a => a.type === 'image' ? `<img src="${a.value}" style="height:14px;vertical-align:middle">` : a.type === 'html' ? a.value : String(a.value).replace(/</g, '&lt;')).join(' · ');
}
