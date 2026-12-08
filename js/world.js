// Monde : téléchargement OpenStreetMap, bâtiments, routes, nature, eau, mobilier urbain, étiquettes
import * as THREE from 'three';
import { isTouch, state, scene, player, U, hash32, mulberry, pointInPoly, ringArea, toLocal, toLatLon, toast, clamp, QUALITY } from './core.js?v=30';
import { getTextures, FACADE_STYLES } from './textures.js?v=30';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { landmarkExcludes, buildLandmarks, clearLandmarks, setLandmarksVisible } from './landmarks.js?v=30';

export const T = 400;                 // taille d'une tuile (m)
const CELL = 25;                      // grille de collision
export const tiles = new Map();
const grid = new Map();
const loadedIds = new Set();
const cityIds = new Set();
let queryStamp = 1;
const MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];
let mirrorIdx = 0, onlineFailed = 0;

// Graphe routier partagé avec les PNJ
export const roadNet = {roads: [], graph: new Map()};
export const nodeKey = (x, z) => Math.round(x*2) + ':' + Math.round(z*2);
// Feux tricolores
export const signals = [];
// Polygones d'eau (pour le « plouf »)
export const waterPolys = [];

/* -------------------------------------------------------------------- */
const ROAD_W = {motorway:14, trunk:12, primary:10, secondary:9, tertiary:8, unclassified:6.5, residential:6.5, living_street:5,
  service:4, pedestrian:6, motorway_link:7, trunk_link:7, primary_link:7, secondary_link:7, tertiary_link:6, road:6,
  footway:2.2, path:2, cycleway:2.2, steps:2.5, track:3.5, busway:6};
export const DRIVABLE = new Set(['motorway','trunk','primary','secondary','tertiary','unclassified','residential','living_street','service',
  'motorway_link','trunk_link','primary_link','secondary_link','tertiary_link','road','busway']);
const FOOT = new Set(['footway','path','pedestrian','cycleway','living_street','track']);
export const ROAD_SPEED = {motorway:25, trunk:20, primary:14, secondary:13, tertiary:11, unclassified:9, residential:8.5, living_street:5,
  service:5, motorway_link:15, trunk_link:13, primary_link:11, secondary_link:10, tertiary_link:9, road:8, busway:10};

const CITY_MIX = {
  paris:['stone','stone','stone','stone','plaster','modern'], geneve:['stone','plaster','plaster','modern','stone'],
  zurich:['plaster','stone','modern','plaster'], lausanne:['plaster','stone','modern','plaster'], berne:['stone','stone','plaster'],
  lisbonne:['plaster'], porto:['plaster','stone'], newyork:['brick','brick','stone','modern','brick'], londres:['brick','brick','stone','plaster'],
  rome:['plaster','plaster','stone'], madrid:['plaster','stone','plaster','modern'], barcelone:['stone','plaster','plaster','modern'],
  monaco:['plaster','modern','plaster'], berlin:['plaster','modern','stone','brick'], amsterdam:['brick','brick','plaster'],
  tokyo:['modern','modern','plaster','glass'], dubai:['modern','glass','plaster'], istanbul:['plaster','stone','modern'],
  sydney:['modern','brick','plaster'], rio:['modern','plaster'], montreal:['brick','stone','modern'],
  losangeles:['plaster','modern','plaster'], sanfran:['plaster','brick','modern'],
};
const TINTS = {
  default:['#ffffff','#f4ecdf','#efe4cf','#e9dcc4','#f2f0ea','#e4ddd2','#f6efe2','#dcd6cc'],
  warm:['#f6d9a8','#f0c391','#e8b087','#f4e3c3','#efd0a0','#e9c8a8','#f7ebd6'],
  pastel:['#f6d77a','#ef9b7c','#9fcbe0','#f4bfa8','#f5eee0','#cfe5bd','#efc77a','#f9f4ea','#e08a70','#b9d7e8'],
  white:['#ffffff','#f6f6f6','#eeeeee','#f3f1ec'],
};
const cityTints = id => ({lisbonne:'pastel', porto:'pastel', rome:'warm', madrid:'warm', barcelone:'warm', monaco:'pastel', rio:'pastel', istanbul:'warm'}[id] || 'default');
const STYLE_META = { stone:[4,3], brick:[4,3], plaster:[4,3], modern:[4,3], house:[4,3], chalet:[4,3], villa:[4,3], glass:[8,1.6], school:[8,1.6], industrial:[4,4], shop:[4,4] };

const POI_ICONS = {
  school:['🏫','École',3], kindergarten:['🧸','École enfantine',3], university:['🎓','Université',3], college:['🎓','Collège',3],
  hospital:['🏥','Hôpital',3], clinic:['🏥','Clinique',2], townhall:['🏛️','Mairie',3], pharmacy:['💊','Pharmacie',1],
  police:['🚓','Police',2], fire_station:['🚒','Pompiers',2], library:['📚','Bibliothèque',2], place_of_worship:['⛪','Église',2],
  restaurant:['🍽️','',1], cafe:['☕','',1], fast_food:['🍔','',1], bar:['🍺','',1], pub:['🍺','',1], bank:['🏦','',1],
  cinema:['🎬','Cinéma',2], theatre:['🎭','Théâtre',2], fuel:['⛽','Station-service',2], post_office:['📮','Poste',2],
  ice_cream:['🍦','',1], marketplace:['🧺','Marché',2], parking:['🅿️','',0],
};

/* -------------------------------------------------------------------- */
let MAT = null, groundMesh = null, osmVisible = true;
function windowShader(mat, cells, litProb, emi, always = false){
  mat.onBeforeCompile = sh => {
    sh.uniforms.uNight = U.uNight; sh.uniforms.uTime = U.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float seed;\nvarying float vSeed;\nvarying float vWY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeed = seed;\nvWY = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uNight; uniform float uTime; varying float vSeed; varying float vWY;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb *= mix(0.5, 1.0, smoothstep(0.0, 3.2, vWY));`)
      .replace('#include <emissivemap_fragment>', `
#ifdef USE_EMISSIVEMAP
  vec4 emc = texture2D(emissiveMap, vEmissiveMapUv);
  vec2 cell = floor(vEmissiveMapUv * vec2(${cells[0].toFixed(1)}, ${cells[1].toFixed(1)}));
  // graine arrondie : la même valeur exacte sur toute la fenêtre (sinon le hasard change d'un pixel à l'autre et la vitre « grésille »)
  float sd = floor(vSeed * 9973.0 + 0.5);
  float r = h21(cell + vec2(mod(sd, 101.0) * 7.0, floor(sd / 101.0) * 5.0));
  float lit = ${always ? '1.0' : `step(${(1 - litProb).toFixed(2)}, r)`};
  vec3 warm = mix(vec3(1.0, 0.68, 0.38), vec3(1.0, 0.88, 0.66), fract(r * 7.13));
  if (fract(r * 13.7) > 0.94) warm = vec3(0.4, 0.55, 1.0) * (0.7 + 0.3 * sin(uTime * 9.0 + r * 50.0));
  totalEmissiveRadiance = emc.rgb * warm * lit * uNight * ${emi.toFixed(2)};
#endif`);
  };
  mat.customProgramCacheKey = () => 'win' + cells + litProb + emi + always;
}
// garde-corps en fer forgé : barreaux, main courante, petites volutes (le blanc est teinté par la couleur du bâtiment)
function railTex(){
  const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 6); g.fillRect(0, 56, 64, 4); g.fillRect(0, 44, 64, 2);
  for (let x = 2; x < 64; x += 8) g.fillRect(x, 6, 3, 50);
  g.strokeStyle = '#fff'; g.lineWidth = 2; for (let x = 6; x < 64; x += 16){ g.beginPath(); g.arc(x + 4, 50, 4, 0, Math.PI*2); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
// chiffres des numéros de rue (0 à 9 côte à côte)
function digitTex(){
  const c = document.createElement('canvas'); c.width = 640; c.height = 96; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.font = 'bold 84px "Barlow", "Arial Narrow", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let d = 0; d < 10; d++) g.fillText(String(d), d*64 + 32, 52);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function initMaterials(){
  if (MAT) return MAT;
  const tx = getTextures();
  MAT = {facade:{}};
  for (const s of FACADE_STYLES){
    const f = tx.facades[s];
    const m = new THREE.MeshStandardMaterial({map:f.map, roughnessMap:f.rough, roughness:1, metalness: s === 'glass' ? .55 : .04, normalMap:f.normal, normalScale:new THREE.Vector2(1, 1),
      emissive:'#ffffff', emissiveMap:f.emi, emissiveIntensity:1, vertexColors:true, envMapIntensity: s === 'glass' ? 1.4 : .9});
    const meta = STYLE_META[s];
    windowShader(m, s === 'shop' ? [4, 1] : [meta[0], 4], s === 'glass' ? .55 : s === 'school' ? .15 : .42, s === 'shop' ? 1.3 : .95, s === 'shop');
    MAT.facade[s] = m;
  }
  const std = (o) => new THREE.MeshStandardMaterial(Object.assign({roughness:.9, metalness:0}, o));
  MAT.roof = {flat: std({map:tx.roofs.flat, vertexColors:true}), tiles: std({map:tx.roofs.tiles, vertexColors:true, roughness:.75}), slate: std({map:tx.roofs.slate, vertexColors:true, roughness:.6})};
  MAT.plain = std({vertexColors:true, roughness:.8});
  MAT.rail = std({vertexColors:true, map:railTex(), alphaTest:.5, side:THREE.DoubleSide, roughness:.5, metalness:.4});
  MAT.railGlass = new THREE.MeshStandardMaterial({vertexColors:true, transparent:true, opacity:.32, roughness:.05, metalness:.2, side:THREE.DoubleSide, depthWrite:false, envMapIntensity:1.6});
  MAT.digits = std({vertexColors:true, map:digitTex(), alphaTest:.5, roughness:.4});
  const off = (m, f) => Object.assign(m, {polygonOffset:true, polygonOffsetFactor:f, polygonOffsetUnits:f});
  MAT.asphalt = off(std({map:tx.ground.asphalt, vertexColors:true, roughness:.88}), -3);
  MAT.paving = off(std({map:tx.ground.paving, vertexColors:true, roughness:.85}), -2);
  MAT.marks = off(std({color:'#f2f2ee', roughness:.6}), -5);
  MAT.grass = off(std({map:tx.ground.grass, vertexColors:true, roughness:.95}), -1);
  MAT.areaGround = off(std({map:tx.ground.ground, vertexColors:true}), -1);
  MAT.water = off(new THREE.MeshStandardMaterial({color:'#1b4a66', roughness:.04, metalness:.15, normalMap:tx.waterN, normalScale:new THREE.Vector2(.5, .5), envMapIntensity:1.5}), -4);
  MAT.water.normalMap.repeat.set(1/14, 1/14);
  // arbres avec vent (shader)
  MAT.crown = std({vertexColors:true, roughness:.8, map:tx.leaves, alphaTest:.45, side:THREE.DoubleSide});
  MAT.crownDepth = new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking, map:tx.leaves, alphaTest:.45, side:THREE.DoubleSide});
  MAT.crown.onBeforeCompile = sh => {
    sh.uniforms.uTime = U.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
  vec3 ip = vec3(instanceMatrix[3][0], 0.0, instanceMatrix[3][2]);
  float k = max(0.0, position.y) * 0.08;
  transformed.x += sin(uTime * 1.3 + ip.x * 0.21 + ip.z * 0.13) * k;
  transformed.z += cos(uTime * 1.1 + ip.z * 0.17) * k * 0.7;
#endif`);
  };
  MAT.trunk = std({color:'#5a4330'});
  MAT.metal = new THREE.MeshStandardMaterial({color:'#3b3f44', roughness:.45, metalness:.8});
  MAT.lampHead = new THREE.MeshStandardMaterial({color:'#fff2d0', emissive:'#ffcf7a', emissiveIntensity:0, roughness:.4});
  MAT.pool = new THREE.MeshBasicMaterial({map:tx.glow, transparent:true, opacity:0, depthWrite:false, blending:THREE.AdditiveBlending, polygonOffset:true, polygonOffsetFactor:-8, polygonOffsetUnits:-8});
  MAT.bulb = new THREE.MeshBasicMaterial({color:'#ffffff', toneMapped:false});
  const g = new THREE.PlaneGeometry(9000*3, 9000*3);
  const tg = tx.ground.terrain.clone(); tg.repeat.set(9000*3/14, 9000*3/14); tg.needsUpdate = true;
  const ground = new THREE.Mesh(g, new THREE.MeshStandardMaterial({map:tg, color:'#ffffff', roughness:.97}));
  ground.rotation.x = -Math.PI/2; ground.receiveShadow = true; scene.add(ground); groundMesh = ground;
  return MAT;
}
export function worldMaterials(){ return initMaterials(); }
// route mouillée : plus sombre, plus lisse, elle reflète le ciel et les lumières ; neige : herbe et toits blanchissent
const WHITE = new THREE.Color('#ffffff'), tmpW = new THREE.Color();
export function setWeatherLook(wet, snow, day = 1){
  if (!MAT) return;
  MAT.asphalt.roughness = .88 - .62*wet; MAT.asphalt.color.setScalar(1 - .32*wet); MAT.asphalt.envMapIntensity = 1 + 1.6*wet; MAT.asphalt.metalness = .15*wet;
  MAT.paving.roughness = .85 - .45*wet; MAT.paving.color.setScalar(1 - .18*wet);
  MAT.marks.roughness = .6 - .35*wet;
  // la neige blanchit l'herbe, le sol, les toits et les arbres (un peu moins la nuit)
  const e = snow*(.5 + 1.0*day), sn = m => { m.color.setScalar(1 - .55*snow); m.emissive.setRGB(e, e, e*1.04); };
  for (const m of [MAT.grass, MAT.roof.flat, MAT.roof.tiles, MAT.roof.slate]) sn(m);
  if (groundMesh) sn(groundMesh.material);
  MAT.crown.emissive.setScalar(e*.45);
  MAT.paving.emissive.setScalar(e*.5);
}

/* -------------------------------------------------------------------- */
const tileKey = (i, j) => i + ',' + j;
export const tileOf = (x, z) => [Math.floor((x + T/2)/T), Math.floor((z + T/2)/T)];

