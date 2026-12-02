// Textures procédurales (dessinées par le code) : façades PBR, toits, sols
import * as THREE from 'three';
import { mulberry } from './core.js';

const S = 512, C = 128;           // 4 travées x 4 étages par texture
function cv(w = S, h = S){ const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function grain(g, w, h, amt, rnd, mono = true){
  const d = g.getImageData(0, 0, w, h), a = d.data;
  for (let i = 0; i < a.length; i += 4){
    const n = (rnd() - .5) * amt;
    a[i] += n; a[i+1] += mono ? n : (rnd() - .5) * amt; a[i+2] += mono ? n : (rnd() - .5) * amt;
  }
  g.putImageData(d, 0, 0);
}
function tex(c, srgb = true, rep = true){
  const t = new THREE.CanvasTexture(c);
  if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
// vitre : reflet du ciel en dégradé
function glassFill(g, x, y, w, h, tone = 0){
  const gr = g.createLinearGradient(x, y, x + w*.4, y + h);
  gr.addColorStop(0, tone ? '#6f8fa8' : '#8fa9bd'); gr.addColorStop(.45, '#3b5064'); gr.addColorStop(1, '#1d2a36');
  g.fillStyle = gr; g.fillRect(x, y, w, h);
}

/* Chaque style renvoie : map (couleur), emi (masque des fenêtres pour la nuit), rough (rugosité) */
function facade(style){
  const rnd = mulberry(style.length * 977 + 13);
  const [c, g] = cv(), [e, ge] = cv(), [r, gr] = cv();
  ge.fillStyle = '#000'; ge.fillRect(0, 0, S, S);
  gr.fillStyle = '#e6e6e6'; gr.fillRect(0, 0, S, S);
  const win = (x, y, w, h, o = {}) => {
    const f = o.frame ?? 6;
    if (f){ g.fillStyle = o.frameCol ?? '#f2efe8'; g.fillRect(x - f, y - f, w + 2*f, h + 2*f); gr.fillStyle = '#fafafa'; gr.fillRect(x - f, y - f, w + 2*f, h + 2*f); }
    glassFill(g, x, y, w, h, o.tone);
    if (o.cross !== false){ g.fillStyle = o.frameCol ?? '#f2efe8'; g.fillRect(x + w/2 - 2, y, 4, h); g.fillRect(x, y + h*.38, w, 3); }
    ge.fillStyle = '#fff'; ge.fillRect(x, y, w, h);
    gr.fillStyle = '#141414'; gr.fillRect(x, y, w, h);
    if (o.sill){ g.fillStyle = o.sill; g.fillRect(x - f - 4, y + h + f, w + 2*f + 8, 7); gr.fillStyle = '#ffffff'; gr.fillRect(x - f - 4, y + h + f, w + 2*f + 8, 7); }
  };
  switch (style){
    case 'stone': { // pierre de taille (Paris, Genève…)
      g.fillStyle = '#ece3d2'; g.fillRect(0, 0, S, S);
      gr.fillStyle = '#cdcdcd'; for (let y = 0; y < S; y += 26){ gr.fillRect(0, y, S, 2); for (let x = (y/26) % 2 ? 0 : 40; x < S; x += 80) gr.fillRect(x, y, 2, 26); }
      g.strokeStyle = '#d3c7b1'; g.lineWidth = 2;
      for (let y = 0; y < S; y += 26){ g.beginPath(); g.moveTo(0, y); g.lineTo(S, y); g.stroke();
        for (let x = (y/26) % 2 ? 0 : 40; x < S; x += 80){ g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 26); g.stroke(); } }
      for (let fy = 0; fy < 4; fy++){
        g.fillStyle = '#ddd2bd'; g.fillRect(0, fy*C + C - 10, S, 10);            // bandeau d'étage
        for (let fx = 0; fx < 4; fx++){
          const x = fx*C + 36, y = fy*C + 14;
          g.fillStyle = '#d6cab4'; g.fillRect(x - 12, y - 14, 80, 12);            // linteau
          win(x, y, 56, 92, {frameCol:'#efe9df', sill:'#cfc3ad'});
          if (fy % 2 === 0){ g.fillStyle = '#1f1f1f';                              // balcon en fer forgé
            g.fillRect(x - 10, y + 72, 76, 3); g.fillRect(x - 10, y + 96, 76, 3);
            for (let k = 0; k < 76; k += 7) g.fillRect(x - 10 + k, y + 72, 2, 26); }
        }
      }
      grain(g, S, S, 18, rnd); break; }
    case 'brick': { // briques (New York, Londres)
      g.fillStyle = '#8a4b38'; g.fillRect(0, 0, S, S);
      for (let y = 0; y < S; y += 12) for (let x = (y/12) % 2 ? -14 : 0; x < S; x += 28){
        const k = rnd(); g.fillStyle = `rgb(${130 + k*40|0},${62 + k*22|0},${48 + k*16|0})`; g.fillRect(x + 1, y + 1, 26, 10); }
      gr.fillStyle = '#c4c4c4'; for (let y = 0; y < S; y += 12){ gr.fillRect(0, y, S, 1); for (let x = (y/12) % 2 ? -14 : 0; x < S; x += 28) gr.fillRect(x, y, 1, 12); }
      for (let fy = 0; fy < 4; fy++) for (let fx = 0; fx < 4; fx++){
        const x = fx*C + 34, y = fy*C + 18;
        g.fillStyle = '#d9d2c4'; g.fillRect(x - 10, y - 12, 80, 10);
        win(x, y, 60, 84, {frameCol:'#f4f1ea', sill:'#d9d2c4', frame:5});
      }
      grain(g, S, S, 14, rnd); break; }
    case 'plaster': { // crépi avec volets (Suisse, Portugal)
      g.fillStyle = '#f1ece2'; g.fillRect(0, 0, S, S);
      for (let fy = 0; fy < 4; fy++) for (let fx = 0; fx < 4; fx++){
        const x = fx*C + 40, y = fy*C + 22;
        win(x, y, 48, 76, {frameCol:'#ffffff', sill:'#d8d2c6', frame:4});
        const sh = ['#3f6b4a', '#6b4a32', '#5b6f80', '#8a8a86'][(fx + fy*3) % 4];
        if ((fx + fy) % 3){ g.fillStyle = sh; g.fillRect(x - 26, y - 4, 20, 84); g.fillRect(x + 54, y - 4, 20, 84);
          g.fillStyle = '#00000022'; for (let k = 0; k < 84; k += 6){ g.fillRect(x - 26, y - 4 + k, 20, 2); g.fillRect(x + 54, y - 4 + k, 20, 2); } }
      }
      grain(g, S, S, 22, rnd); break; }
    case 'modern': { // béton et bandeaux vitrés
      g.fillStyle = '#d4d4d0'; g.fillRect(0, 0, S, S);
      for (let fy = 0; fy < 4; fy++){
        const y = fy*C + 30;
        glassFill(g, 0, y, S, 70, 1); ge.fillStyle = '#fff'; ge.fillRect(0, y, S, 70); gr.fillStyle = '#101010'; gr.fillRect(0, y, S, 70);
        g.fillStyle = '#9aa0a6'; for (let x = 0; x < S; x += 64) g.fillRect(x, y, 4, 70);
        g.fillStyle = '#b9bbbb'; g.fillRect(0, y + 70, S, 6);
      }
      g.strokeStyle = '#c2c2be'; for (let x = 0; x < S; x += 128){ g.beginPath(); g.moveTo(x, 0); g.lineTo(x, S); g.stroke(); }
      grain(g, S, S, 12, rnd); break; }
    case 'glass': { // tour de verre
      for (let y = 0; y < S; y += 32) for (let x = 0; x < S; x += 64){
        const k = rnd()*.15; const gg = g.createLinearGradient(x, y, x + 64, y + 32);
        gg.addColorStop(0, `rgb(${110 + k*200|0},${150 + k*160|0},${175 + k*120|0})`); gg.addColorStop(1, '#2c4658');
        g.fillStyle = gg; g.fillRect(x, y, 64, 32);
      }
      g.fillStyle = '#c8d0d6'; for (let x = 0; x < S; x += 64) g.fillRect(x, 0, 3, S);
      g.fillStyle = '#8c969e'; for (let y = 0; y < S; y += 128) g.fillRect(0, y + 120, S, 8);
      ge.fillStyle = '#fff'; for (let y = 0; y < S; y += 128) ge.fillRect(0, y, S, 118);
      gr.fillStyle = '#0a0a0a'; gr.fillRect(0, 0, S, S); gr.fillStyle = '#888'; for (let y = 0; y < S; y += 128) gr.fillRect(0, y + 120, S, 8);
      break; }
    case 'house': { // maison : crépi, fenêtres à volets, porte d'entrée (travée 2 du rez-de-chaussée)
      g.fillStyle = '#f1ece3'; g.fillRect(0, 0, S, S);
      g.fillStyle = '#d9d2c5'; g.fillRect(0, S - 22, S, 22); gr.fillStyle = '#d2d2d2'; gr.fillRect(0, S - 22, S, 22);   // soubassement
      for (let fy = 0; fy < 4; fy++) for (let fx = 0; fx < 4; fx++){
        const x = fx*C + 40, y = fy*C + 24;
        if (fx === 1 && fy === 3){
          g.fillStyle = '#cfc6b6'; g.fillRect(x - 8, y - 2, 64, 108);
          const dg = g.createLinearGradient(x, 0, x + 48, 0); dg.addColorStop(0, '#5b3a24'); dg.addColorStop(1, '#7a5134');
          g.fillStyle = dg; g.fillRect(x, y + 4, 48, 100);
          g.strokeStyle = '#3f2818'; g.lineWidth = 2; g.strokeRect(x + 6, y + 12, 36, 36); g.strokeRect(x + 6, y + 56, 36, 40);
          g.fillStyle = '#c9a646'; g.fillRect(x + 38, y + 56, 5, 5);
          gr.fillStyle = '#9a9a9a'; gr.fillRect(x, y + 4, 48, 100);
          continue;
        }
        win(x, y, 48, 66, {frameCol:'#ffffff', sill:'#cfc9bd', frame:4});
        const sh = ['#3f5f46', '#6b4a32', '#55606b', '#8b8b85', '#7d2f2a'][(fx*7 + fy*3 + 1) % 5];
        if ((fx + fy*2) % 3 !== 2){
          for (const sx of [x - 26, x + 54]){
            g.fillStyle = sh; g.fillRect(sx, y - 3, 20, 72);
            g.fillStyle = '#00000030'; for (let k = 0; k < 72; k += 6) g.fillRect(sx, y - 3 + k, 20, 2);
            gr.fillStyle = '#f2f2f2'; gr.fillRect(sx, y - 3, 20, 72);
          }
        }
      }
      grain(g, S, S, 20, rnd); break; }
    case 'chalet': { // chalet : rez en crépi blanc, étage en planches de bois, balcon
      g.fillStyle = '#f2eee6'; g.fillRect(0, 0, S, S);
      for (let y = 0; y < 384; y += 9){ const k = rnd()*18; g.fillStyle = `rgb(${120 + k|0},${78 + k*.6|0},${46 + k*.4|0})`; g.fillRect(0, y, S, 8); }
      gr.fillStyle = '#c8c8c8'; for (let y = 0; y < 384; y += 9) gr.fillRect(0, y + 8, S, 1);
      for (let fy = 0; fy < 4; fy++) for (let fx = 0; fx < 4; fx++){
        const x = fx*C + 40, y = fy*C + 24;
        if (fx === 1 && fy === 3){ g.fillStyle = '#6a4428'; g.fillRect(x, y + 4, 48, 100); g.fillStyle = '#c9a646'; g.fillRect(x + 38, y + 56, 5, 5); gr.fillStyle = '#9a9a9a'; gr.fillRect(x, y + 4, 48, 100); continue; }
        win(x, y, 48, 62, {frameCol:'#f6f1e6', sill:'#8a5a34', frame:4});
        const sh = fx % 2 ? '#8b2b24' : '#2f5a3a';
        for (const sx of [x - 24, x + 52]){ g.fillStyle = sh; g.fillRect(sx, y - 2, 20, 66); g.fillStyle = '#fff4'; g.fillRect(sx + 4, y + 20, 12, 3); }
        if (fy === 2){ g.fillStyle = '#5a3a22'; g.fillRect(0, y + 74, S, 6); for (let k = 0; k < S; k += 10) g.fillRect(k, y + 80, 4, 24); g.fillRect(0, y + 102, S, 5); }
      }
      grain(g, S, S, 16, rnd); break; }
    case 'villa': { // maison moderne : crépi lisse, grandes baies, porte vitrée
      g.fillStyle = '#ece8e1'; g.fillRect(0, 0, S, S);
      for (let fy = 0; fy < 4; fy++) for (let fx = 0; fx < 4; fx++){
        const x = fx*C + 14, y = fy*C + 22;
        if ((fx + fy) % 3 === 2) continue;
        if (fx === 1 && fy === 3){ win(x + 20, y - 4, 60, 106, {frameCol:'#2b2d30', frame:4, cross:false}); continue; }
        win(x, y, 100, 70, {frameCol:'#2b2d30', frame:4, cross:false});
        g.fillStyle = '#2b2d30'; g.fillRect(x + 48, y, 4, 70);
      }
      grain(g, S, S, 8, rnd); break; }
    case 'school': { // école : grandes baies + bandeau coloré
      g.fillStyle = '#f4ead3'; g.fillRect(0, 0, S, S);
      for (let fy = 0; fy < 4; fy++){
        g.fillStyle = '#e39b3c'; g.fillRect(0, fy*C + 4, S, 12);
        for (let fx = 0; fx < 8; fx++){ const x = fx*64 + 6, y = fy*C + 30; win(x, y, 52, 72, {frameCol:'#3a6ea5', frame:3, cross:true}); }
      }
      grain(g, S, S, 16, rnd); break; }
    case 'industrial': {
      for (let x = 0; x < S; x += 8){ const k = (x/8) % 2; g.fillStyle = k ? '#9ea4a8' : '#8a9094'; g.fillRect(x, 0, 8, S); }
      for (let fx = 0; fx < 4; fx++){ const x = fx*C + 20; win(x, 30, 88, 30, {frameCol:'#5c6166', frame:3}); }
      grain(g, S, S, 16, rnd); break; }
    case 'shop': { // rez-de-chaussée commerçant (4 vitrines, enseignes, stores)
      g.fillStyle = '#3a3533'; g.fillRect(0, 0, S, S);
      const cols = ['#b5332e', '#1f6f50', '#23477a', '#a86a1c', '#6b2f6b', '#2c2c2c', '#c4462f', '#207a8a'];
      for (let fx = 0; fx < 4; fx++){
        const x = fx*C, c1 = cols[(fx*3 + 1) % cols.length], c2 = cols[(fx*5 + 2) % cols.length];
        g.fillStyle = c1; g.fillRect(x + 4, 20, C - 8, 70);                                       // enseigne
        g.fillStyle = '#ffffffcc'; g.font = 'bold 34px sans-serif'; g.textAlign = 'center';
        g.fillText(['CAFÉ', 'SHOP', 'BAR', 'BIO', 'MODE', 'PHARMA', 'BOUL.', 'PIZZA'][(fx*3) % 8], x + C/2, 68);
        for (let k = 0; k < 6; k++){ g.fillStyle = k % 2 ? c2 : '#f2f2f2'; g.fillRect(x + 4 + k*(C - 8)/6, 96, (C - 8)/6, 40); } // store rayé
        glassFill(g, x + 10, 150, C - 20, 330);
        g.fillStyle = '#e8d6a8'; g.fillRect(x + 14, 330, C - 28, 140);                             // marchandises éclairées
        g.fillStyle = '#ffffff22'; g.fillRect(x + 14, 154, 20, 320);
        g.fillStyle = '#1b1b1b'; g.fillRect(x + 8, 146, C - 16, 6); g.fillRect(x + C/2 - 2, 150, 4, 330);
        ge.fillStyle = '#fff'; ge.fillRect(x + 4, 20, C - 8, 70); ge.fillStyle = '#bbb'; ge.fillRect(x + 10, 150, C - 20, 330);
        gr.fillStyle = '#1a1a1a'; gr.fillRect(x + 10, 150, C - 20, 330);
      }
      grain(g, S, S, 10, rnd); break; }
  }
  return {map: tex(c), emi: tex(e), rough: tex(r, false), normal: tex(heightToNormal(gr, 3.2), false)};
}

// relief : les zones sombres de la carte de hauteur sont en creux (vitres, joints)
function heightToNormal(g, k){
  const d = g.getImageData(0, 0, S, S).data, [c, o] = cv(), out = o.createImageData(S, S), q = out.data;
  const H = (x, y) => d[(((y + S) % S)*S + ((x + S) % S))*4]/255;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++){
    const nx = -(H(x + 1, y) - H(x - 1, y))*k, ny = (H(x, y + 1) - H(x, y - 1))*k, l = Math.hypot(nx, ny, 1), i = (y*S + x)*4;
    q[i] = (nx/l*.5 + .5)*255; q[i+1] = (ny/l*.5 + .5)*255; q[i+2] = (1/l*.5 + .5)*255; q[i+3] = 255;
  }
  o.putImageData(out, 0, 0); return c;
}
function roofTex(kind){
  const rnd = mulberry(kind.length * 31 + 7), [c, g] = cv(256, 256);
  if (kind === 'tiles' || kind === 'slate'){
    g.fillStyle = kind === 'tiles' ? '#a4573b' : '#55595e'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 16) for (let x = (y/16) % 2 ? -12 : 0; x < 256; x += 24){
      const k = rnd() * 30 - 15;
      g.fillStyle = kind === 'tiles' ? `rgb(${170 + k|0},${88 + k*.6|0},${60 + k*.4|0})` : `rgb(${88 + k|0},${92 + k|0},${98 + k|0})`;
      g.fillRect(x + 1, y + 1, 22, 13); g.fillStyle = '#00000040'; g.fillRect(x + 1, y + 12, 22, 3);
    }
    grain(g, 256, 256, 14, rnd);
  } else { // toit plat gravillonné
    g.fillStyle = '#8d8b87'; g.fillRect(0, 0, 256, 256); grain(g, 256, 256, 60, rnd);
    g.strokeStyle = '#77757255'; g.lineWidth = 3; for (let x = 0; x < 256; x += 64){ g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke(); }
  }
  return tex(c);
}

