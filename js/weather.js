// Météo : le vrai temps qu'il fait dans la ville (Open-Meteo), pluie, neige, ciel couvert, brouillard, routes mouillées
import * as THREE from 'three';
import { scene, state, U, clamp, isTouch } from './core.js?v=29';

export const W = {mode:0, real:null, cover:.2, rain:0, snow:0, fog:0, wet:0, storm:0, snowAcc:0, t:{cover:.2, rain:0, snow:0, fog:0}};
export const WX_MODES = ['Météo réelle', 'Grand soleil', 'Pluie', 'Neige', 'Brouillard'];

function codeInfo(c){
  if (c === 0) return {txt:'Ciel dégagé', cover:.05};
  if (c === 1) return {txt:'Peu nuageux', cover:.3};
  if (c === 2) return {txt:'Nuageux', cover:.55};
  if (c === 3) return {txt:'Couvert', cover:.9};
  if (c === 45 || c === 48) return {txt:'Brouillard', cover:.85, fog:1};
  if (c >= 51 && c <= 57) return {txt:'Bruine', cover:.9, rain:.3};
  if (c >= 61 && c <= 67) return {txt:'Pluie', cover:.95, rain: c >= 65 ? 1 : c >= 63 ? .7 : .45};
  if (c >= 71 && c <= 77) return {txt:'Neige', cover:.95, snow: c >= 75 ? 1 : .6};
  if (c >= 80 && c <= 82) return {txt:'Averses', cover:.85, rain: c === 82 ? 1 : .6};
  if (c === 85 || c === 86) return {txt:'Averses de neige', cover:.9, snow:.7};
  if (c >= 95) return {txt:'Orage', cover:1, rain:1, storm:1};
  return {txt:'', cover:.3};
}
export async function fetchWeather(lat, lon){
  W.real = null;
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&current=temperature_2m,weather_code,cloud_cover,precipitation,wind_speed_10m`);
    const j = await r.json(), c = j.current || {};
    const info = codeInfo(c.weather_code ?? -1);
    W.real = {...info, temp: c.temperature_2m, wind: c.wind_speed_10m || 0, cover: c.cloud_cover != null ? Math.max(info.cover*.5, c.cloud_cover/100) : info.cover};
  } catch { W.real = null; }
}
export function cycleWeather(){ W.mode = (W.mode + 1) % WX_MODES.length; return WX_MODES[W.mode]; }
export function weatherLabel(){
  if (W.mode !== 0) return WX_MODES[W.mode];
  if (!W.real) return '';
  return (W.real.temp != null ? Math.round(W.real.temp) + ' °C · ' : '') + W.real.txt;
}

/* ---- gouttes de pluie (traits) et flocons, animés dans le shader autour de la caméra ---- */
const BOX = 60, HGT = 26;
function makeRain(){
  const N = isTouch ? 1800 : 5000, pos = new Float32Array(N*6), top = new Float32Array(N*2), rnd = new Float32Array(N*2);
  for (let k = 0; k < N; k++){
    const x = Math.random()*BOX, y = Math.random()*HGT, z = Math.random()*BOX, r = Math.random();
    pos.set([x, y, z, x, y, z], k*6); top[2*k] = 0; top[2*k+1] = 1; rnd[2*k] = rnd[2*k+1] = r;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('top', new THREE.BufferAttribute(top, 1)); g.setAttribute('rnd', new THREE.BufferAttribute(rnd, 1));
  const m = new THREE.ShaderMaterial({transparent:true, depthWrite:false, fog:false,
    uniforms:{uTime:U.uTime, uCam:{value:new THREE.Vector3()}, uAmt:{value:0}, uWind:{value:new THREE.Vector2(1.5, .5)}, uNight:U.uNight},
    vertexShader:`uniform float uTime; uniform vec3 uCam; uniform float uAmt; uniform vec2 uWind; attribute float top; attribute float rnd; varying float vA;
      void main(){
        vec2 q = mod(position.xz - uCam.xz + uWind * uTime * 0.3, ${BOX}.0) - ${BOX/2}.0;
        float y = mod(position.y - uTime * (16.0 + rnd * 6.0), ${HGT}.0) + uCam.y - 6.0;
        vec3 p = vec3(uCam.x + q.x, y + top * 0.55, uCam.z + q.y);
        p.xz -= uWind * top * 0.04;
        vA = step(rnd, uAmt) * (0.25 + 0.35 * top);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader:`uniform float uNight; varying float vA; void main(){ if (vA <= 0.0) discard; gl_FragColor = vec4(mix(vec3(.72, .78, .86), vec3(.35, .4, .5), uNight), vA); }`});
  const l = new THREE.LineSegments(g, m); l.frustumCulled = false; l.renderOrder = 5; return l;
}
function makeSnow(){
  const N = isTouch ? 1500 : 4000, pos = new Float32Array(N*3), rnd = new Float32Array(N);
  for (let k = 0; k < N; k++){ pos.set([Math.random()*BOX, Math.random()*HGT, Math.random()*BOX], k*3); rnd[k] = Math.random(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('rnd', new THREE.BufferAttribute(rnd, 1));
  const m = new THREE.ShaderMaterial({transparent:true, depthWrite:false, fog:false,
    uniforms:{uTime:U.uTime, uCam:{value:new THREE.Vector3()}, uAmt:{value:0}},
    vertexShader:`uniform float uTime; uniform vec3 uCam; uniform float uAmt; attribute float rnd; varying float vA;
      void main(){
        vec2 q = mod(position.xz - uCam.xz + vec2(sin(uTime * .6 + rnd * 20.0), cos(uTime * .5 + rnd * 13.0)) * 1.2, ${BOX}.0) - ${BOX/2}.0;
        float y = mod(position.y - uTime * (1.2 + rnd * .8), ${HGT}.0) + uCam.y - 6.0;
        vec4 mv = viewMatrix * vec4(uCam.x + q.x, y, uCam.z + q.y, 1.0);
        vA = step(rnd, uAmt); gl_Position = projectionMatrix * mv; gl_PointSize = (2.0 + rnd * 3.0) * 30.0 / -mv.z; }`,
    fragmentShader:`varying float vA; void main(){ float d = length(gl_PointCoord - .5); if (vA <= 0.0 || d > .5) discard; gl_FragColor = vec4(1.0, 1.0, 1.0, .85 * (1.0 - d * 2.0)); }`});
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 5; return p;
}
const rain = makeRain(), snow = makeSnow();
scene.add(rain, snow);

export function updateWeather(dt, camera){
  // cible : météo réelle ou choisie
  let t = {cover:.15, rain:0, snow:0, fog:0, storm:0};
  if (W.mode === 0 && W.real) t = {cover:W.real.cover, rain:W.real.rain || 0, snow:W.real.snow || 0, fog:W.real.fog || 0, storm:W.real.storm || 0};
  else if (W.mode === 1) t = {cover:.02, rain:0, snow:0, fog:0, storm:0};
  else if (W.mode === 2) t = {cover:.95, rain:.8, snow:0, fog:.15, storm:0};
  else if (W.mode === 3) t = {cover:.95, rain:0, snow:.9, fog:.25, storm:0};
  else if (W.mode === 4) t = {cover:.85, rain:0, snow:0, fog:1, storm:0};
  const k = Math.min(1, dt*.6);
  for (const key of ['cover', 'rain', 'snow', 'fog', 'storm']) W[key] += (t[key] - W[key])*k;
  // la route se mouille vite sous la pluie et sèche lentement
  W.wet = clamp(W.wet + (W.rain > .05 ? dt*.15*(.3 + W.rain) : -dt*.01) + (W.mode === 2 ? dt : 0), 0, 1);
  if (W.mode === 0 && W.real && (W.real.rain || 0) > 0 && W.wet < .6) W.wet = .6;
  W.snowAcc = clamp(W.snowAcc + (W.snow > .1 ? dt*.04*(.5 + W.snow) : -dt*.008) + (W.mode === 3 ? dt*.3 : 0), 0, 1);
  if (W.mode === 0 && W.real && (W.real.snow || 0) > 0 && W.snowAcc < .6) W.snowAcc = .6;
  rain.material.uniforms.uCam.value.copy(camera.position); rain.material.uniforms.uAmt.value = W.rain;
  snow.material.uniforms.uCam.value.copy(camera.position); snow.material.uniforms.uAmt.value = W.snow;
  rain.visible = W.rain > .01; snow.visible = W.snow > .01;
  if (W.real) rain.material.uniforms.uWind.value.set(W.real.wind*.15 + .5, W.real.wind*.05);
}