const EURO = new Set(['geneve','zurich','lausanne','berne','paris','londres','berlin','amsterdam','lisbonne','porto','rome','madrid','barcelone','monaco','istanbul']);
const pnum = v => { const f = parseFloat(String(v).replace(',', '.')); return isFinite(f) ? f : NaN; };
const HOUSE = /^(house|detached|semidetached_house|bungalow|villa|farm|cabin|static_caravan|terrace|semi|chalet)$/;
const SMALL = /^(garage|garages|shed|kiosk|hut|carport|greenhouse|toilets|container|bunker|allotment_house)$/;
const houseNum = tags => { const m = String(tags['addr:housenumber'] || '').match(/^\d{1,4}/); return m ? m[0] : ''; };
function roofHeight(tags){ const h = pnum(tags['roof:height']); if (isFinite(h) && h > 0) return h; const l = pnum(tags['roof:levels']); return isFinite(l) && l > 0 ? l*2.6 : 0; }
function explicitHeight(tags){
  let h = pnum(tags.height);
  if (!isFinite(h) && tags['building:levels']) h = pnum(tags['building:levels'])*3.1 + 1 + (pnum(tags['roof:levels']) || 0)*2.2;
  return isFinite(h) && h > 0 ? Math.min(h, 900) : NaN;
}
// Hauteur probable quand OpenStreetMap ne la donne pas : selon le type, la taille et le nombre de bâtiments autour
function guessHeight(tags, area, dens, r){
  const b = tags.building;
  if (HOUSE.test(b)) return b === 'terrace' ? 8 + r*3 : 5.6 + r*2.8;
  if (SMALL.test(b)) return 2.6 + r*1.2;
  if (/^(church|cathedral|chapel|mosque|temple|synagogue)$/.test(b)) return 14 + r*10;
  if (/^(school|kindergarten)$/.test(b)) return 7 + r*5;
  if (/^(industrial|warehouse|factory|hangar|barn|farm_auxiliary|manufacture)$/.test(b)) return 6 + r*5;
  if (/^(retail|supermarket)$/.test(b)) return 5 + r*4;
  if (area < 40) return 2.8 + r*1.4;
  const id = state.place?.id, tall = id === 'newyork' ? 2 : ['tokyo','dubai','sanfran','sydney','montreal'].includes(id) ? 1.35 : 1;
  const apt = /^(apartments|residential|flats|dormitory)$/.test(b);
  if (!apt){
    if (dens < .36 && area < 230) return 5.6 + r*3;                     // maison
    if (dens < .22) return area < 700 ? 7.5 + r*4.5 : 8 + r*6;          // quartier de villas
  }
  if (dens < .36) return area < 450 ? 9 + r*6 : (11 + r*9)*Math.min(tall, 1.4);   // quartier mixte
  return area < 80 ? 8 + r*5 : (14 + r*9)*tall;                         // centre-ville serré
}
function houseLike(tags, h, area){
  const b = tags.building;
  if (HOUSE.test(b)) return true;
  if (/commercial|retail|office|industrial|warehouse|school|church|apartments|hospital|hotel/.test(b) || tags.shop || tags.amenity) return false;
  return h <= 9.5 && area < 320;
}
function chooseStyle(tags, h, area, hs, isHouse){
  const b = tags.building, am = tags.amenity, mat = tags['building:material'] || tags['building:facade:material'];
  if (b === 'school' || b === 'kindergarten' || b === 'university' || b === 'college' || am === 'school' || am === 'kindergarten') return 'school';
  if (b === 'church' || b === 'cathedral' || b === 'chapel' || am === 'place_of_worship') return 'church';
  if (/industrial|warehouse|factory|hangar|garage|garages|shed|carport|service|storage_tank/.test(b)) return 'industrial';
  if (mat === 'glass') return 'glass'; if (mat === 'brick') return 'brick'; if (mat === 'stone' || mat === 'sandstone') return 'stone';
  if (mat === 'concrete') return 'modern'; if (mat === 'plaster') return isHouse ? 'house' : 'plaster';
  if (isHouse){
    const id = state.place?.id, k = hash32(hs ^ 0x9e3779b9) % 10;
    if (['londres', 'amsterdam', 'montreal', 'newyork'].includes(id) && k < 7) return 'brick';
    if (['geneve', 'zurich', 'lausanne', 'berne'].includes(id)) return k < 3 ? 'chalet' : k < 6 ? 'villa' : 'house';
    return k < 2 ? 'chalet' : k < 5 ? 'villa' : 'house';
  }
  if (h > 60 || (h > 35 && (b === 'office' || b === 'commercial'))) return hs % 4 ? 'glass' : 'modern';
  const mix = CITY_MIX[state.place?.id] || ['plaster', 'modern', 'stone', 'brick'];
  return mix[hs % mix.length];
}
// densité de bâtiments autour de chaque bâtiment (rayon 60 m), corrigée au bord de la tuile
function computeDensity(raw, i, j){
  const C = 50, R = 60, g = new Map(), x0 = i*T - T/2, z0 = j*T - T/2;
  for (const b of raw){ const k = Math.floor(b.cx/C) + ',' + Math.floor(b.cz/C); let a = g.get(k); if (!a) g.set(k, a = []); a.push(b); }
  for (const b of raw){
    let sum = 0; const ci = Math.floor(b.cx/C), cj = Math.floor(b.cz/C);
    for (let u = ci - 1; u <= ci + 1; u++) for (let v = cj - 1; v <= cj + 1; v++){
      const a = g.get(u + ',' + v); if (!a) continue;
      for (const o of a){ const dx = o.cx - b.cx, dz = o.cz - b.cz; if (dx*dx + dz*dz < R*R) sum += Math.abs(o.a); }
    }
    let inside = 0, tot = 0;
    for (let sx = -2; sx <= 2; sx++) for (let sz = -2; sz <= 2; sz++){
      if (sx*sx + sz*sz > 4.5) continue; tot++;
      const px = b.cx + sx*R/2.2, pz = b.cz + sz*R/2.2;
      if (px >= x0 && px <= x0 + T && pz >= z0 && pz <= z0 + T) inside++;
    }
    b.dens = sum/(Math.PI*R*R*Math.max(.35, inside/tot));
  }
}
const ROOF_ALIAS = {pyramidal:'pyramid', 'half-hipped':'hipped', gambrel:'gabled', mansard:'hipped', saltbox:'gabled', skillion:'gabled', round:'gabled', dome:'dome', onion:'onion', gabled:'gabled', hipped:'hipped', flat:'flat', cone:'pyramid', spire:'pyramid'};

function cleanRing(geom){
  const pts = [];
  for (const g of geom){ if (!g) continue; const [x, z] = toLocal(g.lat, g.lon); pts.push(x, z); }
  if (pts.length >= 4 && Math.abs(pts[0]-pts[pts.length-2]) < 1e-6 && Math.abs(pts[1]-pts[pts.length-1]) < 1e-6) pts.length -= 2;
  return pts;
}
function centroid(r){ let x = 0, z = 0; const n = r.length/2; for (let i = 0; i < r.length; i += 2){ x += r[i]; z += r[i+1]; } return [x/n, z/n]; }
function bboxOf(r){ let minx = 1e9, minz = 1e9, maxx = -1e9, maxz = -1e9;
  for (let i = 0; i < r.length; i += 2){ minx = Math.min(minx, r[i]); maxx = Math.max(maxx, r[i]); minz = Math.min(minz, r[i+1]); maxz = Math.max(maxz, r[i+1]); }
  return {minx, minz, maxx, maxz}; }

function poiFrom(tags){
  if (!tags.name && tags.amenity !== 'school') return null;
  let k = null;
  if (tags.amenity && POI_ICONS[tags.amenity]) k = POI_ICONS[tags.amenity];
  else if (tags.railway === 'station' || tags.public_transport === 'station') k = ['🚉', 'Gare', 3];
  else if (tags.tourism === 'museum') k = ['🏛️', 'Musée', 3];
  else if (tags.tourism === 'attraction' || tags.tourism === 'viewpoint') k = ['⭐', '', 3];
  else if (tags.tourism === 'hotel') k = ['🏨', 'Hôtel', 2];
  else if (tags.leisure === 'stadium') k = ['🏟️', 'Stade', 3];
  else if (tags.leisure === 'park' && tags.name) k = ['🌳', 'Parc', 2];
  else if (tags.shop){ k = tags.shop === 'supermarket' ? ['🛒', '', 1] : tags.shop === 'bakery' ? ['🥐', '', 1] : tags.shop === 'toys' ? ['🧸', '', 1] : ['🛍️', '', 1]; }
  if (!k) return null;
  let icon = k[0];
  if (tags.amenity === 'place_of_worship'){ icon = tags.religion === 'muslim' ? '🕌' : tags.religion === 'jewish' ? '🕍' : tags.religion === 'buddhist' ? '🛕' : '⛪'; }
  return {icon, name: tags.name || k[1], prio: k[2]};
}

/* -------------------------------------------------------------------- */
function parseOSM(json, ti = 0, tj = 0){
  const out = {buildings:[], roads:[], areas:[], trees:[], pois:[], crossings:[], signals:[], ids:[], furn:[], osmLamps:[], entrances:[]};
  const tints = TINTS[cityTints(state.place.id)];
  const roofTiles = ['lisbonne','porto','rome','madrid','barcelone','monaco','istanbul'].includes(state.place.id);
  const take = uid => { if (loadedIds.has(uid) || cityIds.has(uid)) return false; loadedIds.add(uid); out.ids.push(uid); return true; };
  const raw = [];
  const addBuilding = (ring, tags, id) => {
    if (ring.length < 6) return;
    const a = ringArea(ring); if (Math.abs(a) < 4) return;
    const [cx, cz] = centroid(ring);
    if (landmarkExcludes(cx, cz)) return;
    raw.push({ring, tags, id, a, cx, cz});
  };
  const finishBuildings = () => {
    const parts = raw.filter(b => b.tags['building:part'] && !b.tags.building), outl = raw.filter(b => !(b.tags['building:part'] && !b.tags.building));
    computeDensity(outl, ti, tj);
    const id0 = state.place.id, euro = EURO.has(id0);
    for (const {ring, tags, id, a, cx, cz, dens} of outl){
      const hs = hash32(id), area = Math.abs(a), r = (hs % 1000)/1000;
      let h = explicitHeight(tags); const known = isFinite(h);
      if (!known) h = guessHeight(tags, area, dens, r);
      const isHouse = houseLike(tags, h, area);
      let style = chooseStyle(tags, h, area, hs, isHouse);
      const church = style === 'church'; if (church) style = 'stone';
      let roof = ROOF_ALIAS[tags['roof:shape']];
      if (!roof){
        if (isHouse) roof = style === 'villa' && (hs >> 9) % 2 ? 'flat' : style === 'chalet' ? 'gabled' : hs % 100 < 55 ? 'gabled' : 'hipped';
        else if (euro && h <= 24 && area < 1200 && !['glass', 'industrial', 'modern', 'school'].includes(style) && (hs >> 4) % 100 < 50) roof = hs % 2 ? 'hipped' : 'gabled';
        else roof = 'flat';
      }
      const slateCity = ['paris', 'londres', 'berlin', 'amsterdam'].includes(id0);
      const roofMat = roof === 'flat' ? 'flat' : tags['roof:material'] === 'slate' || tags['roof:material'] === 'metal' ? 'slate'
        : tags['roof:material'] === 'roof_tiles' ? 'tiles' : slateCity ? (hs % 5 < 3 ? 'slate' : 'tiles') : (roofTiles || hs % 5) ? 'tiles' : 'slate';
      const tint = tags['building:colour'] || (style === 'brick' || style === 'glass' ? TINTS.white[hs % 4] : style === 'school' ? '#fff3d6' : tints[(hs >> 3) % tints.length]);
      const roofTint = tags['roof:colour'] || (roof === 'flat' ? ['#ffffff', '#e8e8e8', '#d6d6d6', '#f2eee6'][(hs >> 5) % 4] : ['#ffffff', '#efe2da', '#dccbc0', '#c9b6aa'][(hs >> 6) % 4]);
      const shop = !isHouse && (!!tags.shop || b2shop(tags.building) || (h >= 10 && dens > .3 && ['stone','brick','plaster','modern'].includes(style) && hs % 5 < 3));
      const bb = bboxOf(ring);
      const rH = roofHeight(tags); if (rH && roof !== 'flat' && known && h - rH > 2) h -= rH;
      out.buildings.push({id, ring, area:a, h, style, church, roof, tint, roofTint, shop, isHouse, seed:(hs % 9973)/9973, cx, cz, ...bb, roofMat, roofH:rH,
        fh: 2.95 + ((hs >>> 11) % 100)/100*.6, bayK: .85 + ((hs >>> 13) % 100)/100*.45, balc: (hs >>> 15) % 4,
        kind: tags.building, num: houseNum(tags), tintTag: !!tags['building:colour']});
      const p = poiFrom(tags); if (p) out.pois.push({...p, x:cx, z:cz, y:h + 4});
    }
    // parties de bâtiment (« Simple 3D Buildings ») : les vraies formes dessinées par les bénévoles d'OpenStreetMap
    const outlines = out.buildings.slice();
    for (const {ring, tags, id, a, cx, cz} of parts){
      const hs = hash32(id), bb = bboxOf(ring);
      let parent = null;
      for (const o of outlines){ if (cx < o.minx || cx > o.maxx || cz < o.minz || cz > o.maxz) continue; if (pointInPoly(cx, cz, o.ring) && (!parent || Math.abs(o.area) < Math.abs(parent.area))) parent = o; }
      if (!parent) for (const o of nearby(cx, cz, cx, cz)){
        if (o.small || o.isPart || !pointInPoly(cx, cz, o.ring)) continue;
        parent = o; if (!o.hidden){ o.hidden = true; const t = tiles.get(o.tile); if (t) t.dirty = true; }   // le contour voisin sera redessiné sans lui
      }
      let minH = pnum(tags.min_height); if (!isFinite(minH)) minH = (pnum(tags['building:min_level']) || 0)*3.1;
      let h = explicitHeight(tags); if (!isFinite(h)) h = parent ? Math.min(parent.h, minH + 6) : minH + 4;
      if (h < minH + .5) h = minH + 3;
      const roof = ROOF_ALIAS[tags['roof:shape']] || 'flat';
      const rH = roofHeight(tags); if (rH && roof !== 'flat' && h - rH > minH + 1) h -= rH;
      const style = parent ? parent.style : chooseStyle(tags, h, Math.abs(a), hs, false);
      const mat = tags['roof:material'];
      const roofMat = roof === 'flat' ? 'flat' : mat === 'roof_tiles' ? 'tiles' : (mat === 'slate' || mat === 'metal' || mat === 'copper' || mat === 'glass') ? 'slate' : parent && parent.roofMat !== 'flat' ? parent.roofMat : 'slate';
      out.buildings.push({id, ring, area:a, h, minH, style, church:false, roof, roofH:rH, roofMat, shop:false, isHouse:false, isPart:true, parent,
        tint: tags['building:colour'] || (parent ? parent.tint : TINTS.default[hs % 8]),
        roofTint: tags['roof:colour'] || (roof === 'flat' ? (parent ? parent.roofTint : '#e8e8e8') : '#ffffff'),
        seed:(hs % 9973)/9973, cx, cz, ...bb, fh: parent ? parent.fh : 3.1, bayK: parent ? parent.bayK : 1, balc:0, kind: tags['building:part'], num: houseNum(tags), tintTag: !!(tags['building:colour'] || parent?.tintTag)});
      if (parent) parent.hidden = true;     // le contour est remplacé par ses parties (il reste pour les collisions)
    }
  };
  const b2shop = b => b === 'retail' || b === 'commercial' || b === 'supermarket';
  for (const el of json.elements || []){
    const tags = el.tags || {};
    if (el.type === 'node'){
      const [x, z] = toLocal(el.lat, el.lon);
      if (tags.entrance && tags.entrance !== 'emergency' && tags.entrance !== 'exit') out.entrances.push({x, z, t: tags.entrance === 'main' ? 2 : tags.entrance === 'garage' ? 3 : 1, num: houseNum(tags)});
      if (tags.natural === 'tree') out.trees.push(x, z);
      else if (tags.highway === 'crossing') out.crossings.push(x, z);
      else if (tags.highway === 'traffic_signals') out.signals.push(x, z);
      else if (tags.highway === 'street_lamp') out.osmLamps.push(x, z);
      else if (tags.highway === 'bus_stop'){ out.furn.push({t:'bus', x, z}); if (tags.name) out.pois.push({icon:'🚏', name:tags.name, prio:2, x, z, y:3.6}); }
      else if (tags.highway === 'stop' || tags.highway === 'give_way') out.furn.push({t: tags.highway === 'stop' ? 'stop' : 'give', x, z, back: tags.direction === 'backward'});
      const FT = {bench:'bench', waste_basket:'bin', post_box:'post', fountain:'fountain', drinking_water:'tap'}[tags.amenity];
      if (FT) out.furn.push({t:FT, x, z});
      const p = poiFrom(tags); if (p) out.pois.push({...p, x, z, y:5});
      continue;
    }
    const uid = (el.type === 'relation' ? 1e11 : 0) + el.id;
    if (el.type === 'way' && el.geometry){
      if (tags.building || tags['building:part']){
        if (tags.building === 'roof' || tags.location === 'underground' || parseFloat(tags.layer) < 0) continue;
        if (!take(uid)) continue;
        addBuilding(cleanRing(el.geometry), tags, el.id);
      } else if (tags.highway){
        if (tags.tunnel === 'yes' || tags.tunnel === 'building_passage' || tags.area === 'yes' || tags.highway === 'proposed' || tags.highway === 'construction') continue;
        const w = ROAD_W[tags.highway]; if (!w || !take(uid)) continue;
        const pts = []; for (const g of el.geometry){ if (g){ const [x, z] = toLocal(g.lat, g.lon); pts.push(x, z); } }
        const lanes = parseFloat(tags.lanes);
        const drive = DRIVABLE.has(tags.highway);
        const width = isFinite(lanes) && lanes > 0 && drive && tags.highway !== 'service' ? Math.max(w*.7, Math.min(lanes, 6)*3.2) : w;
        out.roads.push({pts, w:width, kind:tags.highway, drive, maxspeed: parseFloat(String(tags.maxspeed || '').replace(/[^0-9.]/g, '')) * (/mph/.test(tags.maxspeed || '') ? 1.609 : 1) | 0 || 0, foot:FOOT.has(tags.highway), oneway: tags.oneway === 'yes' || tags.junction === 'roundabout',
          sidewalk: drive && !['motorway','motorway_link','trunk','service','track'].includes(tags.highway) && tags.sidewalk !== 'no', name:tags.name});
      } else if (tags.natural === 'tree_row'){
        if (!take(uid)) continue;
        const p = cleanRing(el.geometry);
        for (let i = 0; i + 3 < p.length; i += 2){ const L = Math.hypot(p[i+2]-p[i], p[i+3]-p[i+1]); for (let s = 0; s < L; s += 8){ const t = s/L; out.trees.push(lerpN(p[i], p[i+2], t), lerpN(p[i+1], p[i+3], t)); } }
      } else {
        if (!take(uid)) continue;
        const ring = cleanRing(el.geometry); if (ring.length < 6) continue;
        let kind = 'grass';
        const n = tags.natural, l = tags.leisure, lu = tags.landuse, am = tags.amenity;
        if (n === 'water' || tags.waterway === 'riverbank') kind = 'water';
        else if (n === 'wood' || lu === 'forest' || n === 'scrub') kind = 'wood';
        else if (l === 'pitch') kind = 'pitch';
        else if (l === 'playground') kind = 'playground';
        else if (am === 'parking') kind = 'parking';
        else if (am && /school|kindergarten|university|college|hospital/.test(am) || l === 'schoolyard' || l === 'stadium') kind = 'campus';
        else if (lu === 'cemetery') kind = 'cemetery';
        const bb = bboxOf(ring);
        out.areas.push({ring, kind, ...bb, area:Math.abs(ringArea(ring)), parkType:tags.parking});
        const p = poiFrom(tags); if (p && kind !== 'parking'){ const [cx, cz] = centroid(ring); out.pois.push({...p, x:cx, z:cz, y:6}); }
      }
    } else if (el.type === 'relation' && (tags.building || tags['building:part']) && el.members){
      if (!take(uid)) continue;
      let k = 0;
      for (const m of el.members){
        if (m.role !== 'outer' || !m.geometry) continue;
        const g = m.geometry; if (g.length < 4 || !g[0] || !g[g.length-1]) continue;
        if (Math.abs(g[0].lat - g[g.length-1].lat) > 1e-9 || Math.abs(g[0].lon - g[g.length-1].lon) > 1e-9) continue;
        addBuilding(cleanRing(g), tags, el.id * 31 + (k++));
      }
    }
  }
  finishBuildings();
  return out;
}
const lerpN = (a, b, t) => a + (b - a)*t;