function groundTex(kind){
  const rnd = mulberry(kind.length * 131 + 3), N = 512, [c, g] = cv(N, N);
  switch (kind){
    case 'asphalt':
      g.fillStyle = '#4a4c50'; g.fillRect(0, 0, N, N); grain(g, N, N, 40, rnd);
      for (let k = 0; k < 120; k++){ g.fillStyle = `rgba(${rnd() < .5 ? '20,20,22' : '120,120,118'},${.1 + rnd()*.15})`; g.beginPath(); g.arc(rnd()*N, rnd()*N, 2 + rnd()*14, 0, 7); g.fill(); }
      g.strokeStyle = '#2a2b2d88'; g.lineWidth = 2; for (let k = 0; k < 6; k++){ g.beginPath(); let x = rnd()*N, y = rnd()*N; g.moveTo(x, y); for (let s = 0; s < 8; s++){ x += (rnd()-.5)*50; y += (rnd()-.5)*50; g.lineTo(x, y); } g.stroke(); }
      break;
    case 'paving':
      g.fillStyle = '#b9b5ad'; g.fillRect(0, 0, N, N);
      for (let y = 0; y < N; y += 32) for (let x = 0; x < N; x += 32){ const k = rnd()*24 - 12; g.fillStyle = `rgb(${190 + k|0},${186 + k|0},${178 + k|0})`; g.fillRect(x + 1, y + 1, 30, 30); }
      grain(g, N, N, 18, rnd); break;
    case 'grass':
      g.fillStyle = '#5d8a3e'; g.fillRect(0, 0, N, N);
      for (let k = 0; k < 9000; k++){ const v = rnd(); g.fillStyle = v < .5 ? '#4e7a33' : v < .85 ? '#6f9c48' : '#86ad57'; g.fillRect(rnd()*N, rnd()*N, 2, 4 + rnd()*5); }
      grain(g, N, N, 16, rnd, false); break;
    case 'terrain': // sol naturel entre les bâtiments : herbe rase et terre
      g.fillStyle = '#6f7d4c'; g.fillRect(0, 0, N, N);
      for (let k = 0; k < 160; k++){ const v = rnd(); g.fillStyle = v < .5 ? 'rgba(120,104,72,.25)' : v < .8 ? 'rgba(84,104,52,.3)' : 'rgba(150,150,120,.2)';
        g.beginPath(); g.ellipse(rnd()*N, rnd()*N, 10 + rnd()*50, 8 + rnd()*30, rnd()*3, 0, 7); g.fill(); }
      for (let k = 0; k < 7000; k++){ const v = rnd(); g.fillStyle = v < .5 ? '#5f6f3c' : v < .85 ? '#7b8a52' : '#8f8a66'; g.fillRect(rnd()*N, rnd()*N, 1.5, 2 + rnd()*3); }
      grain(g, N, N, 14, rnd, false); break;
    case 'ground':
      g.fillStyle = '#9c9a90'; g.fillRect(0, 0, N, N);
      for (let y = 0; y < N; y += 128) for (let x = 0; x < N; x += 128){ const k = rnd()*16 - 8; g.fillStyle = `rgb(${160 + k|0},${158 + k|0},${148 + k|0})`; g.fillRect(x + 2, y + 2, 124, 124); }
      grain(g, N, N, 30, rnd); break;
  }
  return tex(c);
}

