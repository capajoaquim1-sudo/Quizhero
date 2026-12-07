// Cœur partagé : scène, état, utilitaires
import * as THREE from 'three';

export const $ = s => document.querySelector(s);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const isTouch = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;

export function hash32(n){
  n = (n ^ 61) ^ (n >>> 16); n = n + (n << 3); n ^= n >>> 4;
  n = Math.imul(n, 0x27d4eb2d); n ^= n >>> 15; return n >>> 0;
}
export function mulberry(a){
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export function pointInPoly(x, z, r){
  let ins = false;
  for (let i = 0, n = r.length / 2, j = n - 1; i < n; j = i++){
    const xi = r[2*i], zi = r[2*i+1], xj = r[2*j], zj = r[2*j+1];
    if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi) + xi)) ins = !ins;
  }
  return ins;
}
export function ringArea(r){
  let a = 0;
  for (let i = 0, n = r.length / 2; i < n; i++){ const j = (i + 1) % n; a += r[2*i]*r[2*j+1] - r[2*j]*r[2*i+1]; }
  return a / 2;
}
export function toast(msg, ms = 2600){
  // pas d'emoji dans l'interface
  msg = String(msg).replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}]\uFE0F?\s?/gu, '').trim();
  const t = $('#toast'); t.innerHTML = msg; t.style.opacity = 1;
  clearTimeout(toast._t); toast._t = setTimeout(() => t.style.opacity = 0, ms);
}

export const QUALITY = {
  low:   {name:'Rapide',  pr:1,   shadows:0,    bloom:false, msaa:0, cars:10, peds:16, treeDensity:.4, lampPools:true},
  med:   {name:'Beau',    pr:1.5, shadows:2048, bloom:true,  msaa:4, cars:24, peds:40, treeDensity:.8, lampPools:true},
  ultra: {name:'Ultra',   pr:2,   shadows:4096, bloom:true,  msaa:4, cars:42, peds:80, treeDensity:1,  lampPools:true},
};

export const state = {
  place: null, vehicle: null,
  origin: {lat:0, lon:0}, mLat:111320, mLon:111320,
  gen: 0, running: false, quality: isTouch ? 'low' : 'med',
  camMode: 0, dayMode: 0, lights: null, radarOn: true, muted: false, bigMap: false,
  night: 0, dayF: 1, time: 0, driveLeft: false, photo: false, photoReady: false, showLabels: false,
};
export function toLocal(lat, lon){ return [(lon - state.origin.lon) * state.mLon, -(lat - state.origin.lat) * state.mLat]; }
export function toLatLon(x, z){ return [state.origin.lat - z / state.mLat, state.origin.lon + x / state.mLon]; }

export const scene = new THREE.Scene();
export const player = {x:0, y:0, z:0, h:0, v:0, steer:0, veh:null, camH:0, braking:false};

// uniformes partagés par tous les shaders animés
export const U = {
  uTime: {value:0},
  uNight: {value:0},
};