// Ville imaginaire si OpenStreetMap n'est pas joignable
function fallbackData(i, j){
  const rnd = mulberry(hash32(i*7919 + j*104729 + 17));
  const out = {buildings:[], roads:[], areas:[], trees:[], pois:[], crossings:[], signals:[], ids:[], furn:[], osmLamps:[]};
  const x0 = i*T - T/2, z0 = j*T - T/2, B = 100, RW = 12;
  for (let x = Math.ceil(x0/B)*B; x < x0 + T; x += B){ const pts = []; for (let z = z0; z <= z0 + T + .01; z += B/2) pts.push(x, z); out.roads.push({pts, w:RW, kind:'secondary', drive:true, sidewalk:true}); }
  for (let z = Math.ceil(z0/B)*B; z < z0 + T; z += B){ const pts = []; for (let x = x0; x <= x0 + T + .01; x += B/2) pts.push(x, z); out.roads.push({pts, w:RW, kind:'secondary', drive:true, sidewalk:true}); }
  for (let x = Math.ceil(x0/B)*B; x < x0 + T; x += B) for (let z = Math.ceil(z0/B)*B; z < z0 + T; z += B){
    if (rnd() < .5) out.signals.push(x + 3, z + 3);
    out.crossings.push(x, z + 9, x + 9, z);
  }
  const tints = TINTS.default;
  let id = (i*1000 + j)*100;
  for (let bx = Math.floor(x0/B)*B; bx < x0 + T; bx += B) for (let bz = Math.floor(z0/B)*B; bz < z0 + T; bz += B){
    if (bx < x0 - 1 || bz < z0 - 1) continue;
    const ix = bx + RW/2 + 3.5, iz = bz + RW/2 + 3.5, S = B - RW - 7;
    if (rnd() < .12){
      out.areas.push({ring:[ix,iz, ix+S,iz, ix+S,iz+S, ix,iz+S], kind:'grass', minx:ix, minz:iz, maxx:ix+S, maxz:iz+S, area:S*S});
      if (rnd() < .5) out.pois.push({icon:'🏫', name:'École du Parc', prio:3, x:ix + S/2, z:iz + S/2, y:6});
      continue;
    }
    const n = rnd() < .5 ? 2 : 3, s = S/n;
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++){
      const px = ix + a*s + .5, pz = iz + b*s + .5, w = s - 1;
      const ring = [px,pz, px+w,pz, px+w,pz+w, px,pz+w], hs = hash32(++id), h = rnd() < .2 ? 6 : 10 + rnd()*rnd()*50;
      const style = h > 45 ? 'glass' : ['stone','plaster','brick','modern'][hs % 4];
      out.buildings.push({id, ring, area:w*w, h, style, roof: h < 9 ? 'gabled' : 'flat', tint:tints[hs % tints.length], roofTint:'#ffffff', roofMat: h < 9 ? 'tiles' : 'flat',
        shop: h > 10 && hs % 2 === 0, seed:(hs % 9973)/9973, cx:px + w/2, cz:pz + w/2, minx:px, minz:pz, maxx:px+w, maxz:pz+w});
    }
  }
  return out;
}

async function fetchOverpass(q, gen, timeout = 28000){
  for (let attempt = 0; attempt < MIRRORS.length; attempt++){
    if (gen !== state.gen) return null;
    const url = MIRRORS[(mirrorIdx + attempt) % MIRRORS.length];
    const ac = new AbortController(); const to = setTimeout(() => ac.abort(), timeout);
    try {
      const r = await fetch(url, {method:'POST', body:'data=' + encodeURIComponent(q), signal:ac.signal, headers:{'Content-Type':'application/x-www-form-urlencoded'}});
      clearTimeout(to);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      mirrorIdx = (mirrorIdx + attempt) % MIRRORS.length;
      return j;
    } catch (err){ clearTimeout(to); console.warn('Overpass', url, err.message); }
  }
  return null;
}
function tileQuery(i, j){
  const x0 = i*T - T/2, z0 = j*T - T/2;
  const [n, w] = toLatLon(x0, z0), [s, e] = toLatLon(x0 + T, z0 + T);
  const b = `(${s.toFixed(6)},${w.toFixed(6)},${n.toFixed(6)},${e.toFixed(6)})`;
  return `[out:json][timeout:25];(way["building"]${b};relation["building"]${b};way["building:part"]${b};relation["building:part"]${b};way["highway"]${b};` +
    `way["leisure"~"^(park|garden|pitch|playground|schoolyard|stadium)$"]${b};way["landuse"~"^(grass|forest|meadow|recreation_ground|village_green|cemetery)$"]${b};` +
    `way["natural"~"^(water|wood|scrub|tree_row)$"]${b};way["waterway"="riverbank"]${b};way["amenity"~"^(school|kindergarten|university|college|hospital|parking)$"]${b};` +
    `node["natural"="tree"]${b};node["highway"~"^(crossing|traffic_signals|bus_stop|stop|give_way|street_lamp)$"]${b};node["entrance"]${b};node["amenity"~"^(bench|waste_basket|post_box|fountain|drinking_water)$"]${b};node["name"]["amenity"]${b};node["name"]["tourism"]${b};node["railway"="station"]${b};);out geom qt;`;
}

/* ======================= construction des maillages ======================= */
class GeoBuf {
  constructor(seed = false){ this.p = []; this.n = []; this.c = []; this.uv = []; this.s = seed ? [] : null; }
  tri(a, b, c, n, col, ua = [0,0], ub = [0,0], uc = [0,0], seed = 0){
    const ux = b[0]-a[0], uy = b[1]-a[1], uz = b[2]-a[2], vx = c[0]-a[0], vy = c[1]-a[1], vz = c[2]-a[2];
    let cx = uy*vz-uz*vy, cy = uz*vx-ux*vz, cz = ux*vy-uy*vx;
    if (!n){ const l = Math.hypot(cx, cy, cz) || 1; n = [cx/l, cy/l, cz/l]; if (n[1] < 0) n = [-n[0], -n[1], -n[2]]; }
    if (cx*n[0] + cy*n[1] + cz*n[2] < 0){ [b, c] = [c, b]; [ub, uc] = [uc, ub]; }
    this.p.push(a[0],a[1],a[2], b[0],b[1],b[2], c[0],c[1],c[2]);
    this.n.push(n[0],n[1],n[2], n[0],n[1],n[2], n[0],n[1],n[2]);
    this.c.push(col.r,col.g,col.b, col.r,col.g,col.b, col.r,col.g,col.b);
    this.uv.push(ua[0],ua[1], ub[0],ub[1], uc[0],uc[1]);
    if (this.s) this.s.push(seed, seed, seed);
  }
  quad(a, b, c, d, n, col, ua, ub, uc, ud, seed){ this.tri(a, b, c, n, col, ua, ub, uc, seed); this.tri(a, c, d, n, col, ua, uc, ud, seed); }
  // triangle horizontal avec UV planaires
  flat(a, b, c, col, sc = .25){ this.tri(a, b, c, UP, col, [a[0]*sc, a[2]*sc], [b[0]*sc, b[2]*sc], [c[0]*sc, c[2]*sc]); }
  mesh(mat, cast = false){
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.s) g.setAttribute('seed', new THREE.Float32BufferAttribute(this.s, 1));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = cast;
    return m;
  }
}
const UP = [0, 1, 0];
const colCache = new Map();
const col = hex => { let c = colCache.get(hex); if (!c){ c = new THREE.Color(hex); colCache.set(hex, c); } return c; };
const tmpCol = new THREE.Color();
const shade = (hex, k) => tmpCol.set(hex).multiplyScalar(k).clone();

function triangulate(ring, holes = []){
  const v = []; for (let i = 0; i < ring.length; i += 2) v.push(new THREE.Vector2(ring[i], ring[i+1]));
  const hs = holes.map(h => { const a = []; for (let i = 0; i < h.length; i += 2) a.push(new THREE.Vector2(h[i], h[i+1])); return a; });
  try { const f = THREE.ShapeUtils.triangulateShape(v, hs); const all = v.concat(...hs); return {f, all}; } catch { return {f:[], all:v}; }
}
// vérifie qu'un lac est correct : la surface des triangles doit égaler celle du contour (moins les îles),
// et il ne doit pas recouvrir des bâtiments déjà chargés
function waterOk(f, all, flat, holes){
  if (!f.length) return false;
  let tri = 0;
  for (const [a, b, c] of f) tri += Math.abs((all[b].x - all[a].x)*(all[c].y - all[a].y) - (all[c].x - all[a].x)*(all[b].y - all[a].y))/2;
  let want = Math.abs(ringArea(flat)); for (const h of holes) want -= Math.abs(ringArea(h));
  if (want <= 0 || Math.abs(tri - want)/want > .03) return false;
  let inside = 0;
  for (const t of tiles.values()) for (const b of t.data?.buildings || []) if (pointInPoly(b.cx, b.cz, flat) && !holes.some(h => pointInPoly(b.cx, b.cz, h)) && ++inside > 3) return false;
  return true;
}
function obb(r){
  let best = null; const n = r.length/2;
  for (let i = 0; i < n; i++){
    const j = (i + 1) % n; let dx = r[2*j] - r[2*i], dz = r[2*j+1] - r[2*i+1]; const L = Math.hypot(dx, dz); if (L < .5) continue; dx /= L; dz /= L;
    let a = 1e9, b = -1e9, c = 1e9, d = -1e9;
    for (let k = 0; k < n; k++){ const u = r[2*k]*dx + r[2*k+1]*dz, v = -r[2*k]*dz + r[2*k+1]*dx; a = Math.min(a, u); b = Math.max(b, u); c = Math.min(c, v); d = Math.max(d, v); }
    const area = (b - a)*(d - c); if (!best || area < best.area) best = {area, dx, dz, a, b, c, d};
  }
  return best;
}
function isConvex(r){
  const n = r.length/2; let sg = 0;
  for (let i = 0; i < n; i++){
    const a = i, b = (i + 1) % n, c = (i + 2) % n;
    const cr = (r[2*b]-r[2*a])*(r[2*c+1]-r[2*b+1]) - (r[2*b+1]-r[2*a+1])*(r[2*c]-r[2*b]);
    if (Math.abs(cr) < 1e-6) continue; const s = Math.sign(cr); if (sg && s !== sg) return false; sg = s;
  }
  return true;
}