// carte de normales de l'eau (vaguelettes) à partir d'une hauteur sinusoïdale
function waterNormals(){
  const N = 256, [c, g] = cv(N, N), d = g.createImageData(N, N), rnd = mulberry(5);
  const waves = Array.from({length:14}, () => ({kx:Math.round((rnd()-.5)*12), ky:Math.round((rnd()-.5)*12), a:.4 + rnd(), p:rnd()*6.28}));
  const H = (x, y) => waves.reduce((s, w) => s + w.a*Math.sin((w.kx*x + w.ky*y)/N*Math.PI*2 + w.p), 0);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++){
    const dx = H(x + 1, y) - H(x - 1, y), dy = H(x, y + 1) - H(x, y - 1);
    const nx = -dx*.35, ny = -dy*.35, nz = 1, l = Math.hypot(nx, ny, nz), i = (y*N + x)*4;
    d.data[i] = (nx/l*.5 + .5)*255; d.data[i+1] = (ny/l*.5 + .5)*255; d.data[i+2] = (nz/l*.5 + .5)*255; d.data[i+3] = 255;
  }
  g.putImageData(d, 0, 0);
  return tex(c, false);
}

// halo lumineux circulaire (lampadaires, phares)
function glowTex(){
  const [c, g] = cv(128, 128), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,220,160,1)'); gr.addColorStop(.35, 'rgba(255,200,130,.45)'); gr.addColorStop(1, 'rgba(255,190,120,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// bouquet de feuilles avec transparence (pour les arbres)
function leavesTex(){
  const N = 256, [c, g] = cv(N, N), rnd = mulberry(77);
  g.clearRect(0, 0, N, N);
  g.strokeStyle = '#4a3a28'; g.lineWidth = 3;
  for (let k = 0; k < 7; k++){ g.beginPath(); g.moveTo(N/2, N - 10); g.quadraticCurveTo(N*(.2 + rnd()*.6), N*.5, N*(.1 + rnd()*.8), N*(.08 + rnd()*.4)); g.stroke(); }
  for (let k = 0; k < 900; k++){
    const a = rnd()*Math.PI*2, rr = Math.sqrt(rnd())*N*.46, x = N/2 + Math.cos(a)*rr, y = N/2 + Math.sin(a)*rr*.92;
    const l = 7 + rnd()*7, v = rnd();
    g.fillStyle = v < .35 ? '#3d5e24' : v < .7 ? '#4f7530' : v < .92 ? '#6a8f3c' : '#88a94f';
    g.save(); g.translate(x, y); g.rotate(rnd()*Math.PI*2); g.beginPath(); g.ellipse(0, 0, l, l*.42, 0, 0, Math.PI*2); g.fill(); g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
// ombre douce sous les véhicules
function blobTex(){
  const [c, g] = cv(128, 128), gr = g.createRadialGradient(64, 64, 8, 64, 64, 64);
  gr.addColorStop(0, 'rgba(0,0,0,.85)'); gr.addColorStop(.55, 'rgba(0,0,0,.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
}

export const FACADE_STYLES = ['stone', 'brick', 'plaster', 'modern', 'glass', 'house', 'chalet', 'villa', 'school', 'industrial', 'shop'];
let cache = null;
export function getTextures(){
  if (cache) return cache;
  cache = {facades:{}, roofs:{}, ground:{}};
  for (const s of FACADE_STYLES) cache.facades[s] = facade(s);
  for (const k of ['flat', 'tiles', 'slate']) cache.roofs[k] = roofTex(k);
  for (const k of ['asphalt', 'paving', 'grass', 'ground', 'terrain']) cache.ground[k] = groundTex(k);
  cache.waterN = waterNormals();
  cache.glow = glowTex();
  cache.leaves = leavesTex();
  cache.blob = blobTex();
  return cache;
}