const DOOR_COLS = ['#5a3a22', '#2f4f3a', '#7a1f1f', '#1f3550', '#222426', '#e8e4da', '#8a6a3a', '#3c3f42', '#6b2d3a', '#41556b'];
const BLUE_PLATE = new Set(['geneve', 'zurich', 'lausanne', 'berne', 'paris', 'lisbonne', 'porto', 'monaco']);
// couleur propre à chaque bâtiment : la teinte de base varie un peu (sauf si OpenStreetMap donne la vraie couleur)
function tintOf(b){
  const c = col(b.tint).clone();
  if (!b.tintTag){ const h = hash32((b.id | 0) ^ 0x2545f491); c.offsetHSL(((h & 255)/255 - .5)*.03, (((h >>> 8) & 255)/255 - .5)*.1, (((h >>> 16) & 255)/255 - .5)*.08); }
  return c;
}
// boîte posée contre un mur : u = le long du mur, n = vers l'extérieur ; centrée en (ox, oz) sur le mur, de y à y + h, de 0 à dp devant le mur
function obox(G, ox, y, oz, ux, uz, nx, nz, w, h, dp, c, bottom = false, back = 0){
  const P = (a, yy, d) => [ox + ux*a + nx*d, yy, oz + uz*a + nz*d], a0 = -w/2, a1 = w/2, y1 = y + h;
  G.quad(P(a0, y, dp), P(a1, y, dp), P(a1, y1, dp), P(a0, y1, dp), [nx, 0, nz], c);
  G.quad(P(a1, y, back), P(a1, y, dp), P(a1, y1, dp), P(a1, y1, back), [ux, 0, uz], c);
  G.quad(P(a0, y, dp), P(a0, y, back), P(a0, y1, back), P(a0, y1, dp), [-ux, 0, -uz], c);
  G.quad(P(a0, y1, back), P(a1, y1, back), P(a1, y1, dp), P(a0, y1, dp), UP, c);
  if (bottom) G.quad(P(a0, y, back), P(a1, y, back), P(a1, y, dp), P(a0, y, dp), [0, -1, 0], c);
}
// un mur mitoyen (collé au voisin) n'a ni porte ni balcon
function wallFree(b, e, s){
  const px = e.ax + e.ux*s + e.nx*1.3, pz = e.az + e.uz*s + e.nz*1.3;
  for (const o of nearby(px, pz, px, pz)) if (o !== b && !o.small && !(o.isPart && o.minH > 2.5) && pointInPoly(px, pz, o.ring)) return false;
  return true;
}
// porte d'entrée : marche, encadrement, vantail (bois à panneaux ou vitré), poignée, auvent, numéro de rue
function addDoor(B, b, e, s, kind, num){
  const ox = e.ax + e.ux*s, oz = e.az + e.uz*s, {ux, uz, nx, nz} = e, P = B.plain, hs = hash32((b.id | 0) ^ 0x51ed);
  const garage = kind === 3 || b.kind === 'garage' || b.kind === 'garages' || (b.style === 'industrial' && kind !== 2);
  const big = !garage && !b.isHouse, w = garage ? (b.style === 'industrial' ? 4.2 : 2.6) : b.style === 'school' ? 2.6 : big ? 1.8 : 1.0;
  const h = garage ? (b.style === 'industrial' ? 4 : 2.3) : big ? 2.7 : 2.2;
  const F = [nx, 0, nz], Q = (o) => (a, y) => [ox + ux*a + nx*o, y, oz + uz*a + nz*o];
  if (garage){
    const gc = ['#d5d7d8', '#9aa1a6', '#ecebe6', '#6c7378', '#7a5236'][hs % 5], q1 = Q(.05), q2 = Q(.06);
    obox(P, ox, 0, oz, ux, uz, nx, nz, w + .3, h + .15, .04, b.isHouse ? col('#f1ede4') : shade(b.tint, .7));
    P.quad(q1(-w/2, 0), q1(w/2, 0), q1(w/2, h), q1(-w/2, h), F, col(gc));
    const lc = shade(gc, .78);
    for (let y = .28; y < h - .05; y += .42) P.quad(q2(-w/2, y), q2(w/2, y), q2(w/2, y + .04), q2(-w/2, y + .04), F, lc);
    return;
  }
  const dHex = b.isHouse ? DOOR_COLS[hs % DOOR_COLS.length] : ['#2a2c2f', '#3a3f45', '#6b4a2e', '#1f3550', '#b9b5ac'][hs % 5];
  const trim = b.isHouse ? col(['#f3efe6', '#e2dccf', '#5a4a3c'][(hs >>> 5) % 3]) : shade(b.tint, .66);
  obox(P, ox, 0, oz, ux, uz, nx, nz, w + 1.0, .17, .6, col('#b1aca3'));                         // marche
  const y0 = .17;
  obox(P, ox, y0, oz, ux, uz, nx, nz, w + .32, h + .16, .06, trim);                              // encadrement
  const q1 = Q(.065), q2 = Q(.072), dc = col(dHex);
  P.quad(q1(-w/2, y0), q1(w/2, y0), q1(w/2, y0 + h), q1(-w/2, y0 + h), F, dc);
  const glass = col('#26323c');
  if (big){
    // porte d'immeuble : deux battants vitrés et une imposte
    for (const [a0, a1] of [[-w/2 + .1, -.04], [.04, w/2 - .1]]) P.quad(q2(a0, y0 + .3), q2(a1, y0 + .3), q2(a1, y0 + h - .55), q2(a0, y0 + h - .55), F, glass);
    P.quad(q2(-w/2 + .1, y0 + h - .45), q2(w/2 - .1, y0 + h - .45), q2(w/2 - .1, y0 + h - .1), q2(-w/2 + .1, y0 + h - .1), F, glass);
    obox(P, ox + ux*.18, y0 + .9, oz + uz*.18, ux, uz, nx, nz, .04, .5, .14, col('#c8c8c4'));   // barre de tirage
  } else {
    // porte de maison : petite vitre en haut, panneaux en bas, poignée dorée
    const pc = shade(dHex, .8);
    P.quad(q2(-w/2 + .14, y0 + h*.6), q2(w/2 - .14, y0 + h*.6), q2(w/2 - .14, y0 + h - .16), q2(-w/2 + .14, y0 + h - .16), F, glass);
    P.quad(q2(-w/2 + .14, y0 + .18), q2(-.04, y0 + .18), q2(-.04, y0 + h*.52), q2(-w/2 + .14, y0 + h*.52), F, pc);
    P.quad(q2(.04, y0 + .18), q2(w/2 - .14, y0 + .18), q2(w/2 - .14, y0 + h*.52), q2(.04, y0 + h*.52), F, pc);
    obox(P, ox + ux*(w/2 - .12), y0 + 1.0, oz + uz*(w/2 - .12), ux, uz, nx, nz, .06, .06, .13, col('#c9a646'));
  }
  // auvent (marquise vitrée des immeubles, petit toit des maisons)
  if (big || hs % 3 === 0){
    const cw = w + (big ? 1.6 : .9), cd = big ? 1.4 : .85, cc = big ? col(['#3a3f45', '#d8dde0', '#9aa5ad'][(hs >>> 7) % 3]) : col(b.roofTint && b.roof !== 'flat' ? '#7d4b3a' : '#5a5e63');
    obox(P, ox, y0 + h + .3, oz, ux, uz, nx, nz, cw, .14, cd, cc, true);
    if (big) obox(P, ox, y0 + h + .44, oz, ux, uz, nx, nz, .18, .5, .06, cc);                     // fixation
  }
  // numéro de rue (le vrai, s'il est dans OpenStreetMap)
  if (num){
    const blue = BLUE_PLATE.has(state.place?.id), dw = .13, pw = num.length*dw + .12, ph = .22;
    const pxo = ox + ux*(w/2 + .3 + pw/2), pzo = oz + uz*(w/2 + .3 + pw/2), py = y0 + h - .2;
    obox(P, pxo, py, pzo, ux, uz, nx, nz, pw, ph, .02, col(blue ? '#1d4f91' : '#f4f2ec'));
    const q3 = (a, y) => [pxo + ux*a + nx*.025, y, pzo + uz*a + nz*.025], dcol = col(blue ? '#ffffff' : '#1b1d20');
    for (let k = 0; k < num.length; k++){
      const d = +num[k], a0 = -pw/2 + .06 + k*dw, u0 = d/10, u1 = (d + 1)/10;
      B.digits.quad(q3(a0, py + .03), q3(a0 + dw, py + .03), q3(a0 + dw, py + ph - .03), q3(a0, py + ph - .03), F, dcol, [u0, 0], [u1, 0], [u1, 1], [u0, 1]);
    }
  }
}
// balcon : dalle, garde-corps devant et sur les côtés (fer forgé, verre ou bois selon le bâtiment)
function balcony(B, e, s, w, y, dp, slabC, railC, rail, lowQ){
  const ox = e.ax + e.ux*s, oz = e.az + e.uz*s, {ux, uz, nx, nz} = e;
  obox(B.plain, ox, y - .2, oz, ux, uz, nx, nz, w, .2, dp, slabC, true);
  const R = rail === 'glass' ? B.railGlass : B.rail, rh = rail === 'glass' ? 1.05 : .98, d = dp - .04;
  const P = (a, yy, dd) => [ox + ux*a + nx*dd, yy, oz + uz*a + nz*dd], k = rail === 'wood' ? 1.4 : 2.2;
  R.quad(P(-w/2, y, d), P(w/2, y, d), P(w/2, y + rh, d), P(-w/2, y + rh, d), [nx, 0, nz], railC, [0, 0], [w*k, 0], [w*k, 1], [0, 1]);
  if (lowQ) return;
  R.quad(P(w/2 - .03, y, .05), P(w/2 - .03, y, d), P(w/2 - .03, y + rh, d), P(w/2 - .03, y + rh, .05), [ux, 0, uz], railC, [0, 0], [d*k, 0], [d*k, 1], [0, 1]);
  R.quad(P(-w/2 + .03, y, d), P(-w/2 + .03, y, .05), P(-w/2 + .03, y + rh, .05), P(-w/2 + .03, y + rh, d), [-ux, 0, -uz], railC, [0, 0], [d*k, 0], [d*k, 1], [0, 1]);
}
function addBalconies(B, b, E, floors, fhh, yb, ctx){
  const st = b.style;
  if (!b.balc || !['plaster', 'modern', 'stone', 'brick', 'chalet', 'villa'].includes(st)) return;
  if (st === 'brick' && (b.balc < 3 || state.place?.id === 'newyork')) return;
  const free = e => e.L >= 5 && wallFree(b, e, e.L*.25) && wallFree(b, e, e.L*.5) && wallFree(b, e, e.L*.75);
  const fronts = E.filter(free).sort((a, c) => c.L - a.L).slice(0, st === 'chalet' ? 1 : 2);
  const hs = hash32((b.id | 0) ^ 0x7f4a7c15);
  const rail = st === 'modern' || st === 'villa' ? 'glass' : st === 'chalet' ? 'wood' : (hs % 5 === 0 ? 'glass' : 'iron');
  const slabC = st === 'chalet' ? col('#7a5536') : shade(b.tint, st === 'modern' ? .94 : .86);
  const railC = rail === 'wood' ? col('#7a5232') : rail === 'glass' ? col('#d4e6ee') : col(['#1d1f22', '#26292d', '#3a3326', '#efefea', '#2d3a33'][hs % 5]);
  let pat = b.balc; if (st === 'stone' && ['paris', 'lyon', 'bruxelles'].includes(state.place?.id)) pat = 3;
  let left = ctx.lowQ ? 24 : 80;
  const put = (e, s, w, y, dp) => { if (left-- > 0) balcony(B, e, s, w, y, dp, slabC, railC, rail, ctx.lowQ); };
  for (const e of fronts){
    const cw = e.L/e.bays;
    if (st === 'chalet'){ if (floors >= 2) put(e, e.L/2, e.L - .4, yb + fhh, 1.25); continue; }
    if (st === 'villa'){ if (floors >= 2 && b.roof === 'flat') put(e, e.L/2, Math.min(e.L - 1, 7), yb + fhh, 1.6); continue; }
    if (floors < 2) continue;
    if (pat === 3 && st === 'stone'){
      // balcons filants des immeubles en pierre : au 2e étage et au dernier
      for (const f of new Set([Math.min(2, floors - 1), floors - 1])) if (f >= 1) put(e, e.L/2, e.L - .3, yb + f*fhh, .6);
    } else if (pat === 2 && (st === 'modern' || st === 'plaster')){
      for (let f = 1; f < floors; f++) put(e, e.L/2, e.L - .6, yb + f*fhh, 1.35);
    } else {
      // balcons séparés, empilés devant une fenêtre sur deux
      for (let k = e.bays > 2 ? 1 : 0; k < e.bays; k += 2) for (let f = 1; f < floors; f++) put(e, (k + .5)*cw, Math.min(cw*1.7, cw + 1.2), yb + f*fhh, 1.15);
    }
  }
  // toit-terrasse des villas modernes : garde-corps vitré tout autour
  if (st === 'villa' && b.roof === 'flat' && b.balc >= 2 && !ctx.lowQ){
    for (const e of E){ const P = (a, d) => [e.ax + e.ux*a - e.nx*d, 0, e.az + e.uz*a - e.nz*d], H = b.h, A = P(.1, .15), Bp = P(e.L - .1, .15);
      B.railGlass.quad([A[0], H, A[2]], [Bp[0], H, Bp[2]], [Bp[0], H + 1, Bp[2]], [A[0], H + 1, A[2]], [e.nx, 0, e.nz], col('#d4e6ee'), [0, 0], [1, 0], [1, 1], [0, 1]); }
  }
}
// coupole ou bulbe (églises orthodoxes, mosquées, observatoires…) : le contour est resserré étage par étage
function domeRoof(G, b, r, H, rh, rc, onion){
  const n = r.length/2, cx = b.cx, cz = b.cz, K = onion ? 9 : 7;
  const prof = t => onion ? (t < .38 ? 1 + .22*Math.sin(t/.38*Math.PI/2) : 1.22*Math.pow(Math.cos((t - .38)/.62*Math.PI/2), 1.3)) : Math.cos(t*Math.PI/2);
  const ht = t => onion ? t : Math.sin(t*Math.PI/2);
  const top = H + rh;
  for (let k = 0; k < K; k++){
    const t0 = k/K, t1 = (k + 1)/K, s0 = prof(t0), s1 = prof(t1), y0 = H + rh*ht(t0), y1 = H + rh*ht(t1);
    for (let i = 0; i < n; i++){
      const j = (i + 1) % n, ax = r[2*i] - cx, az = r[2*i+1] - cz, bx = r[2*j] - cx, bz = r[2*j+1] - cz;
      const A = [cx + ax*s0, y0, cz + az*s0], Bp = [cx + bx*s0, y0, cz + bz*s0], C2 = [cx + bx*s1, y1, cz + bz*s1], D = [cx + ax*s1, y1, cz + az*s1];
      const mx = (ax + bx)/2, mz = (az + bz)/2, ml = Math.hypot(mx, mz) || 1, dy = (s0 - s1)*ml/Math.max(.01, y1 - y0);
      const nl = Math.hypot(1, dy), nrm = [mx/ml/nl, dy/nl, mz/ml/nl];
      G.tri(A, Bp, C2, nrm, rc, uvp(A), uvp(Bp), uvp(C2)); if (s1 > .001) G.tri(A, C2, D, nrm, rc, uvp(A), uvp(C2), uvp(D));
    }
  }
  if (onion || rh > 6){ boxAt(G, cx, top - .1, cz, .14, rh*.25 + .8, .14, col('#c9a646')); }   // flèche dorée
}

function buildBuilding(b, B, rnd, ctx){
  if (b.hidden) return;                     // remplacé par ses « parties » 3D
  const lod = ctx.lod, r = b.ring, n = r.length/2, sgn = b.area > 0 ? 1 : -1;
  const y0 = b.minH || 0, H = Math.max(b.h, y0 + .6);
  const style = b.style, [cellsX, bayW0] = STYLE_META[style], bayW = bayW0*(b.bayK || 1);
  const wc = tintOf(b), seed = b.seed;
  const shopH = b.shop && H > 7 && y0 < .5 ? 4.2 : 0;
  const floors = Math.max(1, Math.round((H - y0 - shopH)/(b.fh || 3.2)));
  const fhh = (H - y0 - shopH)/floors;                       // hauteur d'étage propre à ce bâtiment
  const vb = y0 > .5 ? (Math.round(y0/fhh) % 4)/4 : 0;        // fenêtres alignées entre parties superposées
  const isH = ['house', 'chalet', 'villa'].includes(style);
  let longest = 0, lmax = 0;
  for (let i = 0; i < n; i++){ const j = (i + 1) % n, L = Math.hypot(r[2*j] - r[2*i], r[2*j+1] - r[2*i+1]); if (L > lmax){ lmax = L; longest = i; } }
  const E = [];
  for (let i = 0; i < n; i++){
    const j = (i + 1) % n, ax = r[2*i], az = r[2*i+1], bx = r[2*j], bz = r[2*j+1];
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz); if (L < .05) continue;
    const nn = [sgn*dz/L, 0, -sgn*dx/L];
    // sens de lecture de la texture : de gauche à droite vu depuis la rue
    const flip = sgn > 0, bays = Math.max(1, Math.round(L/bayW));
    let u0 = i*4 + (isH && i !== longest ? .5 : 0), u1 = u0 + bays/cellsX; if (flip) [u0, u1] = [u1, u0];
    if (shopH){
      const sb = Math.max(1, Math.round(L/4)); let s0 = i*4, s1 = s0 + sb/4; if (flip) [s0, s1] = [s1, s0];
      B.shop.quad([ax,0,az], [bx,0,bz], [bx,shopH,bz], [ax,shopH,az], nn, wc, [s0,0], [s1,0], [s1,1], [s0,1], seed);
    }
    const yb = y0 + shopH, v1 = vb + floors/4;
    B[style].quad([ax,yb,az], [bx,yb,bz], [bx,H,bz], [ax,H,az], nn, wc, [u0,vb], [u1,vb], [u1,v1], [u0,v1], seed);
    E.push({ax, az, bx, bz, L, ux:dx/L, uz:dz/L, nx:nn[0], nz:nn[2], bays});
    // corniche et acrotère
    if (!lod && b.roof === 'flat' && H - y0 > 7 && style !== 'glass' && style !== 'industrial'){
      const o = .28, cc = shade(b.tint, .82);
      const A = [ax + nn[0]*o, H - .45, az + nn[2]*o], Bp = [bx + nn[0]*o, H - .45, bz + nn[2]*o];
      const C2 = [bx + nn[0]*o, H + .25, bz + nn[2]*o], D2 = [ax + nn[0]*o, H + .25, az + nn[2]*o];
      B.plain.quad(A, Bp, C2, D2, nn, cc);
      B.plain.quad([ax, H + .25, az], [bx, H + .25, bz], C2, D2, UP, cc);
      B.plain.quad([ax, H - .45, az], [bx, H - .45, bz], Bp, A, [0, -1, 0], cc);
      B.plain.quad([ax, H, az], [bx, H, bz], [bx, H + .25, bz], [ax, H + .25, az], [-nn[0], 0, -nn[2]], cc);
    }
  }
  // dessous des parties en hauteur (avancées, passages couverts, étages en porte-à-faux)
  if (y0 > .5){ const {f, all} = triangulate(r), uc = shade(b.tint, .5);
    for (const [a, c, d] of f) B.plain.tri([all[a].x, y0, all[a].y], [all[c].x, y0, all[c].y], [all[d].x, y0, all[d].y], [0, -1, 0], uc); }
  const rc = col(b.roofTint);
  let roof = b.roof;
  const ob = (roof === 'gabled' || roof === 'hipped' || roof === 'pyramid') ? obb(r) : null;
  const rect = ob && Math.abs(b.area)/ob.area > .78;
  if ((roof === 'gabled' || roof === 'hipped') && !rect) roof = isConvex(r) ? 'pyramid' : 'flat';
  if (roof === 'pyramid' && !rect && !isConvex(r)) roof = 'flat';
  const RM = B['roof_' + (b.roofMat === 'flat' ? 'slate' : b.roofMat || 'tiles')];
  const rH = b.roofH ? clamp(b.roofH, .4, 60) : 0;
  if (roof === 'flat'){
    const {f, all} = triangulate(r);
    for (const [a, c, d] of f) B.roof_flat.flat([all[a].x, H, all[a].y], [all[c].x, H, all[c].y], [all[d].x, H, all[d].y], rc, .2);
    // équipements sur le toit (clim, cheminées, châteaux d'eau à New York)
    if (!lod && !b.isPart && Math.abs(b.area) > 120 && style !== 'house'){
      const k = 1 + Math.floor(rnd()*3);
      for (let q = 0; q < k*3 && q < 9; q++){
        const px = lerpN(b.minx, b.maxx, .2 + rnd()*.6), pz = lerpN(b.minz, b.maxz, .2 + rnd()*.6);
        if (!pointInPoly(px, pz, r)) continue;
        if (state.place?.id === 'newyork' && rnd() < .3 && H > 20) waterTower(B.plain, px, H, pz);
        else boxAt(B.plain, px, H, pz, 1 + rnd()*2.5, .8 + rnd()*1.4, 1 + rnd()*2.5, col('#b9bcbf'));
        if (q >= k) break;
      }
    }
  } else if (roof === 'dome' || roof === 'onion'){
    let rad = 0; for (let i = 0; i < n; i++) rad += Math.hypot(r[2*i] - b.cx, r[2*i+1] - b.cz); rad /= n;
    domeRoof(RM, b, r, H, rH || (roof === 'onion' ? rad*1.7 : rad*.9), rc, roof === 'onion');
  } else if (roof === 'gabled' || roof === 'hipped'){
    const {dx, dz, a, b: bu, c, d} = ob;
    const long = (bu - a) >= (d - c);
    const W = (u, v, y) => [u*dx - v*dz, y, u*dz + v*dx];
    const o = b.isPart ? .05 : .35, half = long ? (d - c)/2 : (bu - a)/2, rh = rH || Math.min(half*.85, 4.5);
    const mu = (a + bu)/2, mv = (c + d)/2;
    if (long){
      const hip = roof === 'hipped' ? Math.min(half, (bu - a)/2 - .5) : 0;
      const R1 = W(a + hip, mv, H + rh), R2 = W(bu - hip, mv, H + rh);
      const P = [W(a - o, c - o, H - .2), W(bu + o, c - o, H - .2), W(bu + o, d + o, H - .2), W(a - o, d + o, H - .2)];
      roofTri(RM, P[0], P[1], R2, R1, rc); roofTri(RM, P[2], P[3], R1, R2, rc);
      if (hip){ RM.tri(P[1], P[2], R2, null, rc, uvp(P[1]), uvp(P[2]), uvp(R2)); RM.tri(P[3], P[0], R1, null, rc, uvp(P[3]), uvp(P[0]), uvp(R1)); }
      else { gable(B[style], W(a, c, H), W(a, d, H), W(a, mv, H + rh), [-dx, 0, -dz], wc, seed); gable(B[style], W(bu, c, H), W(bu, d, H), W(bu, mv, H + rh), [dx, 0, dz], wc, seed); }
    } else {
      const hip = roof === 'hipped' ? Math.min(half, (d - c)/2 - .5) : 0;
      const R1 = W(mu, c + hip, H + rh), R2 = W(mu, d - hip, H + rh);
      const P = [W(a - o, c - o, H - .2), W(bu + o, c - o, H - .2), W(bu + o, d + o, H - .2), W(a - o, d + o, H - .2)];
      roofTri(RM, P[1], P[2], R2, R1, rc); roofTri(RM, P[3], P[0], R1, R2, rc);
      if (hip){ RM.tri(P[0], P[1], R1, null, rc, uvp(P[0]), uvp(P[1]), uvp(R1)); RM.tri(P[2], P[3], R2, null, rc, uvp(P[2]), uvp(P[3]), uvp(R2)); }
      else { gable(B[style], W(a, c, H), W(bu, c, H), W(mu, c, H + rh), [dz, 0, -dx], wc, seed); gable(B[style], W(a, d, H), W(bu, d, H), W(mu, d, H + rh), [-dz, 0, dx], wc, seed); }
    }
    // cheminée
    if (!lod && rnd() < .6){ const p = W(lerpN(a, bu, .3 + rnd()*.4), lerpN(c, d, .3 + rnd()*.4), 0); boxAt(B.plain, p[0], H + rh*.4, p[2], .6, rh*.8 + 1, .6, col('#8a5a48')); }
  } else { // pyramide / flèche (sur polygone convexe)
    const [cx, cz] = [b.cx, b.cz], rh = rH || Math.min(Math.sqrt(Math.abs(b.area))*(b.roof === 'pyramid' ? .5 : .28), b.roof === 'pyramid' ? 14 : 4.5), apex = [cx, H + rh, cz];
    for (let i = 0; i < n; i++){ const j = (i + 1) % n; const A = [r[2*i], H, r[2*i+1]], Bp = [r[2*j], H, r[2*j+1]]; RM.tri(A, Bp, apex, null, rc, uvp(A), uvp(Bp), uvp(apex)); }
  }
  // clocher pour les églises (quand OpenStreetMap n'a pas dessiné le vrai)
  if (b.church){
    const s = clamp(Math.sqrt(Math.abs(b.area))*.18, 2.5, 5), x = b.cx, z = b.cz, top = H + 6;
    const q = [[x - s, z - s], [x + s, z - s], [x + s, z + s], [x - s, z + s]];
    for (let k = 0; k < 4; k++){ const [ax, az] = q[k], [bx, bz] = q[(k+1)%4], L = 2*s, nx = (bz - az)/L, nz = -(bx - ax)/L;
      B.stone.quad([ax,H,az], [bx,H,bz], [bx,top,bz], [ax,top,az], [-nx, 0, -nz], wc, [k*4, 0], [k*4 + .5, 0], [k*4 + .5, 1], [k*4, 1], seed); }
    const apex = [x, top + Math.max(10, H*.8), z];
    for (let k = 0; k < 4; k++){ const A = [q[k][0], top, q[k][1]], Bp = [q[(k+1)%4][0], top, q[(k+1)%4][1]]; B.roof_slate.tri(A, Bp, apex, null, col('#7d8a8a'), uvp(A), uvp(Bp), uvp(apex)); }
  }
  if (lod || y0 > .5) return;
  // ---- détails de près : vraies portes d'entrée et balcons ----
  const area = Math.abs(b.area);
  if (area > 14 && b.kind !== 'shed' && b.kind !== 'roof' && style !== 'glass'){
    let doors = 0;
    const pad = 1.6, ents = ctx.ents;
    for (const en of ents){
      if (doors >= 4 || en.x < b.minx - pad || en.x > b.maxx + pad || en.z < b.minz - pad || en.z > b.maxz + pad) continue;
      let best = null, bd = 1.4;
      for (const e of E){ const t = clamp((en.x - e.ax)*e.ux + (en.z - e.az)*e.uz, 0, e.L), qx = e.ax + e.ux*t, qz = e.az + e.uz*t, dd = Math.hypot(en.x - qx, en.z - qz); if (dd < bd){ bd = dd; best = [e, t]; } }
      if (!best || best[0].L < 1.6) continue;
      const [e, t] = best, half = en.t === 3 ? 1.5 : .8;
      addDoor(B, b, e, clamp(t, Math.min(half, e.L/2), Math.max(e.L - half, e.L/2)), en.t, en.num || (doors ? '' : b.num)); doors++;
      en.used = true;
    }
    if (!doors && !(b.shop && style !== 'school')){
      // pas de porte connue : on la met sur le mur qui donne sur la rue la plus proche
      const sg = nearestSeg(ctx.roads, b.cx, b.cz, 80);
      let tx = 0, tz = 0; if (sg){ const L = Math.hypot(sg.x - b.cx, sg.z - b.cz) || 1; tx = (sg.x - b.cx)/L; tz = (sg.z - b.cz)/L; }
      let best = null, bs = -1e9;
      for (const e of E){
        if (e.L < (b.isHouse ? 2.4 : 3.2)) continue;
        const sc = (sg ? e.nx*tx + e.nz*tz : 0) + Math.min(e.L, 14)/40;
        if (sc > bs && wallFree(b, e, e.L/2)){ bs = sc; best = e; }
      }
      if (best){ const k = Math.floor(best.bays/2), s = best.bays > 1 ? (k + .5)*best.L/best.bays : best.L/2; addDoor(B, b, best, s, 0, b.num); }
    }
  }
  addBalconies(B, b, E, floors, fhh, y0 + shopH, ctx);
}
const uvp = p => [p[0]*.3 + p[1]*.3, p[2]*.3 + p[1]*.15];
function roofTri(G, a, b, c, d, rc){ G.tri(a, b, c, null, rc, uvp(a), uvp(b), uvp(c)); G.tri(a, c, d, null, rc, uvp(a), uvp(c), uvp(d)); }
function gable(G, a, b, c, n, wc, seed){ G.tri(a, b, c, n, wc, [.01, .01], [.02, .01], [.015, .02], seed); }
function boxAt(G, x, y, z, w, h, d, c){
  const x0 = x - w/2, x1 = x + w/2, z0 = z - d/2, z1 = z + d/2, y1 = y + h;
  G.quad([x0,y,z1], [x1,y,z1], [x1,y1,z1], [x0,y1,z1], [0,0,1], c); G.quad([x1,y,z0], [x0,y,z0], [x0,y1,z0], [x1,y1,z0], [0,0,-1], c);
  G.quad([x1,y,z1], [x1,y,z0], [x1,y1,z0], [x1,y1,z1], [1,0,0], c); G.quad([x0,y,z0], [x0,y,z1], [x0,y1,z1], [x0,y1,z0], [-1,0,0], c);
  G.quad([x0,y1,z1], [x1,y1,z1], [x1,y1,z0], [x0,y1,z0], UP, c);
}
function waterTower(G, x, y, z){
  const c = col('#7a5a3e'), K = 10, R = 1.6, h0 = y + 3, h1 = h0 + 4;
  for (const [px, pz] of [[-1,-1],[1,-1],[1,1],[-1,1]]) boxAt(G, x + px, y, z + pz, .15, 3, .15, col('#333'));
  for (let k = 0; k < K; k++){
    const a0 = k/K*Math.PI*2, a1 = (k+1)/K*Math.PI*2, A = [x + Math.cos(a0)*R, h0, z + Math.sin(a0)*R], B2 = [x + Math.cos(a1)*R, h0, z + Math.sin(a1)*R];
    const n = [Math.cos((a0+a1)/2), 0, Math.sin((a0+a1)/2)];
    G.quad(A, B2, [B2[0], h1, B2[2]], [A[0], h1, A[2]], n, c);
    G.tri([A[0], h1, A[2]], [B2[0], h1, B2[2]], [x, h1 + 1.4, z], null, col('#55463a'));
  }
}

function strip(G, p, off0, off1, y, col_, sc = .25){
  for (let i = 0; i + 3 < p.length; i += 2){
    const ax = p[i], az = p[i+1], bx = p[i+2], bz = p[i+3], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz); if (L < .01) continue;
    const nx = -dz/L, nz = dx/L;
    const A = [ax + nx*off0, y, az + nz*off0], Bp = [bx + nx*off0, y, bz + nz*off0], C2 = [bx + nx*off1, y, bz + nz*off1], D = [ax + nx*off1, y, az + nz*off1];
    G.flat(A, Bp, C2, col_, sc); G.flat(A, C2, D, col_, sc);
  }
}
function disc(G, cx, cz, r, y, c, K = 10, sc = .25){
  for (let k = 0; k < K; k++){ const a0 = k/K*Math.PI*2, a1 = (k+1)/K*Math.PI*2;
    G.flat([cx, y, cz], [cx + Math.cos(a0)*r, y, cz + Math.sin(a0)*r], [cx + Math.cos(a1)*r, y, cz + Math.sin(a1)*r], c, sc); }
}
function nearestSeg(roads, x, z, maxD, filter){
  let best = null, bd = maxD;
  for (const rd of roads){
    if (filter && !filter(rd)) continue;
    const p = rd.pts;
    for (let i = 0; i + 3 < p.length; i += 2){
      const ax = p[i], az = p[i+1], ex = p[i+2] - ax, ez = p[i+3] - az, L2 = ex*ex + ez*ez; if (L2 < .01) continue;
      const u = clamp(((x - ax)*ex + (z - az)*ez)/L2, 0, 1), qx = ax + ex*u, qz = az + ez*u, d = Math.hypot(qx - x, qz - z);
      if (d < bd){ bd = d; const L = Math.sqrt(L2); best = {x:qx, z:qz, dx:ex/L, dz:ez/L, rd, d}; }
    }
  }
  return best;
}

// bâtiments d'une tuile : détaillés de près (portes, balcons, toits équipés), plus simples au loin
function buildBuildingGroup(d, i, j, lod){
  const M = initMaterials(), g = new THREE.Group();
  const rnd = mulberry(hash32(i*31 + j*977 + 11));
  const B = {plain:new GeoBuf(), roof_flat:new GeoBuf(), roof_tiles:new GeoBuf(), roof_slate:new GeoBuf(), rail:new GeoBuf(), railGlass:new GeoBuf(), digits:new GeoBuf()};
  for (const s of FACADE_STYLES) B[s] = new GeoBuf(true);
  const ctx = {lod, ents:d.entrances || [], roads:d.roads, lowQ: state.quality === 'low'};
  for (const b of d.buildings) buildBuilding(b, B, rnd, ctx);
  const cast = !lod;
  for (const s of FACADE_STYLES){ const m = B[s].mesh(M.facade[s], cast); if (m) g.add(m); }
  for (const [k, m, c] of [['plain', M.plain, cast], ['roof_flat', M.roof.flat, cast], ['roof_tiles', M.roof.tiles, cast], ['roof_slate', M.roof.slate, cast],
    ['rail', M.rail, false], ['railGlass', M.railGlass, false], ['digits', M.digits, false]]){ const mm = B[k].mesh(m, c); if (mm) g.add(mm); }
  g.userData.lod = lod;
  return g;
}
function rebuildBuildings(t, lod){
  const old = t.group.userData.bg, bg = buildBuildingGroup(t.data, t.i, t.j, lod);
  t.group.add(bg); t.group.userData.bg = bg; t.lod = lod; t.dirty = false;
  if (old){ t.group.remove(old); old.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
}

function buildTile(d, i, j, lod = false){
  const M = initMaterials(), q = QUALITY[state.quality];
  const group = new THREE.Group();
  const rnd = mulberry(hash32(i*31 + j*977 + 5));
  const bg = buildBuildingGroup(d, i, j, lod); group.add(bg); group.userData.bg = bg;

  // ---- routes ----
  const asphalt = new GeoBuf(), paving = new GeoBuf(), marks = new GeoBuf();
  const white = col('#ffffff'), aCol = col('#ffffff'), sCol = col('#d9d6d0'), curb = col('#e8e6e0');
  for (const rd of d.roads){
    const p = rd.pts, w = rd.w/2;
    if (rd.drive){
      const c = rd.kind === 'service' ? col('#d0d0d0') : aCol;
      strip(asphalt, p, -w, w, .05, c, .16);
      for (let k = 0; k < p.length; k += 2) disc(asphalt, p[k], p[k+1], w, .05, c, 10, .16);
      if (rd.sidewalk && rd.w >= 5){
        strip(paving, p, w, w + .3, .03, curb, .5); strip(paving, p, -w - .3, -w, .03, curb, .5);
        strip(paving, p, w + .3, w + 2.8, .03, sCol, .5); strip(paving, p, -w - 2.8, -w - .3, .03, sCol, .5);
        for (let k = 0; k < p.length; k += 2) disc(paving, p[k], p[k+1], w + 2.8, .028, sCol, 10, .5);
      }
      // marquages
      if (rd.kind !== 'service' && rd.w >= 6.5){
        for (let k = 0; k + 3 < p.length; k += 2){
          const ax = p[k], az = p[k+1], dx = p[k+2] - ax, dz = p[k+3] - az, L = Math.hypot(dx, dz); if (L < 1) continue;
          const ux = dx/L, uz = dz/L, nx = -uz, nz = ux, mw = .07;
          if (!rd.oneway) for (let s = 2; s + 3 < L - 2; s += 9){
            const sx = ax + ux*s, sz = az + uz*s, ex = sx + ux*3, ez = sz + uz*3;
            marks.flat([sx + nx*mw, .07, sz + nz*mw], [ex + nx*mw, .07, ez + nz*mw], [ex - nx*mw, .07, ez - nz*mw], white);
            marks.flat([sx + nx*mw, .07, sz + nz*mw], [ex - nx*mw, .07, ez - nz*mw], [sx - nx*mw, .07, sz - nz*mw], white);
          }
          if (rd.w >= 9) for (const sd of [-1, 1]){
            const o = sd*(w - .45), s0 = Math.min(3, L/3), s1 = L - s0; if (s1 <= s0) continue;
            const A = [ax + ux*s0 + nx*(o - mw), .07, az + uz*s0 + nz*(o - mw)], Bp = [ax + ux*s1 + nx*(o - mw), .07, az + uz*s1 + nz*(o - mw)];
            const C2 = [ax + ux*s1 + nx*(o + mw), .07, az + uz*s1 + nz*(o + mw)], D = [ax + ux*s0 + nx*(o + mw), .07, az + uz*s0 + nz*(o + mw)];
            marks.flat(A, Bp, C2, white); marks.flat(A, C2, D, white);
          }
        }
      }
    } else {
      const c = rd.kind === 'track' ? col('#b8a07a') : rd.kind === 'pedestrian' ? col('#e6dccb') : col('#f0e8d8');
      strip(paving, p, -w, w, .04, c, .5);
      for (let k = 0; k < p.length; k += 2) disc(paving, p[k], p[k+1], w, .04, c, 8, .5);
    }
  }
  // passages piétons (zébras)
  const driveRoads = d.roads.filter(r => r.drive);
  for (let k = 0; k < d.crossings.length; k += 2){
    const s = nearestSeg(driveRoads, d.crossings[k], d.crossings[k+1], 6); if (!s) continue;
    const w = s.rd.w/2, ux = s.dx, uz = s.dz, nx = -uz, nz = ux;
    for (let o = -w + .4; o < w - .3; o += 1){
      const cx = s.x + nx*o, cz = s.z + nz*o, hl = 1.6, hw = .25;
      const A = [cx - ux*hl - nx*hw, .075, cz - uz*hl - nz*hw], Bp = [cx + ux*hl - nx*hw, .075, cz + uz*hl - nz*hw];
      const C2 = [cx + ux*hl + nx*hw, .075, cz + uz*hl + nz*hw], D = [cx - ux*hl + nx*hw, .075, cz - uz*hl + nz*hw];
      marks.flat(A, Bp, C2, white); marks.flat(A, C2, D, white);
    }
  }
  // ---- surfaces (parcs, eau, cours d'école…) ----
  const grass = new GeoBuf(), ground = new GeoBuf(), water = new GeoBuf();
  const AC = {grass:['#ffffff', .015], wood:['#9cc18a', .016], pitch:['#bfe39a', .02], cemetery:['#d4e0c4', .015],
    playground:['#d0705a', .022], parking:['#6f7277', .012], campus:['#e9dfcc', .011]};
  for (const a of d.areas){
    const {f, all} = triangulate(a.ring);
    if (a.kind === 'water'){
      if (!waterOk(f, all, a.ring, []) || d.buildings.filter(b => pointInPoly(b.cx, b.cz, a.ring)).length > 3) continue;
      for (const [x, y, z] of f) water.flat([all[x].x, .025, all[x].y], [all[y].x, .025, all[y].y], [all[z].x, .025, all[z].y], white);
      waterPolys.push({outer:a.ring, holes:[], minx:a.minx, minz:a.minz, maxx:a.maxx, maxz:a.maxz, tile:tk(i, j)});
      continue;
    }
    const [cHex, y] = AC[a.kind] || AC.grass, c = col(cHex);
    const G = ['grass', 'wood', 'pitch', 'cemetery'].includes(a.kind) ? grass : ground;
    for (const [x, yy, z] of f) G.flat([all[x].x, y, all[x].y], [all[yy].x, y, all[yy].y], [all[z].x, y, all[z].y], c, .12);
  }
  // places de parking peintes (et voitures garées dedans)
  d.parked = [];
  for (const a of d.areas){
    if (a.kind !== 'parking' || /underground|multi-storey|rooftop/.test(a.parkType || '')) continue;
    parkingBays(a, d, marks, white, rnd);
  }
  // jardin (pelouse) autour de chaque maison
  for (const b of d.buildings){
    if (!b.isHouse) continue;
    const m = 5.5, x0 = b.minx - m, x1 = b.maxx + m, z0 = b.minz - m, z1 = b.maxz + m, c = col(['#d9e3cc', '#cfdcc0', '#e2e8d4'][(b.id >>> 0) % 3]);
    grass.flat([x0, .014, z0], [x1, .014, z0], [x1, .014, z1], c, .12); grass.flat([x0, .014, z0], [x1, .014, z1], [x0, .014, z1], c, .12);
  }
  const meshes = [
    asphalt.mesh(M.asphalt), paving.mesh(M.paving), marks.mesh(M.marks), grass.mesh(M.grass), ground.mesh(M.areaGround), water.mesh(M.water)];
  for (const m of meshes) if (m) group.add(m);

  // ---- arbres ----
  const trees = d.trees.slice();
  for (const a of d.areas){
    if (!['grass', 'wood', 'cemetery', 'campus'].includes(a.kind)) continue;
    const dens = (a.kind === 'wood' ? 1/50 : a.kind === 'campus' ? 1/400 : 1/180) * q.treeDensity;
    const N = Math.min(a.kind === 'wood' ? 300 : 120, Math.floor(a.area*dens));
    for (let k = 0, tries = 0; k < N && tries < N*4; tries++){
      const x = lerpN(a.minx, a.maxx, rnd()), z = lerpN(a.minz, a.maxz, rnd());
      if (pointInPoly(x, z, a.ring)){ trees.push(x, z); k++; }
    }
  }
  if (d.trees.length < 40) for (const rd of driveRoads){
    if (!rd.sidewalk || rd.w < 6 || rd.kind === 'primary' && rnd() < .5) continue;
    const p = rd.pts;
    for (let k = 0; k + 3 < p.length; k += 2){
      const ax = p[k], az = p[k+1], dx = p[k+2] - ax, dz = p[k+3] - az, L = Math.hypot(dx, dz); if (L < 10) continue;
      const nx = -dz/L, nz = dx/L;
      for (let s = 6; s < L - 6; s += 13) for (const sd of [-1, 1]){
        if (rnd() > .45*q.treeDensity) continue;
        const o = sd*(rd.w/2 + 2.2); trees.push(ax + dx/L*s + nx*o, az + dz/L*s + nz*o);
      }
    }
  }
  const okTrees = [];
  for (let k = 0; k < trees.length; k += 2){ const x = trees[k], z = trees[k+1]; if (!insideBuilding(x, z, d.buildings) && !onRoad(x, z, driveRoads)) okTrees.push(x, z); }
  d.treeList = okTrees;
  if (okTrees.length){
    const n = okTrees.length/2;
    const trunk = new THREE.InstancedMesh(TREE_GEO.trunk, M.trunk, n), crown = new THREE.InstancedMesh(TREE_GEO.crown, M.crown, n);
    const m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3(), cc = new THREE.Color();
    for (let k = 0; k < n; k++){
      const s = .75 + rnd()*.6; ps.set(okTrees[2*k], 0, okTrees[2*k+1]); qq.setFromAxisAngle(UPV, rnd()*6.28); sc.set(s, s*(.85 + rnd()*.35), s);
      m4.compose(ps, qq, sc); trunk.setMatrixAt(k, m4); crown.setMatrixAt(k, m4);
      cc.setHSL(.2 + rnd()*.07, .25 + rnd()*.25, .55 + rnd()*.25); crown.setColorAt(k, cc);
    }
    trunk.castShadow = crown.castShadow = true; crown.receiveShadow = true; crown.customDepthMaterial = M.crownDepth;
    group.add(trunk, crown);
  }
  // ---- lampadaires ----
  const lamps = [];
  for (const rd of driveRoads){
    if (rd.w < 6 || rd.kind === 'service') continue;
    const p = rd.pts; let acc = 12 + rnd()*10, side = 1;
    for (let k = 0; k + 3 < p.length; k += 2){
      const ax = p[k], az = p[k+1], dx = p[k+2] - ax, dz = p[k+3] - az, L = Math.hypot(dx, dz); if (L < .1) continue;
      const ux = dx/L, uz = dz/L;
      while (acc < L){
        const o = side*(rd.w/2 + 1.3), x = ax + ux*acc - uz*o, z = az + uz*acc + ux*o;
        if (!insideBuilding(x, z, d.buildings) && !lamps.some(l => Math.abs(l[0] - x) + Math.abs(l[1] - z) < 8)) lamps.push([x, z, Math.atan2(ux*side, uz*side) - Math.PI/2*side, -uz*side, ux*side]);
        acc += 27; side = -side;
      }
      acc -= L;
    }
  }
  if ((d.osmLamps || []).length >= 12){
    // OpenStreetMap connaît les vrais lampadaires : on les met à leur vraie place
    lamps.length = 0;
    for (let k = 0; k < d.osmLamps.length; k += 2){
      const x = d.osmLamps[k], z = d.osmLamps[k+1], s = nearestSeg(driveRoads, x, z, 25);
      let nx = 0, nz = 1; if (s && s.d > .5){ nx = (x - s.x)/s.d; nz = (z - s.z)/s.d; }
      if (!insideBuilding(x, z, d.buildings)) lamps.push([x, z, 0, nx, nz]);
    }
  }
  d.lamps = lamps;
  if (lamps.length){
    const n = lamps.length, pole = new THREE.InstancedMesh(LAMP_GEO.pole, M.metal, n), head = new THREE.InstancedMesh(LAMP_GEO.head, M.lampHead, n);
    const pool = q.lampPools ? new THREE.InstancedMesh(LAMP_GEO.pool, M.pool, n) : null;
    const m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), ps = new THREE.Vector3();
    lamps.forEach(([x, z, , nx, nz], k) => {
      const ang = Math.atan2(-nx, -nz); qq.setFromAxisAngle(UPV, ang);
      m4.compose(ps.set(x, 0, z), qq, one); pole.setMatrixAt(k, m4); head.setMatrixAt(k, m4);
      if (pool){ m4.compose(ps.set(x - nx*1.6, .09, z - nz*1.6), qq, one); pool.setMatrixAt(k, m4); }
    });
    pole.castShadow = true; group.add(pole, head); if (pool){ pool.renderOrder = 2; group.add(pool); }
  }
  // ---- feux tricolores ----
  const sig = [];
  for (let k = 0; k < d.signals.length; k += 2){
    const s = nearestSeg(driveRoads, d.signals[k], d.signals[k+1], 15); if (!s) continue;
    const ang = Math.atan2(s.dx, s.dz);
    for (const sd of s.rd.oneway ? [1] : [1, -1]){
      // le feu est à droite de la voie qui arrive (sens sd)
      const fx = s.dx*sd, fz = s.dz*sd, rx = -fz, rz = fx;
      const o = s.rd.w/2 + .9, x = s.x - fx*3 + rx*o*(state.driveLeft ? -1 : 1), z = s.z - fz*3 + rz*o*(state.driveLeft ? -1 : 1);
      if (sig.some(g => Math.hypot(g.x - x, g.z - z) < 4)) continue;
      sig.push({x, z, fx, fz, cx:s.x, cz:s.z, axis: Math.abs(Math.cos(ang)) > .7071 ? 0 : 1, tile:tk(i, j)});
    }
  }
  if (sig.length){
    const n = sig.length, pole = new THREE.InstancedMesh(SIG_GEO.pole, M.metal, n), box = new THREE.InstancedMesh(SIG_GEO.box, M.metal, n);
    const bulbs = new THREE.InstancedMesh(SIG_GEO.bulb, M.bulb, n*3);
    const m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), ps = new THREE.Vector3(), cc = new THREE.Color('#222');
    sig.forEach((s, k) => {
      qq.setFromAxisAngle(UPV, Math.atan2(-s.fx, -s.fz)); m4.compose(ps.set(s.x, 0, s.z), qq, one);
      pole.setMatrixAt(k, m4); box.setMatrixAt(k, m4);
      for (let b = 0; b < 3; b++){
        const lp = new THREE.Vector3(0, 3.55 - b*.32, .2).applyQuaternion(qq).add(ps);
        bulbs.setMatrixAt(k*3 + b, new THREE.Matrix4().compose(lp, qq, one)); bulbs.setColorAt(k*3 + b, cc);
      }
      s.bulbs = bulbs; s.bi = k*3; s.state = -1;
      signals.push(s);
    });
    pole.castShadow = true; group.add(pole, box, bulbs);
  }
  buildFurniture(d, group, driveRoads);
  return group;
}

/* ---------- objets de rue : arrêts de bus, panneaux, bancs, fontaines, voitures garées ---------- */
let FM = null;
function furnMats(){
  if (FM) return FM;
  const tex = draw => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); draw(g); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  const sign = draw => new THREE.MeshStandardMaterial({map:tex(draw), alphaTest:.5, roughness:.45, side:THREE.DoubleSide});
  const poly = (g, n, r, rot, fill) => { g.beginPath(); for (let k = 0; k < n; k++){ const a = rot + k/n*Math.PI*2; g.lineTo(64 + Math.cos(a)*r, 64 + Math.sin(a)*r); } g.closePath(); g.fillStyle = fill; g.fill(); };
  FM = {
    stop: sign(g => { poly(g, 8, 62, Math.PI/8, '#fff'); poly(g, 8, 55, Math.PI/8, '#c8102e'); g.fillStyle = '#fff'; g.font = 'bold 33px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('STOP', 64, 66); }),
    give: sign(g => { poly(g, 3, 66, Math.PI/2, '#c8102e'); poly(g, 3, 44, Math.PI/2, '#fff'); }),
    bus: sign(g => { g.fillStyle = '#f6d32d'; g.fillRect(10, 10, 108, 108); g.strokeStyle = '#1f7a3a'; g.lineWidth = 7; g.strokeRect(13, 13, 102, 102); g.fillStyle = '#1f7a3a'; g.font = 'bold 74px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('H', 64, 68); }),
    glass: new THREE.MeshStandardMaterial({color:'#9fb8c4', transparent:true, opacity:.32, roughness:.05, metalness:.1, depthWrite:false}),
    frame: new THREE.MeshStandardMaterial({color:'#3d4247', metalness:.7, roughness:.4}),
    wood: new THREE.MeshStandardMaterial({color:'#8a5a34', roughness:.8}),
    stone: new THREE.MeshStandardMaterial({color:'#bdb6a8', roughness:.9}),
    yellow: new THREE.MeshStandardMaterial({color:'#e8b818', roughness:.5}),
    green: new THREE.MeshStandardMaterial({color:'#2f4a3a', roughness:.6, metalness:.3}),
    car: new THREE.MeshStandardMaterial({vertexColors:true, roughness:.35, metalness:.4}),
  };
  return FM;
}
// voiture garée simple (une seule géométrie, la couleur vient de chaque instance)
const PARKED_GEO = (() => {
  const parts = [];
  const add = (g, c, x, y, z) => { g.translate(x, y, z); const n = g.attributes.position.count, cl = new Float32Array(n*3); for (let k = 0; k < n; k++){ cl[3*k] = c[0]; cl[3*k+1] = c[1]; cl[3*k+2] = c[2]; } g.setAttribute('color', new THREE.BufferAttribute(cl, 3)); g.deleteAttribute('uv'); parts.push(g.toNonIndexed()); };
  add(new THREE.BoxGeometry(1.78, .62, 4.3), [1, 1, 1], 0, .62, 0);
  add(new THREE.BoxGeometry(1.62, .5, 2.3), [.09, .1, .12], 0, 1.17, -.2);
  add(new THREE.BoxGeometry(1.6, .06, 2.1), [1, 1, 1], 0, 1.45, -.2);
  for (const sx of [-.82, .82]) for (const sz of [-1.35, 1.35]){ const w = new THREE.CylinderGeometry(.33, .33, .22, 14); w.rotateZ(Math.PI/2); add(w, [.05, .05, .05], sx, .33, sz); }
  for (const sx of [-.6, .6]){ add(new THREE.BoxGeometry(.32, .12, .04), [1, .95, .8], sx, .78, 2.16); add(new THREE.BoxGeometry(.32, .12, .04), [.6, .05, .05], sx, .78, -2.16); }
  add(new THREE.BoxGeometry(.52, .12, .03), [.95, .95, .95], 0, .5, 2.17); add(new THREE.BoxGeometry(.52, .12, .03), [.95, .95, .95], 0, .5, -2.17);
  return mergeGeometries(parts);
})();
const PARK_COLORS = ['#f2f2f2', '#f2f2f2', '#111214', '#111214', '#8d939a', '#5e646b', '#1f3e73', '#7a1414', '#2d4a3a', '#c9c1b0', '#0f2a4a', '#b8b8b8'];
function parkingBays(a, d, marks, white, rnd){
  const ob = obb(a.ring); if (!ob) return;
  let {dx, dz, a:u0, b:u1, c:v0, d:v1} = ob;
  if (v1 - v0 > u1 - u0){ [dx, dz] = [-dz, dx]; const t0 = u0, t1 = u1; u0 = v0; u1 = v1; v0 = -t1; v1 = -t0; }   // les rangées suivent le grand côté
  const W = (u, v) => [u*dx - v*dz, v*dx + u*dz];
  const inside = (u, v) => { const [x, z] = W(u, v); return pointInPoly(x, z, a.ring) && !insideBuilding(x, z, d.buildings); };
  const line = (ua, va, ub, vb) => {
    const [ax, az] = W(ua, va), [bx, bz] = W(ub, vb), L = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az)/L*.06, nz = (bx - ax)/L*.06;
    marks.flat([ax + nx, .072, az + nz], [bx + nx, .072, bz + nz], [bx - nx, .072, bz - nz], white); marks.flat([ax + nx, .072, az + nz], [bx - nx, .072, bz - nz], [ax - nx, .072, az - nz], white);
  };
  let bays = 0;
  const row = (v, facing) => {
    for (let u = u0 + .8; u + 2.5 <= u1 - .5 && bays < 160; u += 2.5){
      if (!inside(u, v) || !inside(u, v + 5) || !inside(u + 2.5, v) || !inside(u + 2.5, v + 5)) continue;
      line(u, v, u, v + 5); line(u + 2.5, v, u + 2.5, v + 5); bays++;
      if (d.parked.length < 70 && rnd() < .6){
        const [cx, cz] = W(u + 1.25, v + 2.5), [vx, vz] = W(0, facing);
        d.parked.push({x:cx, z:cz, h:Math.atan2(vx, vz), c:PARK_COLORS[Math.floor(rnd()*PARK_COLORS.length)]});
      }
    }
  };
  // rangée (5 m) · allée (6 m) · rangée (5 m), puis on recommence dos à dos
  for (let v = v0 + .6; v + 5 <= v1 - .3; v += 16){ row(v, 1); if (v + 16 <= v1 - .3) row(v + 11, -1); }
}
function buildFurniture(d, group, driveRoads){
  const F = furnMats(), parts = {}, M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3();
  const put = (key, geo, x, y, z, ang, sx = 1, sy = 1, sz = 1) => { Q.setFromAxisAngle(UPV, ang); M4.compose(P.set(x, y, z), Q, S.set(sx, sy, sz)); const g = geo.clone(); g.applyMatrix4(M4); (parts[key] ??= []).push(g); };
  const B = (w, h, l) => new THREE.BoxGeometry(w, h, l), C = (r, h, n = 12) => new THREE.CylinderGeometry(r, r, h, n);
  const local = (x, z, ang, lx, lz) => [x + lx*Math.cos(ang) + lz*Math.sin(ang), z - lx*Math.sin(ang) + lz*Math.cos(ang)];
  const block = (x, z, ang, w, l) => { const r = []; for (const [a, b] of [[-w/2, -l/2], [w/2, -l/2], [w/2, l/2], [-w/2, l/2]]) r.push(...local(x, z, ang, a, b)); d.obstacles.push(r); };
  d.obstacles = [];
  for (const f of d.furn || []){
    const s = nearestSeg(driveRoads, f.x, f.z, 25);
    if (f.t === 'bus'){
      // abribus au bord du trottoir, ouvert vers la route
      if (!s) continue;
      let sd = Math.sign((f.x - s.x)*(-s.dz) + (f.z - s.z)*s.dx) || 1;
      const off = s.rd.w/2 + 1.9, x = s.x - s.dz*off*sd, z = s.z + s.dx*off*sd;
      if (insideBuilding(x, z, d.buildings)) continue;
      const ang = Math.atan2(s.dz*sd, -s.dx*sd);       // +z local = vers la route
      const at = (lx, lz) => local(x, z, ang, lx, lz);
      let [px, pz] = at(0, -.7); put('glass', B(3.4, 2.1, .03), px, 1.15, pz, ang);
      for (const sx of [-1.7, 1.7]){ [px, pz] = at(sx, -.15); put('glass', B(.03, 2.1, 1.1), px, 1.15, pz, ang); }
      for (const [sx, sz] of [[-1.72, -.72], [1.72, -.72], [-1.72, .4], [1.72, .4]]){ [px, pz] = at(sx, sz); put('frame', B(.07, 2.3, .07), px, 1.15, pz, ang); }
      [px, pz] = at(0, -.15); put('frame', B(3.6, .1, 1.5), px, 2.32, pz, ang);
      [px, pz] = at(0, -.45); put('wood', B(2.2, .06, .4), px, .48, pz, ang);
      [px, pz] = at(2.4, .45); put('frame', C(.04, 2.9), px, 1.45, pz, ang); put('bus', new THREE.PlaneGeometry(.55, .55), px, 2.65, pz, ang + Math.PI/2);
      block(x, z, ang, 3.6, 1.6);
    } else if (f.t === 'stop' || f.t === 'give'){
      if (!s) continue;
      const sd = f.back ? -1 : 1, fx = s.dx*sd, fz = s.dz*sd, rx = -fz*(state.driveLeft ? -1 : 1), rz = fx*(state.driveLeft ? -1 : 1);
      const x = f.x + rx*(s.rd.w/2 + .8) - (s.x - f.x)*0, z = f.z + rz*(s.rd.w/2 + .8);
      put('frame', C(.035, 2.3), x, 1.15, z, 0);
      put(f.t, new THREE.PlaneGeometry(.75, .75), x, 2.15, z, Math.atan2(-fx, -fz));
    } else if (f.t === 'bench'){
      const ang = s ? Math.atan2(-(s.x - f.x), -(s.z - f.z)) + Math.PI : 0;
      put('wood', B(1.7, .06, .42), f.x, .45, f.z, ang);
      const [bx, bz] = local(f.x, f.z, ang, 0, -.2); put('wood', B(1.7, .4, .05), bx, .72, bz, ang);
      for (const sx of [-.7, .7]){ const [lx, lz] = local(f.x, f.z, ang, sx, 0); put('frame', B(.06, .45, .4), lx, .22, lz, ang); }
    } else if (f.t === 'bin'){ put('green', C(.24, .85, 10), f.x, .42, f.z, 0);
    } else if (f.t === 'post'){ put('yellow', B(.45, .55, .32), f.x, 1.0, f.z, 0); put('frame', C(.04, .75), f.x, .37, f.z, 0);
    } else if (f.t === 'fountain'){
      put('stone', C(1.8, .55, 16), f.x, .27, f.z, 0); put('stone', C(.22, 1.6, 10), f.x, .8, f.z, 0); put('stone', C(.55, .14, 12), f.x, 1.55, f.z, 0);
      const w = new THREE.CircleGeometry(1.65, 16); w.rotateX(-Math.PI/2); w.translate(f.x, .5, f.z); (parts.water ??= []).push(w);
      block(f.x, f.z, 0, 3.4, 3.4);
    } else if (f.t === 'tap'){ put('stone', C(.2, 1.0, 10), f.x, .5, f.z, 0); }
  }
  for (const k in parts){
    const geos = parts[k].map(g => g.index ? g.toNonIndexed() : g);
    for (const g of geos) for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a);
    const merged = mergeGeometries(geos); if (!merged) continue;
    const m = new THREE.Mesh(merged, k === 'water' ? MAT.water : F[k]); m.castShadow = k !== 'glass' && k !== 'water'; m.receiveShadow = true; group.add(m);
  }
  // voitures garées (instances)
  if (d.parked.length){
    const im = new THREE.InstancedMesh(PARKED_GEO, F.car, d.parked.length), cc = new THREE.Color();
    d.parked.forEach((c, k) => { Q.setFromAxisAngle(UPV, c.h); M4.compose(P.set(c.x, 0, c.z), Q, S.set(1, 1, 1)); im.setMatrixAt(k, M4); im.setColorAt(k, cc.set(c.c)); block(c.x, c.z, c.h, 1.85, 4.35); });
    im.castShadow = true; im.receiveShadow = true; group.add(im);
  }
}
const UPV = new THREE.Vector3(0, 1, 0);
const tk = (i, j) => tileKey(i, j);
function insideBuilding(x, z, bs){ for (const b of bs) if (x >= b.minx && x <= b.maxx && z >= b.minz && z <= b.maxz && pointInPoly(x, z, b.ring)) return true; return false; }
function onRoad(x, z, roads){ const s = nearestSeg(roads, x, z, 12); return s && s.d < s.rd.w/2 + .6; }

// géométries partagées
const TREE_GEO = (() => {
  const trunk = new THREE.CylinderGeometry(.12, .22, 3.6, 7); trunk.translate(0, 1.8, 0);
  // couronne : ~46 « cartes » de feuilles orientées au hasard, avec des normales arrondies (lumière douce)
  const rnd = mulberry(99), pos = [], nor = [], uv = [], col = [], idx = [];
  const C = new THREE.Vector3(0, 5.0, 0), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), n = new THREE.Vector3();
  for (let k = 0; k < 46; k++){
    const u = rnd()*2 - 1, a = rnd()*Math.PI*2, rr = Math.cbrt(rnd()), sx = Math.sqrt(1 - u*u);
    const cx = Math.cos(a)*sx*rr*2.1, cy = u*rr*1.7, cz = Math.sin(a)*sx*rr*2.1, sz = 1.3 + rnd()*.9;
    e.set(rnd()*Math.PI, rnd()*Math.PI, rnd()*Math.PI); q.setFromEuler(e);
    const o = pos.length/3;
    for (const [px, py, tu, tv] of [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]]){
      v.set(px*sz/2, py*sz/2, 0).applyQuaternion(q).add(new THREE.Vector3(cx, cy, cz).add(C));
      pos.push(v.x, v.y, v.z);
      n.copy(v).sub(C).normalize(); nor.push(n.x, n.y*1.2 + .2, n.z);
      uv.push(tu, tv);
      const ao = .45 + .55*Math.min(1, Math.max(0, (v.y - 3.4)/3.4))*(.75 + .25*Math.min(1, Math.hypot(v.x, v.z)/2));
      col.push(ao, ao, ao);
    }
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const crown = new THREE.BufferGeometry();
  crown.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  crown.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  crown.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  crown.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  crown.setIndex(idx); crown.normalizeNormals && crown.normalizeNormals();
  return {trunk, crown};
})();
const LAMP_GEO = (() => {
  const a = new THREE.CylinderGeometry(.07, .11, 6.4, 8); a.translate(0, 3.2, 0);
  const arm = new THREE.BoxGeometry(.08, .08, 1.7); arm.translate(0, 6.3, .8);
  const pole = mergeGeos([a.toNonIndexed(), arm.toNonIndexed()]);
  const head = new THREE.BoxGeometry(.38, .14, .7); head.translate(0, 6.2, 1.6);
  const pool = new THREE.PlaneGeometry(11, 11); pool.rotateX(-Math.PI/2);
  return {pole, head, pool};
})();
const SIG_GEO = (() => {
  const pole = new THREE.CylinderGeometry(.08, .09, 3.0, 8); pole.translate(0, 1.5, 0);
  const box = new THREE.BoxGeometry(.38, 1.05, .3); box.translate(0, 3.25, 0);
  const bulb = new THREE.SphereGeometry(.11, 10, 8);
  return {pole, box, bulb};
})();
function mergeGeos(list){
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n*3), nor = new Float32Array(n*3); let o = 0;
  for (const g of list){ g.computeVertexNormals(); pos.set(g.attributes.position.array, o*3); nor.set(g.attributes.normal.array, o*3); o += g.attributes.position.count; }
  const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.BufferAttribute(pos, 3)); r.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); return r;
}

/* ======================= grille de collision ======================= */
function gridAdd(b){
  for (let cx = Math.floor(b.minx/CELL); cx <= Math.floor(b.maxx/CELL); cx++)
    for (let cz = Math.floor(b.minz/CELL); cz <= Math.floor(b.maxz/CELL); cz++){
      const k = cx + ',' + cz; let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(b);
    }
}
function gridRemoveTile(key){ for (const [k, a] of grid){ const f = a.filter(b => b.tile !== key); if (f.length) grid.set(k, f); else grid.delete(k); } }
export function nearby(minx, minz, maxx, maxz){
  const st = ++queryStamp, res = [];
  for (let cx = Math.floor(minx/CELL); cx <= Math.floor(maxx/CELL); cx++)
    for (let cz = Math.floor(minz/CELL); cz <= Math.floor(maxz/CELL); cz++){
      const a = grid.get(cx + ',' + cz); if (!a) continue;
      for (const b of a){ if (b._q === st) continue; b._q = st; if (b.maxx >= minx && b.minx <= maxx && b.maxz >= minz && b.minz <= maxz) res.push(b); }
    }
  return res;
}
export function insideAnyBuilding(x, z){ for (const b of nearby(x, z, x, z)) if (pointInPoly(x, z, b.ring)) return true; return false; }
export function rayStatic(ox, oz, dx, dz, maxD){
  const bs = nearby(Math.min(ox, ox + dx*maxD), Math.min(oz, oz + dz*maxD), Math.max(ox, ox + dx*maxD), Math.max(oz, oz + dz*maxD));
  let best = Infinity;
  for (const b of bs){
    if (ox >= b.minx && ox <= b.maxx && oz >= b.minz && oz <= b.maxz && pointInPoly(ox, oz, b.ring)) return 0;
    const t = raySegs(ox, oz, dx, dz, maxD, b.ring); if (t < best) best = t;
  }
  return best;
}
export function raySegs(ox, oz, dx, dz, maxD, r){
  let best = Infinity; const n = r.length/2;
  for (let i = 0; i < n; i++){
    const j = (i + 1) % n, ax = r[2*i], az = r[2*i+1], ex = r[2*j] - ax, ez = r[2*j+1] - az;
    const den = dx*ez - dz*ex; if (Math.abs(den) < 1e-9) continue;
    const t = ((ax - ox)*ez - (az - oz)*ex)/den, u = ((ax - ox)*dz - (az - oz)*dx)/den;
    if (t >= 0 && t <= maxD && u >= 0 && u <= 1 && t < best) best = t;
  }
  return best;
}

/* ======================= chargement des tuiles ======================= */
function installTile(key, i, j, d, fake){
  const t = tiles.get(key); if (!t) return;
  t.data = d; t.fake = fake; t.status = 'ready'; t.ids = d.ids;
  for (const b of d.buildings){ b.tile = key; if (!(b.isPart && b.minH > 2.5)) gridAdd(b); }
  const [ci, cj] = tileOf(player.x, player.z);
  t.lod = Math.max(Math.abs(i - ci), Math.abs(j - cj)) > 1;
  t.group = buildTile(d, i, j, t.lod); t.group.visible = osmVisible; scene.add(t.group);
  // petits obstacles : troncs et lampadaires
  for (let k = 0; k < (d.treeList || []).length; k += 2){ const x = d.treeList[k], z = d.treeList[k+1], s = .25;
    gridAdd({ring:[x-s,z-s, x+s,z-s, x+s,z+s, x-s,z+s], minx:x-s, maxx:x+s, minz:z-s, maxz:z+s, tile:key, small:true}); }
  for (const r of d.obstacles || []){ const bb = bboxOf(r); gridAdd({ring:r, ...bb, tile:key, small:true}); }
  for (const [x, z] of d.lamps || []){ const s = .15; gridAdd({ring:[x-s,z-s, x+s,z-s, x+s,z+s, x-s,z+s], minx:x-s, maxx:x+s, minz:z-s, maxz:z+s, tile:key, small:true}); }
  // réseau routier pour les PNJ
  for (const rd of d.roads){
    if (rd.kind === 'steps') continue;
    rd.tile = key; rd.n = rd.pts.length/2; rd.keys = [];
    for (let k = 0; k < rd.n; k++){ const nk = nodeKey(rd.pts[2*k], rd.pts[2*k+1]); rd.keys.push(nk); let a = roadNet.graph.get(nk); if (!a) roadNet.graph.set(nk, a = []); a.push({rd, k}); }
    roadNet.roads.push(rd);
  }
  t.canvas = buildTileCanvas(i, j, d);
}
function unloadTile(key, t){
  if (t.group){ scene.remove(t.group); t.group.traverse(o => { if (o.geometry && !o.isInstancedMesh) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); }); }
  for (const id of t.ids || []) loadedIds.delete(id);
  gridRemoveTile(key);
  if (t.data){
    for (const rd of t.data.roads) for (const nk of rd.keys || []){ const a = roadNet.graph.get(nk); if (!a) continue; const f = a.filter(e => e.rd !== rd); if (f.length) roadNet.graph.set(nk, f); else roadNet.graph.delete(nk); }
    roadNet.roads = roadNet.roads.filter(r => r.tile !== key);
  }
  for (let k = signals.length - 1; k >= 0; k--) if (signals[k].tile === key) signals.splice(k, 1);
  for (let k = waterPolys.length - 1; k >= 0; k--) if (waterPolys[k].tile === key) waterPolys.splice(k, 1);
  tiles.delete(key);
}

let active = 0, gotReal = false;
const retryAt = new Map();
export function isLoading(){ return active > 0; }
export async function pumpTiles(){
  if (!state.running) return;
  const [ci, cj] = tileOf(player.x, player.z), now = performance.now();
  const want = [];
  // zone chargée : environ 1,4 km autour de toi sur ordinateur (1 km sur téléphone), et plus loin devant quand tu roules vite.
  // Les tuiles lointaines ont des bâtiments simplifiés, qui deviennent détaillés quand tu t'approches.
  const fast = Math.abs(player.v) > 12, base = isTouch || state.quality === 'low' ? 2 : 3, R = base + (fast ? 1 : 0);
  for (let di = -R; di <= R; di++) for (let dj = -R; dj <= R; dj++){
    const i = ci + di, j = cj + dj, k = tileKey(i, j);
    if (tiles.has(k) || (retryAt.get(k) || 0) > now) continue;
    const d = Math.hypot(i*T - player.x, j*T - player.z);
    if (Math.max(Math.abs(di), Math.abs(dj)) > base){ const fx = Math.sin(player.h), fz = Math.cos(player.h); if ((i*T - player.x)*fx + (j*T - player.z)*fz < 0) continue; }
    want.push([d, i, j, k]);
  }
  for (const [k, t] of tiles) if (Math.max(Math.abs(t.i - ci), Math.abs(t.j - cj)) > R + 1 && t.status === 'ready') unloadTile(k, t);
  // une tuile à la fois : détails ajoutés en s'approchant, retirés en s'éloignant
  let up = null, ud = 1e9;
  for (const t of tiles.values()){
    if (t.status !== 'ready' || !t.group) continue;
    const dd = Math.max(Math.abs(t.i - ci), Math.abs(t.j - cj)), dist = Math.hypot(t.i*T - player.x, t.j*T - player.z);
    const need = t.dirty || (t.lod && dd <= 1) || (!t.lod && dd >= 3);
    if (need && dist + (t.lod && dd <= 1 ? 0 : 5000) < ud){ ud = dist + (t.lod && dd <= 1 ? 0 : 5000); up = [t, dd > 1]; }
  }
  if (up) rebuildBuildings(up[0], up[1]);
  document.querySelector('#loading').style.opacity = (want.length || active) ? 1 : 0;
  want.sort((a, b) => a[0] - b[0]);
  while (active < (isTouch ? 2 : 3) && want.length){
    const [, i, j, k] = want.shift();
    loadTile(i, j, k).then(() => setTimeout(pumpTiles, 30));
  }
}
// avant de rouler : le premier kilomètre autour du point de départ (3 x 3 tuiles), le centre d'abord
export async function preloadArea(R, onProg, maxMs = 45000){
  const gen = state.gen, t0 = performance.now(), list = [];
  for (let di = -R; di <= R; di++) for (let dj = -R; dj <= R; dj++) list.push([Math.hypot(di, dj), di, dj]);
  list.sort((a, b) => a[0] - b[0]);
  const ready = ([, i, j]) => tiles.get(tileKey(i, j))?.status === 'ready';
  while (gen === state.gen){
    const n = list.filter(ready).length, center = ready(list[0]);
    onProg(n, list.length);
    if (n === list.length) return {center:true, all:true};
    const el = performance.now() - t0;
    if (el > maxMs || (!center && el > 20000)) return {center, all:false};
    const now = performance.now();
    for (const [, i, j] of list){
      if (active >= (isTouch ? 2 : 3)) break;
      const k = tileKey(i, j); if (tiles.has(k) || (retryAt.get(k) || 0) > now) continue;
      loadTile(i, j, k);
    }
    await new Promise(r => setTimeout(r, 250));
  }
  return {center:false, all:false};
}
export async function loadTile(i, j, k = tileKey(i, j)){
  active++;
  const gen = state.gen;
  tiles.set(k, {i, j, status:'loading'});
  let d = null, fake = false;
  try {
    const online = navigator.onLine !== false;
    if (online || onlineFailed < 3 || gotReal){
      const json = await fetchOverpass(tileQuery(i, j), gen);
      if (gen !== state.gen) return;
      if (json){ onlineFailed = 0; gotReal = true; d = parseOSM(json, i, j); } else onlineFailed++;
    }
    if (!d && (gotReal || online)){
      // la vraie carte marche, mais le serveur est surchargé : on réessaiera plus tard
      tiles.delete(k); retryAt.set(k, performance.now() + 5000);
      if (!state.busyWarned){ state.busyWarned = true; toast('⏳ Le serveur de cartes est très occupé, les rues arrivent un peu plus lentement…', 4000); }
      return;
    }
    if (!d){
      fake = true; d = fallbackData(i, j);
      if (!state.warned){ state.warned = true; toast('⚠️ Impossible de télécharger la vraie carte (pas d’internet ?). Je t’affiche une ville imaginaire.', 6000); }
    }
    installTile(k, i, j, d, fake);
  } finally { active--; }
}

/* ======================= grands lacs et fleuves ======================= */
let cityWaterGroup = null;
function stitch(ways){
  const rings = [], segs = ways.map(w => w.slice());
  const key = p => p[0].toFixed(7) + ',' + p[1].toFixed(7);
  while (segs.length){
    let cur = segs.pop();
    for (let guard = 0; guard < 5000; guard++){
      if (key(cur[0]) === key(cur[cur.length-1])) break;
      const end = key(cur[cur.length-1]); let found = -1, rev = false;
      for (let k = 0; k < segs.length; k++){
        if (key(segs[k][0]) === end){ found = k; break; }
        if (key(segs[k][segs[k].length-1]) === end){ found = k; rev = true; break; }
      }
      if (found < 0) break;
      const s = segs.splice(found, 1)[0]; if (rev) s.reverse(); cur = cur.concat(s.slice(1));
    }
    if (cur.length > 3 && key(cur[0]) === key(cur[cur.length-1])) rings.push(cur);
  }
  return rings;
}
export async function loadCityWater(){
  const gen = state.gen;
  if (cityWaterGroup){ scene.remove(cityWaterGroup); cityWaterGroup.traverse(o => o.geometry && o.geometry.dispose()); cityWaterGroup = null; }
  cityIds.clear();
  if (onlineFailed >= 3 && !gotReal) return;
  const R = 3500, [n, w] = toLatLon(-R, -R), [s, e] = toLatLon(R, R);
  const b = `(${s.toFixed(5)},${w.toFixed(5)},${n.toFixed(5)},${e.toFixed(5)})`;
  const json = await fetchOverpass(`[out:json][timeout:60];(relation["natural"="water"]${b};relation["waterway"="riverbank"]${b};way["natural"="water"]["water"~"lake|river|reservoir|basin|canal"]${b};);out geom;`, gen, 60000);
  if (!json || gen !== state.gen) return;
  const M = initMaterials(), G = new GeoBuf(), white = col('#ffffff');
  const toXZ = g => toLocal(g.lat, g.lon);
  const addPoly = (outer, holes) => {
    const flat = outer.flat(), hs = holes.map(h => h.flat());
    if (flat.length < 6) return;
    const {f, all} = triangulate(flat, hs);
    if (!waterOk(f, all, flat, hs)) return;      // contour mal assemblé : on ne dessine pas de faux lac
    for (const [a, c, d] of f) G.flat([all[a].x, .026, all[a].y], [all[c].x, .026, all[c].y], [all[d].x, .026, all[d].y], white);
    const bb = bboxOf(flat); waterPolys.push({outer:flat, holes:hs, ...bb, tile:'city'});
  };
  for (const el of json.elements || []){
    const tg = el.tags || {};
    if (tg.natural !== 'water' && tg.waterway !== 'riverbank') continue;
    cityIds.add((el.type === 'relation' ? 1e11 : 0) + el.id);
    if (el.type === 'way' && el.geometry){ const r = el.geometry.filter(Boolean).map(toXZ); if (r.length > 3){ r.pop(); addPoly(r, []); } }
    else if (el.type === 'relation' && el.members){
      const outs = stitch(el.members.filter(m => m.role === 'outer' && m.geometry).map(m => m.geometry.filter(Boolean).map(toXZ)));
      const ins = stitch(el.members.filter(m => m.role === 'inner' && m.geometry).map(m => m.geometry.filter(Boolean).map(toXZ)));
      for (const o of outs){ o.pop(); const flat = o.flat(); const myHoles = ins.filter(h => pointInPoly(h[0][0], h[0][1], flat)).map(h => h.slice(0, -1)); addPoly(o, myHoles); }
    }
  }
  const m = G.mesh(M.water); if (!m) return;
  cityWaterGroup = new THREE.Group(); cityWaterGroup.add(m); cityWaterGroup.visible = osmVisible; scene.add(cityWaterGroup);
}
export function inWater(x, z){
  for (const w of waterPolys){
    if (x < w.minx || x > w.maxx || z < w.minz || z > w.maxz) continue;
    if (pointInPoly(x, z, w.outer) && !w.holes.some(h => pointInPoly(x, z, h))) return true;
  }
  return false;
}

/* ======================= mini-carte ======================= */
export const MS = .8;
function buildTileCanvas(i, j, d){
  const c = document.createElement('canvas'); c.width = c.height = Math.ceil(T*MS);
  const g = c.getContext('2d'), ox = i*T - T/2, oz = j*T - T/2;
  g.setTransform(MS, 0, 0, MS, -ox*MS, -oz*MS);
  const poly = r => { g.beginPath(); g.moveTo(r[0], r[1]); for (let k = 2; k < r.length; k += 2) g.lineTo(r[k], r[k+1]); g.closePath(); };
  for (const a of d.areas){ g.fillStyle = {water:'#3c78a8', wood:'#3f6b38', playground:'#a35a48', parking:'#5c5e62', campus:'#8a826f'}[a.kind] || '#4f7d45'; poly(a.ring); g.fill(); }
  g.lineCap = g.lineJoin = 'round';
  for (const rd of d.roads){
    g.strokeStyle = rd.drive ? '#e8e3d6' : '#9a917e'; g.lineWidth = Math.max(rd.w, rd.drive ? 4 : 1.5);
    g.beginPath(); g.moveTo(rd.pts[0], rd.pts[1]); for (let k = 2; k < rd.pts.length; k += 2) g.lineTo(rd.pts[k], rd.pts[k+1]); g.stroke();
  }
  for (const b of d.buildings){ g.fillStyle = b.style === 'school' ? '#e0b040' : b.church ? '#b0a090' : '#c98f6b'; poly(b.ring); g.fill(); }
  return c;
}

/* ======================= étiquettes 3D (écoles, hôpitaux…) ======================= */
const labelPool = [], labelTex = new Map();
// étiquettes de lieux en forme de plaque de rue émaillée (comme dans le menu)
function labelTexture(p){
  const key = p.name; let t = labelTex.get(key); if (t) return t;
  const c = document.createElement('canvas'), g = c.getContext('2d'), fs = 36, font = `500 ${fs}px Barlow, system-ui, sans-serif`;
  g.font = font;
  c.width = Math.min(1024, Math.ceil(g.measureText(p.name).width) + 48); c.height = 64;
  g.fillStyle = '#f4f4f2'; g.beginPath(); g.roundRect(0, 0, c.width, c.height, 8); g.fill();
  g.fillStyle = '#1d4f91'; g.beginPath(); g.roundRect(5, 5, c.width - 10, c.height - 10, 5); g.fill();
  g.font = font; g.fillStyle = '#f4f4f2'; g.textBaseline = 'middle'; g.fillText(p.name, 24, c.height/2 + 1);
  t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.userData = {aspect: c.width/c.height};
  labelTex.set(key, t);
  if (labelTex.size > 120){ const [k0, t0] = labelTex.entries().next().value; t0.dispose(); labelTex.delete(k0); }
  return t;
}
export function updateLabels(cam, yOff = 0){
  if (!labelPool.length) for (let k = 0; k < 16; k++){
    const s = new THREE.Sprite(new THREE.SpriteMaterial({transparent:true, depthWrite:false, depthTest:true, fog:true})); s.visible = false; s.renderOrder = 10; scene.add(s); labelPool.push(s);
  }
  const cand = [];
  for (const t of tiles.values()){
    if (!t.data) continue;
    for (const p of t.data.pois){
      const d = Math.hypot(p.x - player.x, p.z - player.z), range = p.prio >= 3 ? 220 : p.prio === 2 ? 120 : p.prio === 1 ? 40 : 0;
      // trop près, l'étiquette passerait devant la caméra : on la cache
      if (state.showLabels && d < range && d > 18 && p.name) cand.push([d / (p.prio + 1), d, p]);
    }
  }
  cand.sort((a, b) => a[0] - b[0]);
  labelPool.forEach((s, k) => {
    const c = k < 6 ? cand[k] : null; if (!c){ s.visible = false; return; }
    const [, d, p] = c, t = labelTexture(p);
    if (s.material.map !== t){ s.material.map = t; s.material.needsUpdate = true; }
    const h = .7 + d*.009; s.scale.set(h*t.userData.aspect, h, 1);
    s.position.set(p.x, p.y + h*.5 + yOff, p.z); s.visible = true;
  });
  return cand;
}

/* ======================= animations du monde ======================= */
export function lightPhase(axis){
  const t = state.time % 30, ph = t < 15 ? 0 : 1, inP = t % 15;
  if (axis !== ph) return 0;           // rouge
  return inP > 12 ? 1 : 2;             // 1 orange, 2 vert
}
const SIGC = [new THREE.Color('#ff2a1a'), new THREE.Color('#ffb020'), new THREE.Color('#25ff6a')].map(c => c.multiplyScalar(3));
const OFF = new THREE.Color('#1c1c1c');
export function updateWorld(dt){
  const M = MAT; if (!M) return;
  M.water.normalMap.offset.x += dt*.012; M.water.normalMap.offset.y += dt*.007;
  M.lampHead.emissiveIntensity = state.night*4;
  M.pool.opacity = state.night*.38;
  const dirty = new Set();
  for (const s of signals){
    const st = lightPhase(s.axis); if (st === s.state) continue; s.state = st;
    for (let b = 0; b < 3; b++) s.bulbs.setColorAt(s.bi + b, (b === 0 && st === 0) || (b === 1 && st === 1) || (b === 2 && st === 2) ? SIGC[st] : OFF);
    dirty.add(s.bulbs);
  }
  for (const b of dirty) b.instanceColor.needsUpdate = true;
}

export function clearWorld(){
  for (const [k, t] of [...tiles]) if (t.status === 'ready') unloadTile(k, t); else tiles.delete(k);
  grid.clear(); loadedIds.clear(); roadNet.roads = []; roadNet.graph.clear(); signals.length = 0; waterPolys.length = 0;
  onlineFailed = 0; active = 0; gotReal = false; retryAt.clear(); state.busyWarned = false;
  clearLandmarks();
}
export function startWorld(){ buildLandmarks(); }
// en mode photos 3D, on cache la ville dessinée (elle reste pour les collisions)
export function setOsmVisible(v){
  if (v === osmVisible) return; osmVisible = v;
  for (const t of tiles.values()) if (t.group) t.group.visible = v;
  if (groundMesh) groundMesh.position.y = v ? 0 : -1.5;   // le sol reste en secours sous les photos (jamais de vide blanc)
  if (cityWaterGroup) cityWaterGroup.visible = v;
  setLandmarksVisible(v);
}
export { tileKey };
