// Passagers : la famille qu'on invite, les clients du taxi, la ligne de bus, et la conversation à la voix ou par écrit
import * as THREE from 'three';
import { $, state, player, scene, toast, isTouch } from './core.js?v=32';
import { tiles, roadNet, insideAnyBuilding } from './world.js?v=32';
import { makePerson, sit, stand, animate, makeDog, animateDog, sitDog, randomLook, sitArms } from './people.js?v=32';
import { drawMeter, drawBusScreen } from './interior.js?v=32';
import { think, getKey, setKey, getPolliKey, setPolliKey, ownKeyBad, testPolliKey, testClaudeKey } from './brain.js?v=32';

let H = {};
const R = {pax:[], walkers:[], waiting:[], mode:null, job:null, trip:null, offer:null, riddle:null, bus:null,
  family:new Set(), want:new Set(), leave:new Set(), log:[], voiceOn:true, t:0, nextChat:25, cool:{}, seen:new Set(), money:0, userName:null, music:null,
  memo:{}, ask:null, friendsOn:true, aiOn:false, chatOn:true, aiHist:[], aiBusy:null, keyCheck:{}};
try {
  R.money = +localStorage.getItem('pt_money') || 0; R.voiceOn = localStorage.getItem('pt_voice') !== '0';
  R.userName = localStorage.getItem('pt_name') || null; R.memo = JSON.parse(localStorage.getItem('pt_memo') || '{}') || {}; R.friendsOn = localStorage.getItem('pt_friends') !== '0';
  R.aiOn = localStorage.getItem('pt_ai') !== '0'; R.chatOn = localStorage.getItem('pt_chat') !== '0';
} catch { R.memo = {}; }
// on retient le prénom et les goûts de l'enfant, seulement dans ce navigateur
const savePrefs = () => { try { if (R.userName) localStorage.setItem('pt_name', R.userName); localStorage.setItem('pt_memo', JSON.stringify(R.memo)); } catch {} };
const saveMoney = () => { try { localStorage.setItem('pt_money', R.money.toFixed(2)); } catch {} };
const pick = a => a[Math.floor(Math.random()*a.length)];
// comme pick, mais sans reprendre une phrase qu'on vient d'entendre (deux passagers ne disent pas la même chose)
function fresh(a, f = x => x){ const recent = new Set(R.log.slice(-8).map(m => m.text)), ok = a.filter(l => !recent.has(f(l))); return pick(ok.length ? ok : a); }
const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();
const cool = (k, s) => { if ((R.cool[k] || 0) > R.t) return false; R.cool[k] = R.t + s; return true; };

/* ---------------- les personnages ---------------- */
const FAMILY = [
  {id:'maman', name:'Maman', kind:'adult', female:true, you:'mon cœur', voice:{pitch:1.15, rate:1}, look:{female:true, hair:'#5a3a22', hairStyle:'long', shirt:'#c2456b', pants:'#2d3e66'}},
  {id:'papa', name:'Papa', kind:'adult', you:'mon grand', voice:{pitch:.85, rate:1}, look:{hair:'#2a1b12', shirt:'#2f6f9e', pants:'#3a3a3a', beard:true}},
  {id:'mamie', name:'Mamie', kind:'old', female:true, you:'mon trésor', voice:{pitch:1.05, rate:.88}, look:{female:true, old:true, hair:'#d9d9d9', hairStyle:'bun', shirt:'#7b5ea7', pants:'#6b5a45', glasses:true, longSleeves:true}},
  {id:'papi', name:'Papi', kind:'old', you:'mon petit', voice:{pitch:.75, rate:.86}, look:{old:true, hair:'#bfbfbf', hairStyle:'bald', shirt:'#d8d4cc', pants:'#40546e', glasses:true, hat:'#6b5a45', longSleeves:true}},
  {id:'frere', name:'Grand frère', kind:'teen', you:'frérot', voice:{pitch:1.05, rate:1.1}, look:{teen:true, hair:'#3b2416', shirt:'#3fae6a', pants:'#262626'}},
  {id:'soeur', name:'Grande sœur', kind:'teen', female:true, you:'toi', voice:{pitch:1.3, rate:1.08}, look:{teen:true, female:true, hair:'#8a5a2b', hairStyle:'long', shirt:'#e0a21b', pants:'#40546e'}},
  {id:'petit', name:'Petit frère', kind:'kid', you:'toi', voice:{pitch:1.7, rate:1.1}, look:{kid:true, hair:'#c9a15b', shirt:'#e2763b', pants:'#2d3e66'}},
  {id:'petite', name:'Petite sœur', kind:'kid', female:true, you:'toi', voice:{pitch:1.8, rate:1.1}, look:{kid:true, female:true, hair:'#5a3a22', hairStyle:'pigtails', shirt:'#c2456b', dress:true}},
  {id:'copain', name:'Ton copain', kind:'kid', you:'mon pote', voice:{pitch:1.6, rate:1.12}, look:{kid:true, hair:'#1a1a1a', hairStyle:'curly', skin:'#8d5a3b', shirt:'#1f8a8a', pants:'#262626'}},
  {id:'chien', name:'Le chien', kind:'dog', dog:true, voice:{pitch:1.5, rate:1.2}},
];
const CLIENTS = [
  {type:'presse', names:['Monsieur Martin', 'Madame Leroy', 'Monsieur Keller', 'Madame Moreau'], hello:'Bonjour ! Vite, je suis en retard pour une réunion !', rate:1.2, look:{shirt:'#24282e', pants:'#1f2329', longSleeves:true}},
  {type:'touriste', names:['John', 'Emma', 'Hiro', 'Lucia', 'Olga'], hello:'Hello ! Bonjour ! Je visite la ville, c’est magnifique !', rate:.95, look:{hat:'#d8d4cc'}},
  {type:'mamie', names:['Madame Dubois', 'Madame Rossi', 'Madame Favre'], hello:'Bonjour mon petit. Pas trop vite, s’il te plaît, j’ai mes œufs dans le panier.', rate:.85, look:{female:true, old:true, hairStyle:'bun', hair:'#d9d9d9', glasses:true, longSleeves:true}, old:true},
  {type:'bavard', names:['Léa', 'Hugo', 'Sofia', 'Noah', 'Inès', 'Malik'], hello:'Salut chauffeur ! Quelle belle journée, hein ?', rate:1.1},
];
const STARS = [
  {type:'star', name:'Une chanteuse célèbre', female:true, hello:'Bonsoir ! Ce soir je chante devant dix mille personnes !', look:{female:true, hairStyle:'long', hair:'#c9a15b', shirt:'#b5332e', dress:true, glasses:true}},
  {type:'star', name:'Un footballeur', hello:'Salut ! On a gagné le match, on fait la fête !', look:{shirt:'#f2f0ea', pants:'#1f2329', hair:'#1a1a1a', skin:'#5e3b26'}},
  {type:'star', name:'Une princesse', female:true, hello:'Bonsoir chauffeur. Quel joli carrosse !', look:{female:true, hairStyle:'bun', hair:'#e8c27a', shirt:'#e9b8d0', dress:true}},
];
// des amis qui font signe au bord de la route
const FRIENDS = [
  {name:'Tata Julie', female:true, you:'mon chou', hello:'Coucou ! Quelle chance que tu passes par là !', look:{female:true, hairStyle:'long', hair:'#c9a15b', shirt:'#2aa6a0', pants:'#2d3e66'}},
  {name:'Tonton Paul', you:'champion', hello:'Salut champion ! Tu tombes bien, j’ai raté mon bus !', look:{hair:'#3b2416', shirt:'#b5332e', pants:'#2d3e66', beard:true}},
  {name:'Ta maîtresse', female:true, you:'mon grand', hello:'Bonjour ! Oh, c’est toi qui conduis ? Je suis impressionnée !', look:{female:true, hairStyle:'bun', hair:'#5a3a22', shirt:'#6a5acd', pants:'#2d2d2d', glasses:true}},
  {name:'Le voisin Marcel', old:true, you:'mon petit', hello:'Bonjour, bonjour ! Mes jambes sont fatiguées, merci de t’arrêter.', look:{old:true, hairStyle:'bald', hair:'#bfbfbf', shirt:'#7a6a4f', pants:'#40546e', hat:'#3a3a3a', longSleeves:true}},
  {name:'Ton cousin Lucas', kid:true, you:'cousin', hello:'Trop bien, c’est toi ! Je peux monter ?', look:{kid:true, hair:'#c9a15b', shirt:'#3a7bd5', pants:'#262626'}},
  {name:'Ta cousine Chloé', kid:true, female:true, you:'toi', hello:'Coucou ! Tu m’emmènes ? S’il te plaît !', look:{kid:true, female:true, hairStyle:'pigtails', hair:'#8a5a2b', shirt:'#ff7aa8', dress:true}},
  {name:'Le facteur', you:'chauffeur', hello:'Bonjour ! Mon vélo est crevé, tu peux m’avancer ?', look:{shirt:'#f2c230', pants:'#1f3e73', hat:'#1f3e73', hair:'#2a1b12'}},
  {name:'Ta copine Jade', kid:true, female:true, you:'toi', hello:'Salut ! On fait la course jusqu’au parc ? Non, je monte avec toi !', look:{kid:true, female:true, hairStyle:'long', hair:'#1a1a1a', skin:'#8d5a3b', shirt:'#9b59b6', pants:'#2d3e66'}},
];
function friendPersona(){
  const f = pick(FRIENDS), kind = f.kid ? 'kid' : f.old ? 'old' : 'adult';
  return {...f, kind, friend:true, voice:{pitch:(f.female ? 1.18 : .88)*(f.kid ? 1.4 : f.old ? .9 : 1), rate:f.old ? .9 : f.kid ? 1.1 : 1}};
}
const RADIO = {name:'Centrale', voice:{pitch:.95, rate:1.05}, kind:'radio'};
const ANNONCE = {name:'Annonce', female:true, voice:{pitch:1.05, rate:.95}, kind:'radio'};
function clientPersona(){
  const sp = state.vehicle;
  if (sp.id === 'limo' && Math.random() < .75){ const s = pick(STARS); return {...s, kind:'client', voice:{pitch:s.female ? 1.2 : .9, rate:1.05}, vip:true}; }
  const c = pick(CLIENTS), look = {...randomLook(), ...(c.look || {})};
  if (c.type !== 'mamie') look.kid = false, look.old = look.old && Math.random() < .5;
  const female = !!look.female, name = pick(c.names.filter(n => !/Monsieur|Madame/.test(n) || (/Madame/.test(n) === female))) || pick(c.names);
  return {kind:'client', type:c.type, name, female, look, hello:c.hello, voice:{pitch:(female ? 1.18 : .9)*(c.old ? .95 : 1), rate:c.rate}};
}
const figure = per => per.dog ? makeDog('#b07a3e') : makePerson(per.look);

/* ---------------- voix (synthèse vocale) et micro (reconnaissance) ---------------- */
let voices = [];
function loadVoices(){ try { voices = speechSynthesis.getVoices().filter(v => /^fr/i.test(v.lang)); } catch { voices = []; } }
if (window.speechSynthesis){ loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }
function voiceFor(per){
  if (!voices.length) return null;
  const fem = voices.find(v => /am[ée]lie|audrey|aur[ée]lie|marie|virginie|julie|hortense|denise|c[ée]line|l[ée]a|google fran/i.test(v.name));
  const mal = voices.find(v => /thomas|daniel|nicolas|paul|henri|claude|jacques|mathieu/i.test(v.name));
  return (per.female ? fem : mal) || voices.find(v => /fr-FR/i.test(v.lang)) || voices[0];
}
function speak(text, per){
  if (!R.voiceOn || !window.speechSynthesis || state.muted) return;
  const clean = text.replace(/[\p{Extended_Pictographic}♪«»]/gu, '').replace(/\(.*?\)/g, '').trim(); if (!clean) return;
  try {
    if (speechSynthesis.pending && R.queue > 2) speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(clean); u.lang = 'fr-FR'; const v = voiceFor(per); if (v) u.voice = v;
    u.pitch = per.voice?.pitch ?? 1; u.rate = per.voice?.rate ?? 1; u.volume = 1;
    R.queue = (R.queue || 0) + 1; u.onend = u.onerror = () => R.queue = Math.max(0, R.queue - 1);
    speechSynthesis.speak(u);
  } catch {}
}
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;
function listen(){
  if (!SR){ toast('Ton navigateur ne sait pas écouter le micro : écris ta réponse'); return; }
  if (rec){ rec.stop(); return; }
  try { speechSynthesis?.cancel(); } catch {}
  rec = new SR(); rec.lang = 'fr-FR'; rec.interimResults = true; rec.maxAlternatives = 1;
  const inp = $('#chatIn'); let final = '';
  rec.onresult = e => { let t = ''; for (const r of e.results){ t += r[0].transcript; if (r.isFinal) final = t; } inp.value = t; };
  rec.onerror = e => { if (e.error === 'not-allowed') toast('Autorise le micro pour parler à tes passagers'); };
  rec.onend = () => { $('#chatMic').classList.remove('on'); rec = null; const t = (final || inp.value).trim(); if (t){ inp.value = ''; playerSays(t); } };
  $('#chatMic').classList.add('on'); rec.start();
}

/* ---------------- discussion ---------------- */
function logMsg(who, text, cls){ R.log.push({who, text, cls, t:R.t}); if (R.log.length > 40) R.log.shift(); renderChat(); }
function say(per, text){
  if (!text) return;
  logMsg(per.name, text, per.kind === 'radio' ? 'sys' : '');
  speak(text, per); R.lastSpeaker = per;
  const pp = R.pax.find(q => q.per === per) || R.waiting.find(q => q.per === per);
  if (pp){ pp.p.talk = Math.min(5, 1 + text.length*.05); if (!pp.p.dog && pp.seat) pp.p.lookAt = Math.max(-.8, Math.min(.8, Math.atan2(pp.seat.dx ?? 0, 1))); }
  R.nextChat = Math.max(R.nextChat, 12);
}
const sys = text => logMsg('', text, 'sys');
function playerSays(text){
  logMsg(R.userName || 'Toi', text, 'me');
  const t = norm(text), talkers = R.pax.filter(q => !q.walking);
  // « Maman, viens ! », « On prend Papi et le chien » : on invite la famille à la voix
  if (/\b(invite|inviter|viens|venez|monte|montez|on prend|prends|on emmene|emmene|appelle|on va chercher|va chercher)\b/.test(t) && !/\bdescend/.test(t)){
    const ids = FAMILY.filter(f => t.includes(norm(f.name).replace(/^(le|la|ton|ta) /, ''))).map(f => f.id).filter(id => !R.family.has(id));
    if (ids.length){
      for (const id of ids) toggleFamily(id);
      const ok = ids.filter(id => R.family.has(id)).map(id => FAMILY.find(f => f.id === id).name);
      if (ok.length) setTimeout(() => sys(`${ok.join(' et ')} arrive${ok.length > 1 ? 'nt' : ''} ! ${Math.abs(player.v) > .8 ? 'Arrête-toi pour qu’on puisse monter.' : ''}`), 300);
      return;
    }
  }
  if (!talkers.length){
    if (R.mode === 'taxi' || R.mode === 'bus') setTimeout(() => say(RADIO, pick(['Bien reçu, chauffeur !', 'Message reçu. Bonne route !', 'Ici la centrale : on t’écoute, continue comme ça !'])), 700);
    else setTimeout(() => sys('Il n’y a personne avec toi. Ouvre Passagers pour inviter ta famille ou prendre des clients.'), 300);
    return;
  }
  // à qui parle-t-on ? par son nom, sinon à celui qui a parlé en dernier
  let to = talkers.find(q => { const n = norm(q.per.name).replace(/^(le|la|ton|ta|monsieur|madame|une|un) /, ''); return n.length > 2 && t.includes(n.split(' ')[0]); });
  const people = talkers.filter(q => !q.p.dog);
  if (!to) to = people.find(q => q.per === R.lastSpeaker) || (people.length ? pick(people) : pick(talkers));
  // « Chut ! », « Taisez-vous ! » : plus de bavardage pendant 3 minutes (ils répondent quand même si on leur parle)
  if (QUIET_RE.test(t)){
    R.quietUntil = R.t + 180; const q = people.includes(to) ? to : people[0] || to;
    setTimeout(() => say(q.per, quietReply(q.per, t)), 500); return;
  }
  if (TALK_RE.test(t) && R.t < (R.quietUntil || 0)){ R.quietUntil = 0; setTimeout(() => say(to.per, 'Chouette ! Alors, on parle de quoi ?'), 500); return; }
  // « Pardon, je vais ralentir » : les passagers qui avaient peur se calment
  const scared = talkers.filter(q => (q.fear || 0) >= .8 || q.wantsOut).sort((a, b) => b.fear - a.fear);
  if (SORRY_RE.test(t) && scared.length){
    calmDown(); R.apologyAt = R.t;
    if (aiActive()) return aiTalk(text, scared[0]);
    setTimeout(() => say(scared[0].per, sorryReply(scared[0].per)), 500); return;
  }
  // avec l'IA, Claude répond, sauf pour les petits jeux du moteur (devinette, « on y va ? »)
  if (aiActive() && !(R.riddle && R.riddle.who === to.per) && !(R.offer && (YES.test(t) || NO.test(t)))) return aiTalk(text, to);
  // « Bonjour Maman, tu me racontes une blague ? » : on dit bonjour puis on répond au reste
  const gr = /^(salut|bonjour|coucou|hello|hey|bonsoir|yo)\b[ ,!]*/;
  let rest = t, hi = '';
  if (gr.test(t)){ rest = t.replace(gr, '').replace(/^[^,?!.]{1,22}[,!.]\s*/, '').trim(); if (rest.length > 3 && !to.p.dog) hi = pick(['Coucou ! ', 'Bonjour ! ', 'Salut ! ']); else rest = t; }
  setTimeout(() => say(to.per, hi + answer(to.per, rest === t ? text : rest, rest)), 600 + Math.random()*700);
}

const JOKES = [
  'Pourquoi les poissons n’aiment pas jouer au tennis ? Parce qu’ils ont peur du filet !',
  'Qu’est-ce qui est jaune et qui attend ? Jonathan !',
  'Quel est le comble pour un chauffeur de taxi ? Se faire conduire au bout de la rue !',
  'Que dit une voiture quand elle a froid ? Brrr, j’ai le moteur qui grelotte !',
  'Monsieur et Madame Tine ont un fils. Comment s’appelle-t-il ? Clément Tine !',
  'Quel est l’animal le plus heureux ? Le hibou, parce que sa femme est chouette !',
  'Pourquoi le livre de maths est triste ? Parce qu’il a trop de problèmes !',
  'Que fait une fraise sur un cheval ? Tagada, tagada !',
];
const RIDDLES = [
  {q:'Devinette : je roule mais je n’ai pas de pieds, j’ai quatre roues et un volant. Qui suis-je ?', a:['voiture', 'auto', 'taxi', 'bus'], ans:'une voiture'},
  {q:'Devinette : je suis rouge, orange ou vert, et je dis aux voitures quand s’arrêter. Qui suis-je ?', a:['feu'], ans:'un feu tricolore'},
  {q:'Devinette : j’ai des aiguilles mais je ne pique jamais. Qui suis-je ?', a:['montre', 'horloge', 'pendule', 'reveil'], ans:'une horloge'},
  {q:'Devinette : qu’est-ce qui a des dents mais ne mange jamais ?', a:['peigne', 'scie', 'fourchette', 'rateau'], ans:'un peigne'},
  {q:'Devinette : plus je sèche, plus je suis mouillée. Qui suis-je ?', a:['serviette'], ans:'une serviette'},
  {q:'Devinette : je monte et je descends sans jamais bouger. Qui suis-je ?', a:['escalier'], ans:'un escalier'},
];
function distTxt(d){ return d < 1000 ? Math.round(d/10)*10 + ' m' : (d/1000).toFixed(1).replace('.', ',') + ' km'; }
function destOf(){ return R.job?.stage === 'ride' ? R.job.dest : R.trip?.dest || null; }
function nearPoi(maxD, filter = () => true){
  let best = null, bd = maxD;
  for (const t of tiles.values()){ if (!t.data) continue; for (const p of t.data.pois){ if (!p.name || !filter(p)) continue; const d = Math.hypot(p.x - player.x, p.z - player.z); if (d < bd){ bd = d; best = p; } } }
  return best;
}
const FOOD = /[🍦🍕🍔☕🥐🍰🍽🥖🍟🍩]/u;
function findPlace(words){
  const w = norm(words).replace(/^(la|le|les|l'|au|aux|a la|a l')\s*/, '');
  if (w.length < 3) return null;
  let best = null, bd = 1e9;
  for (const t of tiles.values()){ if (!t.data) continue; for (const p of t.data.pois){ if (!p.name || !norm(p.name).includes(w)) continue; const d = Math.hypot(p.x - player.x, p.z - player.z); if (d < bd){ bd = d; best = p; } } }
  if (!best) for (const rd of roadNet.roads){ if (rd.name && norm(rd.name).includes(w)){ const p = rd.pts, k = (p.length >> 2) << 1; return {name:rd.name, x:p[k], z:p[k + 1]}; } }
  return best;
}
function setTrip(p, who){
  const lane = H.nearestRoad(p.x, p.z, 80) || {x:p.x, z:p.z};
  R.trip = {dest:{x:lane.x, z:lane.z, name:p.name}, who}; R.offer = null; refreshPanel();
}
const YES = /\b(oui|ouais|ok|okay|d'?accord|vas[- ]?y|allez|yes|bien sur|carrement|go|volontiers|avec plaisir|pourquoi pas)\b/;
const NO = /\b(non|nan|pas envie|plus tard|une autre fois|no)\b/;

/* ---------------- les passagers posent des questions et se souviennent des réponses ---------------- */
const NOTNAME = new Set(['je', 'j', 'm', 'moi', 'c', 'est', 'c\'est', 'mon', 'ma', 'nom', 'prenom', 'appelle', 'm\'appelle', 'suis', 'je suis', 'euh', 'ben', 'bah', 'alors', 'hein', 'oui', 'non', 'ok', 'tu', 'le', 'la', 'et', 'toi', 'bonjour', 'salut', 'coucou',
  'pourquoi', 'quoi', 'comment', 'rien', 'personne', 'secret', 'devine', 'bof', 'hmm', 'ah', 'oh', 'hey', 'merci', 'maman', 'papa', 'mamie', 'papi', 'chauffeur', 'stop', 'attends', 'quel', 'quelle', 'qui', 'ou', 'vas', 'va', 'allez', 'aussi', 'pas', 'sais']);
function nameFrom(raw){
  if (/\?/.test(raw)) return null;
  const words = raw.replace(/[.,!?;:«»"]/g, ' ').split(/\s+/).filter(Boolean);
  for (const w of words){
    const n = norm(w); if (NOTNAME.has(n) || n.includes("'") || !/^[a-z\-]{2,16}$/.test(n)) continue;
    return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  }
  return null;
}
const NUM = {un:1, deux:2, trois:3, quatre:4, cinq:5, six:6, sept:7, huit:8, neuf:9, dix:10, onze:11, douze:12, treize:13, quatorze:14, quinze:15};
const ageOf = w => { const n = /^\d+$/.test(w) ? +w : NUM[w]; return n > 0 && n < 100 ? n : null; };
const COLORS = ['rouge', 'bleu', 'vert', 'jaune', 'rose', 'violet', 'orange', 'noir', 'blanc', 'gris', 'marron', 'turquoise', 'dore', 'argent', 'arc-en-ciel'];
const ANIMALS = {chien:'Ouaf ! Le chien, c’est le meilleur ami de l’homme.', chat:'Miaou ! Tu savais que les chats dorment presque toute la journée ?', lapin:'Un lapin ! Avec ses grandes oreilles, il entend tout.',
  cheval:'Hiii ! Un cheval peut dormir debout, tu le savais ?', dinosaure:'Roaaar ! Certains dinosaures étaient plus longs qu’un bus !', lion:'Roaaar ! Le lion, c’est le roi de la savane.', tigre:'Le tigre a des rayures, et chaque tigre a des rayures différentes !',
  elephant:'L’éléphant ! Il peut boire avec sa trompe, comme avec une paille.', girafe:'La girafe a un cou tellement long qu’elle mange en haut des arbres !', dauphin:'Les dauphins parlent entre eux avec des petits sifflements !',
  requin:'Un requin ! Il a plusieurs rangées de dents.', panda:'Le panda mange du bambou toute la journée !', licorne:'Une licorne ! Elle est magique, avec sa corne qui brille.', oiseau:'Cui cui ! Les oiseaux peuvent voler très haut.',
  poisson:'Blub blub ! Les poissons respirent sous l’eau.', hamster:'Un hamster ! Il cache sa nourriture dans ses joues.', singe:'Hou hou ha ha ! Le singe adore grimper aux arbres.', loup:'Ahouuu ! Le loup hurle à la lune.',
  renard:'Le renard est très malin !', ours:'Grrr ! L’ours dort tout l’hiver.', tortue:'La tortue avance doucement, mais elle arrive toujours !', serpent:'Sssss ! Le serpent n’a pas de pattes.', souris:'Couic ! La petite souris passe sous les portes.',
  vache:'Meuh ! La vache nous donne du lait.', cochon:'Groin groin ! Le cochon adore la boue.', poule:'Cot cot ! La poule pond des œufs.', papillon:'Le papillon a des ailes de toutes les couleurs !', koala:'Le koala dort dans les arbres !', pingouin:'Le pingouin marche en se dandinant, trop mignon !'};
const art = a => /^[aeiouh]/.test(a) ? 'l’' + a : 'le ' + a;
const FOODS = ['pizza', 'frites', 'pates', 'glace', 'chocolat', 'burger', 'hamburger', 'crepe', 'gateau', 'fraise', 'pomme', 'banane', 'bonbon', 'sushi', 'raclette', 'fondue', 'nuggets', 'croissant', 'soupe', 'riz', 'poulet', 'spaghetti', 'lasagne', 'couscous', 'tacos', 'kebab', 'gaufre', 'cookie', 'yaourt', 'carotte', 'tomate', 'puree'];
const JOBS = [[/pompier/, 'pompier', 'fire'], [/polic/, 'policier', 'police'], [/(chauffeur|conducteur) de bus/, 'chauffeur de bus', 'bus'], [/taxi/, 'chauffeur de taxi', 'taxi'], [/(train|conducteur de train)/, 'conducteur de train', 'train'],
  [/(pilote|course)/, 'pilote de course', 'sport'], [/(agricult|fermier|tracteur)/, 'agriculteur', 'tractor'], [/(camion|routier)/, 'routier', 'truck'], [/(docteur|medecin)/, 'docteur'], [/(veterinaire)/, 'vétérinaire'],
  [/(maitre|maitresse|prof)/, 'maître d’école'], [/(astronaute|fusee)/, 'astronaute'], [/(foot)/, 'footballeur'], [/(cuisin|chef)/, 'cuisinier'], [/(chanteu|musicien)/, 'chanteur'], [/(youtub|streamer)/, 'youtubeur'], [/(policiere)/, 'policière', 'police'], [/(boulanger)/, 'boulanger'], [/(architect)/, 'architecte'], [/(pilote d'avion|avion)/, 'pilote d’avion']];
const VEH_NAME = {fire:'le camion de pompiers', police:'la voiture de police', bus:'le bus', taxi:'le taxi', train:'le petit train', sport:'la voiture de sport', tractor:'le tracteur', truck:'le camion'};
const QUESTIONS = [
  ['name', () => !R.userName, 'Au fait, comment tu t’appelles ?'],
  ['age', () => !R.memo.age, 'Tu as quel âge maintenant ?'],
  ['color', () => !R.memo.color, 'C’est quoi, ta couleur préférée ?'],
  ['animal', () => !R.memo.animal, 'Et ton animal préféré, c’est lequel ?'],
  ['food', () => !R.memo.food, 'Qu’est-ce que tu aimes le plus manger ?'],
  ['job', () => !R.memo.job, 'Qu’est-ce que tu veux faire comme métier, plus tard ?'],
  ['day', () => true, 'Qu’est-ce que tu as fait de beau aujourd’hui ?'],
  ['place', () => true, 'Tu préfères la mer ou la montagne ?'],
];
function nextQuestion(per){
  const list = QUESTIONS.filter(([k, ok]) => ok() && !(R.asked ??= new Set()).has(k));
  if (!list.length) return null;
  const [key, , q] = list[0][0] === 'name' || Math.random() < .5 ? list[0] : pick(list);
  R.asked.add(key); R.ask = {who:per, key, t:R.t};
  return (R.userName && key !== 'name' && Math.random() < .5 ? R.userName + ', ' + q.charAt(0).toLowerCase() + q.slice(1) : q);
}
function answerAsk(per, raw, t){
  const a = R.ask, k = a.key, fam = !!FAMILY.find(f => f.id === per.id); let m;
  if (k === 'name'){
    if (/(je sais pas|secret|devine)/.test(t)){ R.ask = null; return 'Un secret ? D’accord, chauffeur mystère !'; }
    const n = (/(m'appelle|c'est|suis|prenom|nom)/.test(t) || t.split(' ').length <= 3) && !YES.test(t) && !NO.test(t) ? nameFrom(raw) : null;
    if (!n) return null;
    R.userName = n; savePrefs(); R.ask = null;
    return fam ? `${n} ! Bien sûr, je le savais, je voulais juste te l’entendre dire. Hihi !` : pick([`${per.female ? 'Enchantée' : 'Enchanté'}, ${n} ! C’est un très joli prénom.`, `${n} ! Quel beau prénom. Moi c’est ${per.name}.`]);
  }
  if (k === 'age'){
    m = t.match(/\b(\d{1,2}|un|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze)\b/); const n = m && ageOf(m[1]); if (!n) return null;
    R.memo.age = n; savePrefs(); R.ask = null;
    return n <= 10 ? `${n} ans ! Comme tu as grandi ! Et tu conduis déjà !` : `${n} ans ! Presque l’âge du permis !`;
  }
  if (k === 'color'){
    const c = COLORS.find(c => t.includes(c)); if (!c) return null;
    const nice = c === 'dore' ? 'doré' : c; R.memo.color = nice; savePrefs(); R.ask = null;
    return pick([`Le ${nice} ! Moi aussi j’adore le ${nice}.`, `Le ${nice} ? Super choix ! On va chercher des voitures ${nice}s sur la route.`]);
  }
  if (k === 'animal'){
    const an = Object.keys(ANIMALS).find(x => t.includes(x)); if (!an) return null;
    R.memo.animal = an; savePrefs(); R.ask = null; return ANIMALS[an];
  }
  if (k === 'food'){
    const f = FOODS.find(x => t.includes(x)); if (!f && t.length < 3) return null;
    const nice = f ? (f === 'pates' ? 'les pâtes' : f === 'puree' ? 'la purée' : f === 'crepe' ? 'les crêpes' : f === 'gateau' ? 'les gâteaux' : (/s$/.test(f) ? 'les ' : 'la ') + f) : raw.slice(0, 30);
    R.memo.food = nice; savePrefs(); R.ask = null;
    const p = nearPoi(900, q => FOOD.test(q.icon || ''));
    if (p && !R.job && !R.trip){ R.offer = {place:p, who:per}; return `Miam, ${nice} ! Ça me donne faim. Il y a ${p.name} pas loin, on y va ?`; }
    return `Miam, ${nice} ! Moi aussi j’adore ça.`;
  }
  if (k === 'job'){
    const j = JOBS.find(([re]) => re.test(t)); R.ask = null;
    if (!j){ if (t.length < 3) return null; return pick(['Super idée ! Tu seras le meilleur.', 'Waouh, c’est un très beau métier !']); }
    R.memo.job = j[1]; savePrefs();
    return j[2] && j[2] !== state.vehicle.id ? `${j[1].charAt(0).toUpperCase() + j[1].slice(1)} ? Génial ! Tu peux déjà t’entraîner : prends ${VEH_NAME[j[2]]} dans le menu !` : `${j[1].charAt(0).toUpperCase() + j[1].slice(1)} ? Génial ! Tu t’entraînes déjà, je vois !`;
  }
  if (k === 'place'){ R.ask = null; return /mer|plage/.test(t) ? 'La mer ! Les vagues, le sable, les châteaux de sable… trop bien !' : /montagne|neige|ski/.test(t) ? 'La montagne ! On fera un bonhomme de neige ensemble.' : 'Moi j’aime les deux !'; }
  R.ask = null;
  return pick(['Trop bien ! Raconte-moi encore.', 'Ah oui ? Ça a l’air génial !', 'Waouh, quelle journée !', 'C’est super ! Moi j’ai fait une grande balade avec toi.']);
}
// petites conversations entre passagers
const PAIRS = [
  ['adult', 'adult', 'Tu as bien fermé la porte de la maison ?', 'Oui, oui, ne t’inquiète pas !'],
  ['kid', 'kid', 'C’est moi qui suis à côté de la fenêtre !', 'Non, c’est moi ! Bon d’accord, chacun son tour.'],
  ['kid', 'adult', 'On pourra acheter une glace ?', 'Peut-être, si tout le monde est sage !'],
  ['old', 'kid', 'Tu veux un bonbon à la menthe ?', 'Oh oui, merci !'],
  ['teen', 'adult', 'Je peux mettre ma musique ?', 'D’accord, mais pas trop fort !'],
  ['old', 'old', 'Tu te souviens de notre première voiture ?', 'Bien sûr ! Elle était toute petite et toute rouge.'],
  ['adult', 'kid', 'Tout le monde a bien attaché sa ceinture ?', 'Ouiii !'],
  ['teen', 'kid', 'Je parie que je vois un camion avant toi !', 'Non, moi d’abord !'],
  ['old', 'adult', 'Notre chauffeur conduit drôlement bien, tu ne trouves pas ?', 'Oh oui, je suis tellement fier !'],
  ['any', 'any', 'Regarde comme c’est joli par la fenêtre.', 'Oui, c’est magnifique !'],
  ['any', 'dog', 'Il est content, le chien, hein ?', 'Ouaf ouaf ! (il remue la queue)'],
];
function pairTalk(){
  const fam = R.pax.filter(q => !q.walking && FAMILY.find(f => f.id === q.per.id));
  if (fam.length < 2) return false;
  const ok = (q, k) => k === 'dog' ? q.per.dog : !q.per.dog && (k === 'any' || q.per.kind === k);
  for (const [ka, kb, la, lb] of [...PAIRS].sort(() => Math.random() - .5)){
    const a = fam.find(q => ok(q, ka)), b = a && fam.find(q => q !== a && ok(q, kb));
    if (!a || !b || !cool('pair:' + la, 400)) continue;
    say(a.per, la); setTimeout(() => { if (R.pax.includes(b)) say(b.per, b.per.female ? lb.replace(/\bfier\b/, 'fière') : lb); }, 2600 + la.length*45);
    return true;
  }
  return false;
}
function memoryLine(){
  const me = R.memo, nm = R.userName ? R.userName + ', ' : '', L = [];
  if (me.color) L.push(`${nm}tu as vu ? Il y a une voiture ${me.color} là-bas, ta couleur préférée !`);
  if (me.animal) L.push(`Je pense à ${art(me.animal)}, ton animal préféré. Tu crois qu’on va en voir un ?`);
  if (me.job) L.push(`${me.job.charAt(0).toUpperCase() + me.job.slice(1)} plus tard ? Tu conduis déjà comme un pro !`);
  if (me.food) L.push(`Ça me donne envie de manger ${me.food}, comme toi !`);
  if (me.age) L.push(`Seulement ${me.age} ans, et tu conduis déjà comme un pro !`);
  return L.length ? pick(L) : null;
}

function answer(per, raw, t){
  const k = per.kind, fam = !!FAMILY.find(f => f.id === per.id), kid = k === 'kid', old = k === 'old' || per.type === 'mamie', you = per.you || 'chauffeur';
  const nm = R.userName ? ' ' + R.userName : '';
  if (per.dog) return pick(['Ouaf ouaf !', 'Wouf ! (il remue la queue)', 'Ouaf ! (il te lèche la main)', 'Wouf wouf !']);
  // réponses aux questions en attente
  if (R.riddle && R.riddle.who === per){
    const r = R.riddle; R.riddle = null;
    return r.a.some(a => t.includes(a)) ? pick(['Bravo ! C’est exactement ça !', 'Oui ! Tu es trop fort !', 'Gagné ! Tu as trouvé !']) : `Non… c’était ${r.ans} ! On en refait une ?`;
  }
  if (R.ask && R.t - R.ask.t < 90){ const r = answerAsk(per, raw, t); if (r) return r; }
  if (R.offer && (R.offer.who === per || YES.test(t) || NO.test(t))){
    if (YES.test(t)){ const p = R.offer.place; setTrip(p, per); return `Super ! Direction ${p.name}. Je te montre le chemin sur l’écran !`; }
    if (NO.test(t)){ R.offer = null; return 'D’accord, une autre fois !'; }
  }
  let m;
  if (/(?:je m'appelle|mon nom c'est|mon prenom c'est|moi c'est|mon prenom est|mon nom est)\s+[a-z]/.test(t)){
    const n = nameFrom(raw); if (n){ R.userName = n; savePrefs();
      return fam ? `Je sais bien que tu t’appelles ${R.userName}, voyons ! Hihi.` : `${per.female ? 'Enchantée' : 'Enchanté'}, ${R.userName} ! C’est un très joli prénom.`; }
  }
  if (/(comment je m'appelle|c'est quoi mon (nom|prenom)|tu connais mon (nom|prenom)|tu sais comment je m'appelle|tu te souviens de mon (nom|prenom))/.test(t)){
    if (R.userName) return pick([`Tu t’appelles ${R.userName}, bien sûr !`, `${R.userName} ! Je ne pourrais jamais l’oublier.`]);
    R.ask = {who:per, key:'name', t:R.t}; return 'Je ne sais pas encore… Comment tu t’appelles ?';
  }
  if (/(ma couleur|mon animal|mon plat|je veux faire quoi|mon metier|quel age j'ai|mon age)/.test(t)){
    const me = R.memo;
    if (/couleur/.test(t)) return me.color ? `Ta couleur préférée, c’est le ${me.color} !` : (R.ask = {who:per, key:'color', t:R.t}, 'Je ne sais pas ! C’est quoi, ta couleur préférée ?');
    if (/animal/.test(t)) return me.animal ? `Ton animal préféré, c’est ${art(me.animal)} !` : (R.ask = {who:per, key:'animal', t:R.t}, 'Dis-moi : c’est quoi, ton animal préféré ?');
    if (/plat/.test(t)) return me.food ? `Tu adores ${me.food} !` : (R.ask = {who:per, key:'food', t:R.t}, 'Je ne sais pas ! Qu’est-ce que tu aimes manger ?');
    if (/age/.test(t)) return me.age ? `Tu as ${me.age} ans !` : (R.ask = {who:per, key:'age', t:R.t}, 'Tu as quel âge, au fait ?');
    return me.job ? `Tu veux être ${me.job} plus tard !` : (R.ask = {who:per, key:'job', t:R.t}, 'Je ne sais pas ! Qu’est-ce que tu veux faire comme métier, plus tard ?');
  }
  if ((m = t.match(/j'ai (\d{1,2}|[a-z]+) ans/)) && ageOf(m[1])){ R.memo.age = ageOf(m[1]); savePrefs(); return `${R.memo.age} ans ? Et tu conduis déjà si bien !`; }
  if (/(ou (on|tu) va|ou vas|destination|on va ou|ou tu veux aller|c'est ou)/.test(t)){
    const d = destOf(); if (d) return `On va à ${d.name}. Encore ${distTxt(Math.hypot(d.x - player.x, d.z - player.z))} !`;
    if (fam){ const p = nearPoi(900, q => q.prio >= 1 && !R.seen.has(q.name)); if (p){ R.offer = {place:p, who:per}; return `Je ne sais pas… Et si on allait à ${p.name} ?`; } return 'Où tu veux ! C’est toi le chauffeur.'; }
    return 'Je te laisse choisir la route, tu connais la ville mieux que moi.';
  }
  if (/(on arrive|c'est loin|combien de temps|bientot|encore loin)/.test(t)){ const d = destOf(); return d ? `Encore ${distTxt(Math.hypot(d.x - player.x, d.z - player.z))}, presque !` : 'On n’est pas pressés, profitons de la balade !'; }
  if ((m = t.match(/(?:on va|allons|emmene[- ]moi|emmene[- ]nous|direction|je veux aller|on peut aller)\s+(?:a |au |aux |a la |chez |vers |voir )?(.{3,40})/)) && !R.job){
    const p = findPlace(m[1]);
    if (p){ setTrip(p, per); return pick([`D’accord, direction ${p.name} !`, `Bonne idée ! On va à ${p.name}, c’est à ${distTxt(Math.hypot(p.x - player.x, p.z - player.z))}.`]); }
    return 'Je ne connais pas cet endroit… Regarde les noms des lieux sur la carte !';
  }
  if (/\b(arrete|stop|je descends|fais[- ]moi descendre|depose)\b/.test(t)){
    if (per.kind === 'client' && R.job){ R.job.dropHere = true; return 'Ici ? D’accord, arrête-toi et je descends.'; }
    if (fam){ R.leave.add(per.id); return 'D’accord, arrête-toi et je descends. À plus tard !'; }
    return 'D’accord, je descendrai au prochain arrêt.';
  }
  if (/\b(salut|bonjour|coucou|hello|hey|bonsoir|yo|hola)\b/.test(t)) return fam ? pick([`Coucou ${R.userName || you} !`, 'Salut ! Ça me fait plaisir de faire un tour avec toi.', 'Coucou ! On va où aujourd’hui ?']) : pick([`Bonjour${nm} !`, 'Bonjour chauffeur ! Merci de m’avoir pris.', 'Salut ! Ça roule ?']);
  if (/(ca va|comment vas|comment tu vas|tu vas bien|la forme|bien ou quoi)/.test(t) && /\?|ca va\b|tu vas/.test(t)) return old ? 'Très bien, merci. Un peu fatiguée, mais si contente d’être avec toi !' : pick(['Très bien, merci ! Et toi ?', 'Super bien, surtout en voiture avec toi !', 'Ça va, ça va ! J’adore cette balade.']);
  if (/^(bien|tres bien|super|ca va|oui ca va|genial|cool|trop bien|nickel|parfait)\b/.test(t)) return pick(['Tant mieux !', 'Génial !', 'Super, alors on continue la balade !']);
  if (/(comment tu t'appelles|ton nom|tu t'appelles comment|qui es[- ]tu|t'es qui|c'est quoi ton nom)/.test(t)) return fam ? `Mais enfin, c’est moi, ${per.name} ! Tu me reconnais ?` : `Je m’appelle ${per.name}. Et toi, comment tu t’appelles ?`;
  if (/(quel age|ton age|t'as quel|tu as quel age)/.test(t)) return kid ? 'J’ai six ans et demi ! Et toi ?' : k === 'teen' ? 'J’ai quatorze ans. Bientôt le permis !' : old ? 'Soixante-dix-huit ans, mais je me sens toute jeune !' : 'Ça ne se demande pas, voyons ! Hihi.';
  if (/(plus vite|accelere|fonce|turbo|a fond)/.test(t)) return old ? 'Oh non, pas trop vite s’il te plaît, mon cœur fait des bonds !' : per.type === 'presse' ? 'Oui, dépêche-toi ! Mais respecte les limitations quand même.' : kid || k === 'teen' ? 'Ouiii, plus vite ! Mais attention à la limitation de vitesse !' : 'Pas trop vite quand même, la sécurité d’abord !';
  if (/(doucement|lentement|ralenti|moins vite)/.test(t)) return 'Merci, c’est beaucoup plus agréable comme ça.';
  if (/(musique|chanson|chante|radio)/.test(t)){
    R.music = pick(['Radio Balade', 'Radio Soleil', 'Radio Ville']);
    return kid ? '♪ Une souris verte, qui courait dans l’herbe… ♪ À toi de chanter !' : k === 'teen' ? 'Je mets la radio ! ♪ Boum boum boum ♪' : old ? '♪ Douce France, cher pays de mon enfance… ♪ Ah, ça me rappelle des souvenirs !' : '♪ La la la, on roule, on roule ! ♪ Je mets la radio.';
  }
  if (/(blague|drole|rigol|marrant|fais[- ]moi rire)/.test(t)) return pick(JOKES);
  if (/(devinette|jeu|jouer|enigme|on joue)/.test(t)){ const r = pick(RIDDLES); R.riddle = {...r, who:per}; return r.q; }
  if (/(cocktail|boire|soif|jus|champagne|un verre|limonade|tchin)/.test(t)){
    if (state.vehicle.id === 'limo'){ H.sfx?.tone(2600, .08, .08); setTimeout(() => H.sfx?.tone(3100, .1, .07), 120); return pick(['Avec plaisir ! Un cocktail à la fraise, sans alcool bien sûr.', 'Un jus d’orange avec une petite ombrelle, s’il te plaît !', 'Tchin tchin ! À ta santé, chauffeur !']); }
    return 'Il n’y a pas de bar dans ce véhicule… Il faudrait la limousine !';
  }
  if (/(meteo|temps qu'il fait|quel temps|il pleut|soleil|neige|froid|chaud)/.test(t)){ const w = H.weather?.() || ''; return w ? `Aujourd’hui : ${w.toLowerCase()}.` + (/pluie|averse|orage/i.test(w) ? ' Heureusement, on est au sec !' : '') : 'Il fait plutôt beau, non ?'; }
  if (/(quelle heure|l'heure)/.test(t)){ const c = H.cityTime?.(); return c ? `Il est ${c.h} heures ${String(c.m).padStart(2, '0')}.` : 'Je n’ai pas de montre !'; }
  if (/(on est ou|ou on est|ou sommes|c'est quoi ici|quelle ville|quelle rue)/.test(t)){
    const city = state.place?.name?.split(' – ')[0] || 'en ville', st = state.road?.name, p = nearPoi(150, q => q.prio >= 1);
    return `On est à ${city}${st ? ', ' + st : ''}.` + (p ? ` Juste là, il y a ${p.name}.` : '');
  }
  if (/merci/.test(t)) return pick(['De rien !', 'Avec plaisir !', `Mais de rien, ${you} !`]);
  if (/(je t'aime|t'es (gentil|sympa|cool|trop bien)|tu es (gentil|sympa|cool|genial))/.test(t)) return fam ? pick(['Moi aussi je t’aime très fort !', 'Oh, c’est trop mignon ! Moi aussi.']) : 'Merci, toi aussi tu es très sympa !';
  if (/(chien|chat|animal|animaux|cheval|lapin)/.test(t)) return kid ? 'Moi je voudrais un petit chat. Ou un dinosaure !' : 'J’adore les animaux ! Mon préféré, c’est le chien.';
  if (/(ecole|maitresse|maitre|classe|devoirs|recre)/.test(t)) return kid ? 'L’école c’est bien, surtout la récré !' : fam ? 'Au fait, tu as fini tes devoirs ?' : 'Ah, l’école ! Ce sont de bons souvenirs.';
  if (/(faim|manger|pizza|glace|frites|gateau|bonbon|gouter|croissant)/.test(t)){
    const p = nearPoi(800, q => FOOD.test(q.icon || ''));
    if (p && !R.job){ R.offer = {place:p, who:per}; return `Moi aussi j’ai un petit creux ! Il y a ${p.name} pas loin, on y va ?`; }
    return 'Miam ! Moi aussi j’ai un petit creux.';
  }
  if (/(couleur prefere|ta couleur)/.test(t)) return kid ? 'Le rose ! Non, le bleu ! Non, les deux !' : 'Le bleu, comme le ciel.';
  if (/(je conduis bien|bon chauffeur|je suis fort|je conduis comment)/.test(t)) return 'Tu es le meilleur chauffeur de la ville !';
  if (/(au revoir|bye|a plus|ciao|a bientot|bonne nuit)/.test(t)) return pick(['Au revoir ! À bientôt !', 'Salut, à la prochaine !']);
  if (/(pourquoi|comment|c'est quoi|qu'est[- ]ce|est[- ]ce que|\?)/.test(t)) return pick(['Bonne question ! Je ne sais pas trop… Et toi, tu en penses quoi ?', 'Hmm… je réfléchis… Aucune idée !', fam ? 'Ça, il faudrait demander à Papi, il sait tout !' : 'Ça, je ne sais pas. Mais toi tu as l’air de savoir !']);
  if (YES.test(t)) return pick(['D’accord !', 'Super !', 'Génial !']);
  if (NO.test(t)) return pick(['Ah bon ? D’accord.', 'Tant pis !', 'Comme tu veux !']);
  const short = raw.length > 30 ? raw.slice(0, 28) + '…' : raw;
  return pick(['Ah oui ? Raconte-moi !', 'C’est vrai ? Trop bien !', 'Ha ha, tu es drôle !', `« ${short} » ? J’aime bien !`, 'D’accord ! Et après ?']);
}
/* ---------------- passagers IA (Claude) ---------------- */
const aiActive = () => R.aiOn;
function describe(per){
  const f = FAMILY.find(x => x.id === per.id);
  if (per.dog) return 'le chien de la famille';
  if (f) return {adult:'un parent', old:'un grand-parent', teen:'un ado de la famille', kid:'un enfant de la famille'}[f.kind] + (f.id === 'copain' ? ', le meilleur ami' : '');
  if (per.friend) return 'un ami ou un proche qui faisait signe au bord de la route';
  if (per.vip) return 'une célébrité dans la limousine';
  if (per.kind === 'client') return {presse:'un client de taxi pressé', touriste:'un touriste étranger', mamie:'une vieille dame cliente du taxi', bavard:'un client très bavard'}[per.type] || 'un client du taxi';
  if (per.kind === 'bus') return 'un voyageur du bus';
  return 'un passager';
}
function nearPlaces(n = 8){
  const L = [];
  for (const t of tiles.values()){ if (!t.data) continue; for (const p of t.data.pois){ if (!p.name || !(p.prio >= 1)) continue; const d = Math.hypot(p.x - player.x, p.z - player.z); if (d < 1000) L.push([d, p]); } }
  L.sort((a, b) => a[0] - b[0]);
  const seen = new Set(), out = [];
  for (const [d, p] of L){ if (seen.has(p.name)) continue; seen.add(p.name); out.push([d, p]); if (out.length >= n) break; }
  return out;
}
function aiContext(to){
  const talkers = R.pax.filter(q => !q.walking), me = R.memo;
  const likes = [me.age && `${me.age} ans`, me.color && `couleur préférée : ${me.color}`, me.animal && `animal préféré : ${me.animal}`, me.food && `aime manger : ${me.food}`, me.job && `veut être ${me.job}`].filter(Boolean).join(', ');
  const dest = destOf(), sp = state.vehicle || {};
  const mode = R.mode === 'taxi' ? (sp.id === 'limo' ? 'soirée VIP en limousine' : 'service de taxi') : R.mode === 'bus' ? `ligne de bus ${R.bus?.line ?? ''}` : R.job?.friend ? 'on dépose un ami' : 'balade';
  return [
    '[État du jeu]',
    `Ville : ${state.place?.name?.split(' – ')[0] || 'une ville'}${state.road?.name ? ', ' + state.road.name : ''}`,
    `Véhicule : ${VEH_NAME[sp.id] || sp.name || 'une voiture'}, ${Math.round(Math.abs(player.v)*3.6)} km/h`,
    `Moment : ${state.night > .5 ? 'la nuit' : 'le jour'}${H.weather?.() ? ', météo : ' + H.weather() : ''}`,
    `Activité : ${mode}${dest ? ', on va à ' + dest.name : ''}`,
    driveLine(),
    R.log.length ? `Derniers messages : ${R.log.slice(-5).filter(m => m.who).map(m => `${m.who} : « ${m.text} »`).join(' / ')}` : '',
    `Chauffeur : ${R.userName || 'prénom inconnu'}${likes ? ' (' + likes + ')' : ''}`,
    `À bord : ${talkers.map(q => `${q.per.name} (${describe(q.per)})`).join(' ; ') || 'personne'}`,
    to ? `L'enfant s'adresse sans doute à : ${to.per.name}` : '',
    `Lieux proches : ${nearPlaces().map(([d, p]) => `${p.name} (${distTxt(d)})`).join(' ; ') || 'aucun'}`,
  ].filter(Boolean).join('\n');
}
const MEMO_KEY = {couleur:'color', animal:'animal', plat:'food', metier:'job'};
function remember(list){
  for (const {key, value} of list || []){
    const v = String(value || '').trim().slice(0, 30); if (!v) continue;
    if (key === 'prenom'){ const n = nameFrom(v) || v.split(/\s+/)[0]; if (n && /^[\p{L}-]{2,20}$/u.test(n)) R.userName = n.charAt(0).toUpperCase() + n.slice(1); }
    else if (key === 'age'){ const n = parseInt(v, 10); if (n > 0 && n < 100) R.memo.age = n; }
    else if (MEMO_KEY[key]) R.memo[MEMO_KEY[key]] = v.toLowerCase();
  }
  savePrefs();
}
async function aiTalk(text, to, quiet = false){
  if (R.aiBusy){ if (!quiet) R.aiQueue = {text, to}; return; }
  R.aiBusy = to?.per || {name:'Un passager'}; renderChat();
  const msg = quiet ? '(silence)' : `${R.userName || 'L’enfant'} : ${text}`;
  try {
    const out = await think(R.aiHist, aiContext(to), msg);
    R.aiHist.push({role:'user', content:msg}, {role:'assistant', content:out.raw});
    if (R.aiHist.length > 30) R.aiHist = R.aiHist.slice(-30);
    const talkers = R.pax.filter(q => !q.walking); if (!talkers.length) return;
    const sp = talkers.find(q => norm(q.per.name) === norm(out.speaker)) || talkers.find(q => norm(out.speaker).includes(norm(q.per.name))) || (to && talkers.includes(to) ? to : talkers[0]);
    remember(out.remember); R.ask = null;
    if (out.place && !R.job && !R.trip){ const p = nearPlaces(20).map(x => x[1]).find(p => norm(p.name) === norm(out.place)); if (p) R.offer = {place:p, who:sp.per}; }
    R.aiBusy = null;
    say(sp.per, String(out.text || '').trim().slice(0, 280) || '…');
  } catch (e){
    R.aiBusy = null;
    if (e.code === 'auth'){ R.aiOn = false; try { localStorage.setItem('pt_ai', '0'); } catch {} refreshPanel(); sys('La clé IA est refusée. Demande à un adulte de la vérifier dans Passagers.'); }
    else if (e.code === 'free'){ if (cool('aiErr', 300)) sys('L’IA gratuite ne répond pas en ce moment, les passagers répondent tout seuls.'); }
    else if (e.code === 'local' && cool('aiErr', 120)) sys('L’IA de l’ordinateur n’a pas pu répondre, les passagers répondent tout seuls.');
    else if (e.code === 'nokey'){ R.aiOn = false; refreshPanel(); }
    else if (cool('aiErr', 120)) sys(e.code === 'rate' ? 'L’IA fait une pause, les passagers répondent tout seuls un moment.' : e.code === 'net' ? 'Pas de connexion pour l’IA, les passagers répondent tout seuls.' : 'L’IA n’a pas pu répondre, les passagers répondent tout seuls.');
    if (!quiet && to && R.pax.includes(to)) say(to.per, answer(to.per, text, norm(text)));
  } finally {
    R.aiBusy = null; renderChat();
    const q = R.aiQueue; R.aiQueue = null; if (q && R.pax.includes(q.to)) aiTalk(q.text, q.to);
  }
}
// petites phrases spontanées pendant le trajet
function chatter(){
  const talkers = R.pax.filter(q => !q.walking); if (!talkers.length || quiet()) return;
  if (afterTalk(talkers)) return;
  const pp = pick(talkers), per = pp.per, k = per.kind, fam = !!FAMILY.find(f => f.id === per.id);
  if (per.dog) return say(per, pick(['Ouaf !', 'Wouf wouf ! (il regarde par la fenêtre)']));
  const p = nearPoi(90, q => q.prio >= 2 && !R.seen.has(q.name));
  if (p && Math.random() < .7){ R.seen.add(p.name); return say(per, pick([`Regarde ! C’est ${p.name} !`, `Oh, ${p.name} ! Je connais.`, `Tu as vu ${p.name}, là ?`])); }
  if (Math.random() < .3 && pairTalk()) return;
  if (aiActive() && !R.aiBusy && Math.random() < .5) return aiTalk('', pp, true);
  if ((fam || per.friend || per.type === 'bavard' || per.type === 'mamie' || per.vip) && !R.riddle && !R.offer && (!R.ask || R.t - R.ask.t > 90) && Math.random() < .45){ const q = nextQuestion(per); if (q) return say(per, q); }
  if ((fam || per.friend) && Math.random() < .25){ const l = memoryLine(); if (l) return say(per, l); }
  if (fam && !R.trip && !R.offer && !R.job && Math.random() < .35){ const q = nearPoi(1000, q => q.prio >= 1 && Math.hypot(q.x - player.x, q.z - player.z) > 150 && !R.seen.has(q.name)); if (q){ R.offer = {place:q, who:per}; return say(per, `Et si on allait à ${q.name} ? Dis oui !`); } }
  const lines = [];
  if (state.night > .5) lines.push('C’est beau, la ville la nuit, avec toutes les lumières.');
  if (/pluie|averse|orage/i.test(H.weather?.() || '')) lines.push('Il pleut ! Heureusement qu’on est au sec.');
  if (per.kind === 'client'){
    if (per.type === 'presse') lines.push('On arrive bientôt ? Je suis vraiment en retard !', 'Je vais rater ma réunion…');
    if (per.type === 'touriste') lines.push('Wonderful ! Cette ville est magnifique !', 'Je prends une photo. Clic !');
    if (per.type === 'mamie') lines.push('Tu conduis prudemment, c’est bien, mon petit.', 'Mes petits-enfants ont ton âge, tu sais.');
    if (per.type === 'bavard') lines.push('Tu fais ce métier depuis longtemps ?', 'J’adore discuter avec les chauffeurs !');
    if (per.vip) lines.push('Ce cocktail est délicieux !', 'Tu veux un autographe ?', 'Mets la musique plus fort !');
  } else if (per.kind === 'bus'){
    lines.push('Excusez-moi, ce bus va bien au centre-ville ?', 'Il y a du monde aujourd’hui !', 'Le chauffeur conduit bien.');
  } else if (k === 'kid') lines.push('On est bientôt arrivés ?', 'Tu me racontes une blague ?', 'J’ai faim !', 'Regarde, un chien !', 'Plus vite, plus vite ! Hihi.');
  else if (k === 'teen') lines.push('Tu peux mettre de la musique ?', 'Elle est trop belle cette voiture.', 'Je peux conduire après ? Non ? Dommage.');
  else if (k === 'old') lines.push('De mon temps, il n’y avait pas autant de voitures !', 'Tu conduis aussi bien que ton grand-père.', 'Quelle jolie balade, merci mon trésor.');
  else lines.push('Tu conduis vraiment bien, bravo !', 'N’oublie pas les clignotants dans les virages.', 'Quelle belle journée pour une balade !');
  // juste après une frayeur, pas de « tu conduis bien » ni de « plus vite »
  const shaken = (pp.fear || 0) >= .6 || (R.scare && R.t - R.scare.t < 120);
  const ok = shaken ? lines.filter(l => !/conduis (vraiment )?bien|prudemment|conduit bien|aussi bien que|Plus vite/.test(l)) : lines;
  say(per, fresh(ok.length ? ok : lines));
}

/* ---------------- sièges, marche, montée et descente ---------------- */
const veh = () => player.veh;
const curbSide = () => state.driveLeft ? 1 : -1;      // en local, x > 0 = côté gauche du véhicule
function toWorld(lx, lz, ref = player){ const c = Math.cos(ref.h), s = Math.sin(ref.h); return {x:ref.x + lx*c + lz*s, z:ref.z - lx*s + lz*c}; }
function seats(){ return veh()?.seats || []; }
function freeSeat(pref){
  const taken = new Set(R.pax.map(q => q.seat)), list = seats().filter(s => !taken.has(s));
  if (!list.length) return null;
  if (pref === 'front') return list.find(s => s.front) || list[0];
  if (pref === 'rear') return list.find(s => !s.front) || list[0];
  if (pref === 'random') return pick(list);
  return list[0];
}
function wagonRef(s){ const w = veh().wagons[s.wagon]; return {x:(w.F.x + w.R.x)/2, z:(w.F.z + w.R.z)/2, h:Math.atan2(w.F.x - w.R.x, w.F.z - w.R.z)}; }
function doorFor(s, exit){
  const sp = state.vehicle, W = sp.wid;
  if (s.wagon != null) return toWorld(curbSide()*1.6, s.z, wagonRef(s));
  if (sp.id === 'bus') return toWorld(curbSide()*(W/2 + .6), exit ? 0 : sp.len/2 - 1.05);
  const sx = s.moto || !s.x ? curbSide() : Math.sign(s.x);
  return toWorld(sx*(W/2 + .55), s.z);
}
function seatIn(pp){
  const s = pp.seat, par = s.wagon != null ? veh().wagons[s.wagon]?.g : veh().root; if (!par) return;
  par.add(pp.p.root);
  if (pp.p.dog) sitDog(pp.p, s.x, s.y, s.z, s.rot); else sit(pp.p, s.x, s.y, s.z, s.rot);
  const ck = veh().cockpit; s.dx = ck ? ck.eye.x - s.x : 0;
  pp.p.lookAt = 0;
}
function walk(p, from, to, opt = {}){
  if (from){ p.root.position.set(from.x, player.y, from.z); scene.add(p.root); }
  if (!p.dog) stand(p);
  const w = {p, to, speed:opt.speed || 1.45, wait:opt.wait || 0, dyn:opt.dyn, done:opt.done}; R.walkers.push(w); return w;
}
function board(per, seat, from, onSeat, wait = 0){
  const p = figure(per), pp = {per, p, seat, walking:true}; R.pax.push(pp);
  const w = walk(p, from, doorFor(seat), {wait, dyn:() => doorFor(seat), done(){ scene.remove(p.root); pp.walking = false; seatIn(pp); H.sfx?.thud(.3); onSeat?.(pp); renderStatus(); }});
  pp.walker = w; return pp;
}
function alight(pp, after){
  const i = R.pax.indexOf(pp); if (i >= 0) R.pax.splice(i, 1);
  const s = pp.seat, d = doorFor(s, true), ref = player, c = curbSide(), out = toWorld(c*(state.vehicle.wid/2 + 4.5), s.z + 1.5 + Math.random()*2);
  pp.p.root.parent?.remove(pp.p.root);
  if (!pp.p.dog) stand(pp.p);
  pp.p.root.rotation.set(0, 0, 0);
  H.sfx?.thud(.3);
  walk(pp.p, d, out, {wait:.2, done(){ scene.remove(pp.p.root); after?.(); }});
}
function clearPeople(keepFamily){
  for (const w of R.walkers) scene.remove(w.p.root); R.walkers = [];
  for (const q of R.waiting) scene.remove(q.p.root); R.waiting = [];
  const fam = R.pax.filter(q => FAMILY.find(f => f.id === q.per.id));
  for (const q of R.pax) q.p.root.parent?.remove(q.p.root);
  R.pax = [];
  // la famille suit dans le nouveau véhicule ; ceux qui n'ont pas de place attendent et remonteront plus tard
  if (keepFamily) for (const q of fam){ const s = freeSeat(q.per.kind === 'adult' || q.per.kind === 'old' ? 'front' : 'rear'); if (!s){ R.want.add(q.per.id); continue; } const pp = {per:q.per, p:figure(q.per), seat:s}; R.pax.push(pp); seatIn(pp); }
  if (keepFamily && R.want.size && !seats().length) toast('Pas de place passager dans ce véhicule : ta famille t’attend');
}

/* ---------------- la famille ---------------- */
function toggleFamily(id){
  const per = FAMILY.find(f => f.id === id);
  if (R.family.has(id)){
    R.family.delete(id); R.want.delete(id);
    const pp = R.pax.find(q => q.per === per);
    if (pp){ if (pp.walking){ R.walkers = R.walkers.filter(w => w !== pp.walker); scene.remove(pp.p.root); R.pax.splice(R.pax.indexOf(pp), 1); } else if (Math.abs(player.v) < .8){ say(per, pick(['Au revoir ! Merci pour la balade !', 'À plus tard !', per.dog ? 'Ouaf !' : 'Bisous, à tout à l’heure !'])); alight(pp); } else { R.leave.add(id); say(per, 'D’accord, arrête-toi et je descends.'); } }
  } else {
    const taken = R.pax.length + [...R.want].filter(i => i !== id).length;
    if (taken >= seats().length){ toast(seats().length ? 'Il n’y a plus de place dans ce véhicule' : 'Pas de place pour des passagers dans ce véhicule'); return; }
    R.family.add(id); R.want.add(id);
    if (Math.abs(player.v) > .8) toast(`Arrête-toi pour que ${per.name.toLowerCase().startsWith('le ') ? per.name.toLowerCase() : per.name} puisse monter`);
  }
  refreshPanel();
}
function processFamily(){
  if (Math.abs(player.v) > .8) return;
  let k = 0;
  for (const id of [...R.want]){
    const per = FAMILY.find(f => f.id === id), adult = per.kind === 'adult' || per.kind === 'old', seat = freeSeat(adult ? 'front' : 'rear');
    if (!seat) continue;
    R.want.delete(id);
    const d = doorFor(seat), c = curbSide(), from = toWorld(c*(state.vehicle.wid/2 + 6), seat.z - 3 - k*1.2);
    if (insideAnyBuilding(from.x, from.z)) Object.assign(from, toWorld(c*(state.vehicle.wid/2 + 2.5), seat.z - 5 - k));
    board(per, seat, from, () => say(per, fresh(per.dog ? ['Ouaf ouaf ! (il saute sur le siège)'] : [`Coucou ${R.userName || per.you} ! Je monte !`, 'C’est parti pour la balade !', 'Attache bien ta ceinture !', 'Youpi, une balade !'])), k*.9);
    k++;
  }
  for (const id of [...R.leave]){
    const pp = R.pax.find(q => q.per.id === id && !q.walking); R.leave.delete(id);
    if (pp){ R.family.delete(id); say(pp.per, 'Merci pour la balade, à plus tard !'); alight(pp); refreshPanel(); }
  }
}

/* ---------------- routes : où attendre, où aller ---------------- */
function roadPoints(minD, maxD){
  const out = [];
  for (const rd of roadNet.roads){
    if (!rd.drive || rd.w < 5 || /motorway|trunk/.test(rd.kind || '')) continue;
    const p = rd.pts;
    for (let i = 0; i + 3 < p.length; i += 2){
      const ex = p[i+2] - p[i], ez = p[i+3] - p[i+1], L = Math.hypot(ex, ez); if (L < 14) continue;
      const cx = p[i] + ex/2, cz = p[i+1] + ez/2, d = Math.hypot(cx - player.x, cz - player.z);
      if (d > minD && d < maxD) out.push({rd, cx, cz, ex:ex/L, ez:ez/L, d});
    }
  }
  return out;
}
function spotFrom(c){
  const {rd, cx, cz, ex, ez} = c, s = state.driveLeft ? -1 : 1, rx = -ez*s, rz = ex*s;
  const o = rd.oneway ? Math.max(0, rd.w/2 - 1.8) : Math.min(rd.w/4, 1.9);
  let cw = rd.w/2 + 1.3; let curb = {x:cx + rx*cw, z:cz + rz*cw};
  if (insideAnyBuilding(curb.x, curb.z)){ cw = rd.w/2 + .4; curb = {x:cx + rx*cw, z:cz + rz*cw}; }
  return {lane:{x:cx + rx*o, z:cz + rz*o}, curb, name:rd.name || null};
}
const where = n => !n ? 'pas loin d’ici' : /^(rue|avenue|boulevard|chemin|route|place|quai|allée|impasse|cours|promenade)/i.test(n) ? n.charAt(0).toLowerCase() + n.slice(1) : 'à ' + n;
function pickDest(minD, maxD){
  const c = [];
  for (const t of tiles.values()){ if (!t.data) continue; for (const p of t.data.pois){ if (!p.name || p.icon === '🚏') continue; const d = Math.hypot(p.x - player.x, p.z - player.z); if (d > minD && d < maxD) c.push(p); } }
  for (let k = 0; k < 6 && c.length; k++){ const p = c.splice(Math.floor(Math.random()*c.length), 1)[0], lane = H.nearestRoad(p.x, p.z, 70); if (lane) return {x:lane.x, z:lane.z, name:p.name}; }
  const r = roadPoints(minD, maxD).filter(q => q.rd.name); if (!r.length) return null;
  const sp = spotFrom(pick(r)); return {x:sp.lane.x, z:sp.lane.z, name:sp.name};
}

/* ---------------- taxi ---------------- */
const cur = () => H.currency?.() || '€';
const money = v => cur() === '$' || cur() === '£' ? cur() + v.toFixed(2) : v.toFixed(2) + ' ' + cur();
const TARIF = {base:3.5, km:2.6, min:.6};
function newJob(friend = false){
  const pool = roadPoints(friend ? 120 : 110, friend ? 380 : 430); if (!pool.length){ R.jobAt = R.t + 4; R.friendAt = R.t + 20; return; }
  const fx = Math.sin(player.h), fz = Math.cos(player.h);
  const named = pool.filter(c => c.rd.name), list = (named.length ? named : pool).sort(() => Math.random() - .5);
  const best = list.slice(0, 40).find(c => (c.cx - player.x)*fx + (c.cz - player.z)*fz > 0) || list[0];
  const sp = spotFrom(best), per = friend ? friendPersona() : clientPersona(), p = figure(per);
  p.root.position.set(sp.curb.x, player.y, sp.curb.z); p.root.rotation.y = Math.atan2(sp.lane.x - sp.curb.x, sp.lane.z - sp.curb.z); scene.add(p.root);
  R.job = {stage:'pickup', per, p, spot:sp, fare:0, dist:0, bumps:0, fast:0, friend, t00:R.t};
  R.waiting.push({per, p, job:true});
  if (friend){
    // quelqu'un qu'on connaît fait signe au bord de la route
    const on = R.pax.filter(q => !q.walking && !q.p.dog), il = per.female ? 'Elle' : 'Il';
    if (on.length) say(pick(on).per, `Regarde, c’est ${per.name.replace(/^(Ton|Ta) /, n => n === 'Ton ' ? 'ton ' : 'ta ').replace(/^Le /, 'le ')} ! ${il} nous fait signe, on s’arrête ?`);
    else sys(`${per.name} te fait signe au bord de la route, ${where(sp.name)}. Arrête-toi au point jaune pour l’emmener !`);
    toast(`${per.name} te fait signe : suis le point jaune`, 3500);
    H.sfx?.tone(880, .1, .08, 'triangle'); return;
  }
  H.sfx?.noise(.25, 2600, .18);
  say(RADIO, `${state.vehicle.id === 'limo' ? 'Soirée VIP' : 'Taxi'} : ${per.name} t’attend ${where(sp.name)}, à ${distTxt(best.d)}. Suis le point jaune.`);
  meter('LIBRE', 'EN ROUTE', '#3ad06a');
}
// de temps en temps, sans être taxi, un ami ou quelqu'un de la famille élargie demande à monter
function updateFriend(dt){
  const j = R.job;
  if (j?.friend){
    updateTaxi(dt);
    if (R.job === j && j.stage === 'pickup' && (R.t - j.t00 > 150 || Math.hypot(j.spot.lane.x - player.x, j.spot.lane.z - player.z) > 480)){
      scene.remove(j.p.root); R.waiting = R.waiting.filter(q => q.p !== j.p); R.job = null; R.friendAt = R.t + 150;
      sys(`${j.per.name} a finalement pris le bus.`); renderStatus();
    }
    return;
  }
  if (j || !R.friendsOn) return;
  R.friendAt ??= R.t + 75 + Math.random()*45;
  if (R.t < R.friendAt || R.trip || R.offer || Math.abs(player.v) < 3) return;
  if (!freeSeat() || R.pax.length + R.want.size >= seats().length){ R.friendAt = R.t + 40; return; }
  R.friendAt = R.t + 170 + Math.random()*120;
  newJob(true);
}
function meter(main, sub, col){ const ck = veh()?.cockpit; if (ck) drawMeter(ck, main, sub, col); }
function updateTaxi(dt){
  const j = R.job;
  if (!j){ if (R.t > (R.jobAt || 0)) newJob(); return; }
  const v = Math.abs(player.v);
  if (j.stage === 'pickup'){
    const d = Math.hypot(j.spot.lane.x - player.x, j.spot.lane.z - player.z);
    j.p.lookAt = 0; if (d < 70 && j.p.wave <= 0 && cool('wave', 3)) j.p.wave = 2;
    if (d < 12 && v < .6){
      const seat = freeSeat(j.friend && j.per.kind !== 'kid' ? 'front' : 'rear');
      if (!seat){ if (cool('full', 8)) say(j.per, 'Oh, il n’y a plus de place ! Fais descendre quelqu’un.'); return; }
      R.waiting = R.waiting.filter(q => q.p !== j.p);
      const from = {x:j.p.root.position.x, z:j.p.root.position.z}; scene.remove(j.p.root);
      j.pp = board(j.per, seat, from, () => {
        j.stage = 'ride'; j.dest = j.friend ? pickDest(250, 900) || pickDest(120, 1800) : pickDest(350, 1400) || pickDest(150, 2500);
        if (!j.dest){ say(j.per, 'Fais-moi juste faire un tour du quartier !'); j.dest = {x:player.x + Math.sin(player.h)*400, z:player.z + Math.cos(player.h)*400, name:'le bout de la rue'}; }
        j.t0 = R.t; j.last = {x:player.x, z:player.z}; j.fare = TARIF.base;
        say(j.per, j.friend ? `${j.per.hello} Tu peux me déposer à ${j.dest.name} ?` : `${j.per.hello} Emmène-moi à ${j.dest.name}, s’il te plaît.`);
      });
      j.p = j.pp.p; j.stage = 'boarding';
    }
  } else if (j.stage === 'boarding'){
    if (v > 1.6 && j.pp?.walking){
      R.walkers = R.walkers.filter(w => w !== j.pp.walker); R.pax.splice(R.pax.indexOf(j.pp), 1);
      j.stage = 'pickup'; R.waiting.push({per:j.per, p:j.p, job:true}); j.p.walk = 0;
      if (cool('wait', 6)) say(j.per, 'Hé ! Attends-moi !');
    }
  } else if (j.stage === 'ride'){
    j.dist += Math.hypot(player.x - j.last.x, player.z - j.last.z); j.last = {x:player.x, z:player.z};
    j.fare = TARIF.base + TARIF.km*j.dist/1000 + TARIF.min*(R.t - j.t0)/60;
    const lim = H.speedLimit?.() || 0; if (lim && v*3.6 > lim + 12) j.fast += dt;
    if (!j.friend && (j.mt = (j.mt || 0) - dt) < 0){ j.mt = .5; meter(j.fare.toFixed(2), `${cur()}  TARIF 1`, '#ff3b30'); }
    const d = Math.hypot(j.dest.x - player.x, j.dest.z - player.z);
    if ((d < 18 || j.dropHere) && v < .6) pay(j, d < 18);
  }
}
function pay(j, arrived){
  if (j.friend){
    // un ami ne paie pas la course, mais il donne une petite pièce pour la tirelire
    const gift = j.bumps > 2 ? 0 : 1 + Math.floor(Math.random()*2);
    R.money += gift; saveMoney();
    H.sfx?.tone(1046, .1, .1, 'triangle'); setTimeout(() => H.sfx?.tone(1318, .22, .1, 'triangle'), 120);
    say(j.per, gift ? pick([`Merci ${R.userName || j.per.you} ! Tu es un super chauffeur. Tiens, une pièce pour ta tirelire !`, `Merci beaucoup ! Je dirai à tout le monde que tu conduis comme un pro. Tiens, c’est pour toi !`])
      : 'Merci… mais ça a un peu secoué ! La prochaine fois, doucement, d’accord ?');
    toast(`${j.per.name} te dit merci${gift ? ` · <b>+${money(gift)}</b> dans ta tirelire` : ''}`, 3500);
    const pp = R.pax.find(q => q.per === j.per); if (pp) setTimeout(() => alight(pp), 900);
    R.job = null; refreshPanel(); return;
  }
  const stars = Math.max(1, Math.min(5, 5 - Math.min(3, j.bumps) - (j.fast > 6 ? 1 : 0) - (arrived ? 0 : 1)));
  const tip = stars >= 4 ? Math.round(j.fare*(stars === 5 ? .2 : .1)*2)/2 : 0, total = j.fare + tip;
  R.money += total; saveMoney(); R.done = (R.done || 0) + 1;
  H.sfx?.tone(1318, .09, .12, 'triangle'); setTimeout(() => H.sfx?.tone(1760, .25, .12, 'triangle'), 110);
  const thanks = stars >= 5 ? pick(['Merci, c’était parfait ! Tu es le meilleur chauffeur de la ville. Garde la monnaie !', 'Super trajet ! Cinq étoiles, et voici un pourboire !']) : stars >= 3 ? 'Merci pour la course, bonne journée !' : 'Merci… mais tu as un peu secoué la voiture, fais attention !';
  say(j.per, thanks);
  toast(`Course payée : <b>${money(total)}</b>${tip ? ` dont ${money(tip)} de pourboire` : ''} · ${'★'.repeat(stars)}${'☆'.repeat(5 - stars)}`, 4500);
  meter('LIBRE', `+${total.toFixed(2)} ${cur()}`, '#3ad06a');
  const pp = R.pax.find(q => q.per === j.per); if (pp) setTimeout(() => alight(pp), 900);
  R.job = null; R.jobAt = R.t + 7; refreshPanel();
}

/* ---------------- bus ---------------- */
function busStops(){
  const out = [];
  for (const t of tiles.values()){
    if (!t.data) continue;
    const named = t.data.pois.filter(p => p.icon === '🚏');
    for (const f of t.data.furn || []) if (f.t === 'bus'){ const n = named.find(p => Math.abs(p.x - f.x) < 1.5 && Math.abs(p.z - f.z) < 1.5); out.push({x:f.x, z:f.z, name:n?.name || null, key:Math.round(f.x) + ':' + Math.round(f.z)}); }
  }
  return out;
}
function roadName(x, z){
  let best = null, bd = 45;
  for (const rd of roadNet.roads){ if (!rd.name) continue; const p = rd.pts; for (let i = 0; i < p.length; i += 2){ const d = Math.abs(p[i] - x) + Math.abs(p[i+1] - z); if (d < bd){ bd = d; best = rd.name; } } }
  return best;
}
const BUS_MAX = () => isTouch ? 8 : 14;
function nextStop(){
  const b = R.bus, fx = Math.sin(player.h), fz = Math.cos(player.h);
  let best = null, bs = 1e9;
  for (const s of busStops()){
    if (b.visited.includes(s.key)) continue;
    const dx = s.x - player.x, dz = s.z - player.z, d = Math.hypot(dx, dz); if (d < 70 || d > 1100) continue;
    const ahead = (dx*fx + dz*fz)/d, sc = d*(ahead > .2 ? 1 : 2.5);
    if (sc < bs){ bs = sc; best = s; }
  }
  let stop = null;
  if (best){ const lane = H.nearestRoad(best.x, best.z, 40); if (lane){ const ox = best.x - lane.x, oz = best.z - lane.z, L = Math.hypot(ox, oz) || 1; stop = {lane, wait:{x:best.x + ox/L*.8, z:best.z + oz/L*.8}, name:best.name || roadName(best.x, best.z) || 'Arrêt du quartier', key:best.key}; } }
  if (!stop){
    const r = roadPoints(140, 520); if (!r.length){ b.retry = R.t + 4; return; }
    const fwd = r.filter(c => (c.cx - player.x)*fx + (c.cz - player.z)*fz > 0), c = pick(fwd.length ? fwd : r), sp = spotFrom(c);
    stop = {lane:sp.lane, wait:sp.curb, name:sp.name ? sp.name : 'Arrêt Centre', key:'v' + Math.round(c.cx) + ':' + Math.round(c.cz)};
  }
  b.stop = stop; b.stage = 'drive'; b.request = null;
  const n = Math.min(1 + Math.floor(Math.random()*4), BUS_MAX() - R.pax.length + 1);
  for (let k = 0; k < Math.max(0, n); k++){
    const per = busPersona(), p = figure(per), a = Math.random()*6.28, r = .6 + Math.random()*1.4;
    p.root.position.set(stop.wait.x + Math.cos(a)*r, player.y, stop.wait.z + Math.sin(a)*r);
    p.root.rotation.y = Math.atan2(stop.lane.x - stop.wait.x, stop.lane.z - stop.wait.z); scene.add(p.root);
    R.waiting.push({per, p, bus:true});
  }
  if (R.pax.some(q => q.per.kind === 'bus') && Math.random() < .7) b.request = R.t + 4 + Math.random()*10;
  busScreen('Prochain arrêt');
  say(ANNONCE, `Prochain arrêt : ${stop.name}.`);
}
function busPersona(){ const look = randomLook(); return {kind:'bus', name:pick(look.female ? ['Une dame', 'Une passagère', 'Une étudiante', 'Une maman'] : ['Un monsieur', 'Un passager', 'Un étudiant', 'Un papa']), female:look.female, look, voice:{pitch:look.female ? 1.18 : .9, rate:1}}; }
function busScreen(sub){ const ck = veh()?.cockpit, b = R.bus; if (ck && b?.stop) drawBusScreen(ck, `Ligne ${b.line}  ·  ${R.pax.filter(q => q.per.kind === 'bus').length} passagers`, b.stop.name, sub); }
function busDoors(open){ const ck = veh()?.cockpit; if (ck?.doors) for (const d of ck.doors) d.target = open ? 1 : 0; if (open !== R.bus.doorsOpen){ R.bus.doorsOpen = open; H.sfx?.noise(.35, 900, .6); if (!open){ H.sfx?.tone(1046, .12, .1); setTimeout(() => H.sfx?.tone(1046, .12, .1), 220); } } }
function updateBus(dt){
  const b = R.bus; if (!b) return;
  if (!b.stop){ if (R.t > (b.retry || 0)) nextStop(); return; }
  const v = Math.abs(player.v), d = Math.hypot(b.stop.lane.x - player.x, b.stop.lane.z - player.z);
  for (const q of R.waiting) if (q.bus && d < 60 && q.p.wave <= 0 && Math.random() < dt*.3) q.p.wave = 1.6;
  if (b.request && R.t > b.request){ b.request = null; b.requested = true; H.sfx?.tone(880, .25, .12); setTimeout(() => H.sfx?.tone(660, .35, .12), 260); busScreen('Arrêt demandé'); }
  if (b.stage === 'drive'){
    if (d < 15 && v < .5){
      b.stage = 'stop'; b.t0 = R.t; busDoors(true);
      // descente
      const aboard = R.pax.filter(q => q.per.kind === 'bus' && !q.walking), nOff = b.requested ? Math.max(1, Math.floor(aboard.length*Math.random()*.6)) : Math.floor(aboard.length*Math.random()*.35);
      aboard.sort(() => Math.random() - .5).slice(0, nOff).forEach((q, k) => setTimeout(() => { if (R.pax.includes(q)) alight(q); }, 600 + k*700));
      // montée
      const wait = R.waiting.filter(q => q.bus); let k = 0;
      for (const q of wait){
        const seat = freeSeat('random'); if (!seat || R.pax.length >= BUS_MAX()){ if (cool('busfull', 10)) say(ANNONCE, 'Le bus est complet. Prochain bus dans cinq minutes.'); break; }
        R.waiting.splice(R.waiting.indexOf(q), 1);
        const from = {x:q.p.root.position.x, z:q.p.root.position.z}; scene.remove(q.p.root);
        const pp = board(q.per, seat, from, () => { R.money += 2.5; saveMoney(); b.tickets = (b.tickets || 0) + 1; H.sfx?.tone(1568, .06, .07); busScreen(''); }, 1 + nOff*.7 + k*.9);
        pp.p.walk = 1; k++;
      }
      b.requested = false;
    }
  } else if (b.stage === 'stop'){
    const busy = R.walkers.length > 0;
    if (v > 1.2 || (!busy && R.t - b.t0 > 3)){
      if (v > 1.2) for (const w of [...R.walkers]){ const pp = R.pax.find(q => q.walker === w && q.walking); if (pp){ R.walkers.splice(R.walkers.indexOf(w), 1); R.pax.splice(R.pax.indexOf(pp), 1); scene.remove(pp.p.root); } }
      busDoors(false); b.visited.push(b.stop.key); if (b.visited.length > 6) b.visited.shift();
      for (const q of R.waiting.filter(q => q.bus)) scene.remove(q.p.root);
      R.waiting = R.waiting.filter(q => !q.bus);
      b.stop = null; b.retry = R.t + 1.2; refreshPanel();
    }
  }
}
function animDoors(dt){
  const ck = veh()?.cockpit; if (!ck?.doors) return;
  for (const d of ck.doors){
    d.open += (d.target - d.open)*Math.min(1, dt*3.5);
    for (const l of d.leaves){ l.x0 ??= l.g.position.x; l.g.position.z = l.z + l.s*d.open*l.lw*.92; l.g.position.x = l.x0 + Math.sign(l.x0)*d.open*.07; }
  }
}

/* ---------------- la balade vers un lieu ---------------- */
function updateTrip(){
  const tr = R.trip; if (!tr) return;
  const d = Math.hypot(tr.dest.x - player.x, tr.dest.z - player.z);
  if (d < 22 && Math.abs(player.v) < .8){
    R.seen.add(tr.dest.name); R.trip = null;
    const who = R.pax.find(q => q.per === tr.who) ? tr.who : R.pax.find(q => !q.walking)?.per;
    if (who) say(who, pick([`On est arrivés à ${tr.dest.name} ! Bravo, tu conduis super bien !`, `Et voilà ${tr.dest.name} ! Merci pour la balade !`, 'On est arrivés ! C’était trop bien !']));
    else toast(`Arrivé à ${tr.dest.name}`);
    H.sfx?.tone(784, .12, .1, 'triangle'); setTimeout(() => H.sfx?.tone(1046, .2, .1, 'triangle'), 140);
  }
}

/* ---------------- réactions ---------------- */
export function rideEvent(kind, val = 0){
  const talkers = R.pax.filter(q => !q.walking); if (!talkers.length) return;
  if (kind === 'bump' && val > 2.5){
    if (R.job?.stage === 'ride') R.job.bumps++;
    for (const q of talkers){ q.fear = Math.min(3, (q.fear || 0) + .35*sensOf(q)*Math.min(2, val/6)); if (!q.p.dog) q.p.brace = 1; }
    R.scare = {t:R.t, kind:'bump', n:0};
    if (cool('bump', 3)){ const q = pick(talkers); say(q.per, q.per.dog ? 'Ouaf ! Ouaf !' : pick(['Aïe !', 'Oh là là, attention !', 'Ouille ! Doucement !', 'Hé, on a cogné !'])); }
  }
  if (kind === 'horn' && cool('horn', 20)){ const q = pick(talkers); say(q.per, q.per.dog ? 'Wouf !' : q.per.kind === 'kid' ? 'Pouet pouet ! Hihi !' : 'Pourquoi tu klaxonnes ?'); }
}
/* ---------------- conduite : les passagers sentent les freinages, les démarrages et la vitesse ---------------- */
const clampN = (x, a, b) => Math.max(a, Math.min(b, x));
const isFam = per => !!FAMILY.find(f => f.id === per.id);
const quiet = () => R.t < (R.quietUntil || 0);
const limitNow = () => H.speedLimit?.() || 50;
const FEAR_AT = [.6, 1.3, 1.9, 2.4];
const levelOf = f => f >= 2.4 ? 4 : f >= 1.9 ? 3 : f >= 1.3 ? 2 : f >= .6 ? 1 : 0;
// chacun a peur plus ou moins vite : Mamie et Papi tout de suite, le monsieur pressé beaucoup moins
function sensOf(q){
  if (q.sens) return q.sens;
  const per = q.per, k = per.kind;
  const base = per.dog ? 1 : (k === 'old' || per.type === 'mamie' || per.old) ? 1.4 : per.type === 'presse' ? .7 : per.vip ? .9 : k === 'teen' ? .75 : k === 'kid' ? .85 : 1;
  return q.sens = base*(.88 + Math.random()*.24);
}
const catOf = per => per.dog ? 'dog' : per.kind === 'bus' ? 'bus' : per.vip ? 'vip' : per.type === 'presse' ? 'presse' : per.kind === 'kid' ? 'kid' : per.kind === 'teen' ? 'teen' : (per.kind === 'old' || per.type === 'mamie' || per.old) ? 'old' : per.kind === 'client' ? 'client' : 'any';
const gen = (per, t) => t.replace(/\{e\}/g, per.female ? 'e' : '').replace(/\{il\}/g, per.female ? 'elle' : 'il');
function lineFrom(T, per, vars = {}){
  const c = catOf(per), arr = T[c] || (per.kind === 'client' && T.client) || T.any;
  const sub = l => gen(per, l).replace(/\{lim\}/g, vars.lim ?? '').replace(/\{v\}/g, vars.v ?? '');
  return sub(fresh(arr, sub));
}
const FEAR_TXT = {
  1: {kid:['Waouh, ça va vite ! Trop bien !', 'Plus vite, plus vite ! Hihi… enfin, pas trop.'], teen:['Ouah, ça décoiffe !', 'Pas mal, la vitesse… mais tu vas un peu vite, là.'],
      old:['Pas si vite, mon petit, j’ai le cœur fragile !', 'Doucement, doucement, on n’est pas pressés.'], presse:['Parfait, plus vite, je suis en retard !'],
      vip:['Hé, doucement, ma coiffure !'], bus:['Chauffeur, vous allez un peu vite !', 'Ça secoue, dans ce bus !'], dog:['Wouf ? (il dresse les oreilles)'],
      any:['Tu ne vas pas un peu vite, là ?', 'Doucement, c’est limité à {lim} ici.']},
  2: {kid:['J’ai un peu peur… tu peux ralentir ?', 'Ça va trop vite ! Je n’aime plus ça !'], teen:['Euh… là, ça fait peur. Ralentis !'],
      old:['Au secours ! Ralentis, ralentis !', 'Oh là là, mon cœur ! Moins vite, s’il te plaît !'], presse:['Euh… quand même, pas si vite !'],
      bus:['On va trop vite ! Il y a des enfants dans ce bus !', 'Chauffeur ! Ralentissez, s’il vous plaît !', 'Je me tiens à la barre, ça va beaucoup trop vite !'],
      dog:['Kaï kaï ! (il se cache sous le siège)'], any:['Ralentis, s’il te plaît ! On va beaucoup trop vite !', 'Trop vite ! C’est limité à {lim}, et on est à {v} !']},
  3: {kid:['J’ai peur ! Ralentis, s’il te plaît !', 'Je veux pas aller si vite ! J’ai peur !'], bus:['Si vous ne ralentissez pas, je descends du bus !', 'Tout le monde a peur dans ce bus !'],
      dog:['Kaï ! Kaï ! (il tremble)'], any:['J’ai vraiment peur ! Si tu ne ralentis pas, je descends !', 'Stop ! Ça devient dangereux, ralentis tout de suite !']},
  4: {bus:['Arrêtez le bus ! Je veux descendre !', 'Stop ! Ouvrez les portes, je descends !'], client:['Arrêtez-vous ! Je descends ici !'],
      dog:['Ouaf ! Ouaf ! (il gratte la porte pour sortir)'], any:['Arrête-toi tout de suite ! Je veux descendre !', 'Stop ! J’ai trop peur, je veux descendre !']},
};
const NAG = {bus:['Chauffeur ! Arrêtez-vous, je veux descendre !'], dog:['Ouaf ! (il gratte encore la porte)'], any:['Arrête-toi, s’il te plaît ! Je veux descendre !', 'Tu ne m’écoutes pas ? Arrête-toi !', 'Stop ! Je veux sortir !']};
const JOLT = {
  brake:{kid:['Aaaah ! Hihi… non, en fait, j’ai eu peur !', 'Ouille ! J’ai failli me cogner !'], old:['Mon Dieu ! Mes lunettes ont failli tomber !', 'Ouh là ! Doucement les freins !'],
         bus:['Ouh ! Tout le monde a failli tomber !', 'Aïe ! Mon sac est tombé par terre !', 'Hé ! Doucement les freins, chauffeur !'], dog:['Kaï ! (il glisse du siège)'],
         any:['Aaaah !', 'Ouh là ! On a freiné d’un coup !', 'Hé ! Doucement les freins !', 'Oh là là, j’ai eu peur !']},
  launch:{kid:['Waaah ! Comme une fusée !', 'Waouh ! Je suis collé{e} au siège !'], teen:['Ouah, la fusée !'], old:['Oh ! Mon chapeau !', 'Pas si fort, mon petit !'],
          bus:['Ouh ! Accrochez-vous, le bus démarre comme une fusée !'], dog:['Wouf ! (il manque de tomber)'],
          any:['Waouh ! Doucement, ce n’est pas une course !', 'Oh ! Quel démarrage !', 'Hé ! Pas si fort !']},
};
const AFTER = {
  brake:['Tu as vu ce coup de frein ? J’ai failli me cogner !', 'Ouf… mon cœur bat encore très fort après ce freinage !', 'La prochaine fois, freine plus doucement, d’accord ?'],
  launch:['Quel démarrage tout à l’heure ! On était tous collés au siège !', 'Tu démarres comme une fusée, toi !'],
  speed:['On allait tellement vite tout à l’heure… Je préfère comme ça.', 'C’est mieux quand tu roules doucement. Merci !', 'Tout à l’heure, j’ai vraiment eu peur, tu sais.'],
  bump:['On a cogné fort tout à l’heure… Tout le monde va bien ?', 'Fais attention, on a failli avoir un accident !'],
};
const AFTER_PAIRS = [['Tu as eu peur, toi, tout à l’heure ?', 'Oh oui ! Mais c’est fini maintenant.'], ['Heureusement qu’on avait nos ceintures !', 'Oui ! Il faut toujours l’attacher.'],
  ['Notre chauffeur conduit un peu vite, non ?', 'Un peu… Mais là, ça va mieux.']];
const QUIET_RE = /\b(chut+|tais[- ]?toi|taisez[- ]?vous|silence|arretez? de (parler|bavarder|crier)|fermez? la|on se tait|plus un mot|laissez?[- ]moi conduire|moins de bruit|ta gueule)\b/;
const TALK_RE = /\b(vous pouvez (re)?parler|tu peux (re)?parler|parlez maintenant|fini le silence|on peut (re)?parler)\b/;
const SORRY_RE = /\b(pardon|desolee?|excusez?|je (vais )?ralentir|je ralentis|je (vais )?faire attention|promis|je vais (rouler|conduire|aller) doucement|je roule doucement)\b/;
function quietReply(per, t){
  if (per.dog) return '… (le chien se couche sans faire de bruit)';
  const rude = /(fermez? la|ta gueule)/.test(t) ? 'Oh ! On ne dit pas ça, ce n’est pas poli… Mais d’accord. ' : '';
  return rude + (per.kind === 'kid' ? gen(per, 'D’accord… je ne dis plus rien. ({il} fait la bouche toute fermée)') : per.kind === 'bus' ? 'Pardon, chauffeur. On parle moins fort.' : pick(['D’accord, on te laisse te concentrer sur la route.', 'Pas de souci, je ne dis plus rien.']));
}
function sorryReply(per){
  return per.dog ? 'Wouf ! (il remue un peu la queue)' : catOf(per) === 'old' ? 'Bon… je te pardonne, mon trésor. Mais doucement, hein !' : per.kind === 'kid' ? 'D’accord ! Mais plus de fusée, hein !'
    : per.kind === 'bus' ? 'Merci, chauffeur. Doucement, s’il vous plaît.' : per.kind === 'client' ? 'Bon, d’accord, je reste. Mais roule prudemment !' : 'D’accord, je reste. Mais doucement maintenant, promis ?';
}
function calmDown(){ for (const q of R.pax){ q.fear = (q.fear || 0)*.45; q.wantsOut = false; q.leaving = false; q.said = levelOf(q.fear); } }
// un freinage ou un démarrage brusque : un cri, le corps part en avant ou se colle au siège
function jolt(kind, kmh){
  const on = R.pax.filter(q => !q.walking), lim = limitNow(); if (!on.length) return;
  const add = (kind === 'brake' ? .32 : .25)*Math.min(2, kmh/45)*(kmh > lim + 10 ? 1.6 : 1);
  for (const q of on){
    q.fear = Math.min(3, (q.fear || 0) + add*sensOf(q));
    if (!q.p.dog){ if (kind === 'launch' && (q.per.kind === 'kid' || q.per.kind === 'teen') && q.fear < 1.3) q.p.cheer = 1.6; else q.p.brace = kind === 'brake' ? 1.3 : .8; }
  }
  R.scare = {t:R.t, kind, n:0};
  R.nextChat = Math.min(R.nextChat, 10 + Math.random()*8);
  const first = !R.joltSeen?.[kind]; (R.joltSeen ??= {})[kind] = true;
  if (!first && Math.random() > .65) return;
  const sorted = [...on].sort((a, b) => b.fear - a.fear), a = sorted[0];
  say(a.per, lineFrom(JOLT[kind], a.per));
  const b = sorted.find(q => q !== a && !q.p.dog);
  if (b && kind === 'brake' && Math.random() < .5) setTimeout(() => { if (R.pax.includes(b)) say(b.per, pick(['Aaah !', 'Ouille !', 'Oh là là !'])); }, 350);
}
// les passagers penchent quand on freine, quand on accélère et dans les virages (avec un petit rebond)
function leanBodies(dt){
  const f = clampN(-(R.acc || 0)*.022, -.28, .38), l = clampN(-(player.v*(R.yaw || 0))*.02, -.22, .22);
  for (const q of R.pax){
    if (q.walking) continue;
    const lf = q.lf || 0, lfv = q.lfv || 0, ll = q.ll || 0, llv = q.llv || 0;     // (|| 0 : jamais de NaN, sinon le passager disparaît)
    q.lfv = lfv + ((f - lf)*60 - lfv*7.5)*dt; q.lf = lf + q.lfv*dt;
    q.llv = llv + ((l - ll)*60 - llv*7.5)*dt; q.ll = ll + q.llv*dt;
    if (!isFinite(q.lf + q.ll + q.lfv + q.llv)) q.lf = q.ll = q.lfv = q.llv = 0;
    const r = q.seat?.rot || 0, c = Math.cos(r), sn = Math.sin(r), xl = q.ll*c - q.lf*sn, zl = q.ll*sn + q.lf*c;
    if (q.p.dog) q.p.root.rotation.x = clampN(q.lf*.6, -.3, .3);
    else if (q.p.pelvis){ q.p.pelvis.rotation.x = -.1 + clampN(zl, -.3, .4); q.p.pelvis.rotation.z = clampN(-xl, -.25, .25); }
  }
}
function leaveScared(list){
  const names = [];
  list.forEach((q, i) => { q.leaving = true; names.push(q.per.name); setTimeout(() => {
    if (!R.pax.includes(q) || q.walking){ q.leaving = false; return; }
    if (Math.abs(player.v) > 1){ q.leaving = false; return; }            // on est reparti : il descendra au prochain arrêt
    const per = q.per, j = R.job; let line;
    if (per.dog) line = 'Kaï ! (il saute dehors et rentre à la maison en courant)';
    else if (j && j.per === per && j.friend){ line = 'Je préfère finir à pied. La prochaine fois, conduis doucement !'; R.job = null; R.friendAt = R.t + 200; }
    else if (j && j.per === per){ line = pick(['Je descends ici ! Je ne paie pas cette course, tu m’as fait trop peur !', 'Stop, je descends ! Pas de pourboire pour un chauffeur aussi dangereux !']); R.job = null; R.jobAt = R.t + 12; meter('LIBRE', 'CLIENT PARTI', '#ff9500'); }
    else if (per.kind === 'bus') line = fresh(['Je descends ! Je prendrai le prochain bus, vous conduisez trop vite !', 'Au revoir ! Je finis à pied, c’est plus sûr.', ...(i ? ['Moi aussi, je descends ! Plus jamais avec ce chauffeur !'] : [])]);
    else if (isFam(per)) line = per.kind === 'kid' ? 'Je descends ! Tu conduis trop vite, j’ai eu trop peur !' : fresh(['Je descends ! Je rentre à pied, c’est plus sûr.', 'Je descends. Tu me rappelleras quand tu conduiras doucement !', ...(i ? ['Moi aussi, je descends. Tu vas beaucoup trop vite !'] : [])]);
    else line = 'Je descends ici ! Tu conduis trop vite pour moi.';
    if (isFam(per)){ R.family.delete(per.id); R.want.delete(per.id); R.leave.delete(per.id); }
    q.fear = 0; q.wantsOut = false;
    if (R.mode === 'bus' && R.bus && !R.bus.doorsOpen){ busDoors(true); R.scaredDoors = R.t + 3.5; }
    say(per, line); alight(q); refreshPanel(); renderStatus();
  }, 500 + i*900); });
  const low = n => n.replace(/^(Le|La|Un|Une|Ton|Ta) /, m => m.toLowerCase());
  toast(`Trop peur ! ${names.map((n, i) => i ? low(n) : n).join(' et ')} descend${names.length > 1 ? 'ent' : ''}`, 3500);
  if (cool('scaredTip', 120)) setTimeout(() => sys('Tes passagers avaient trop peur. Roule doucement, sans freiner d’un coup, pour qu’ils restent avec toi.'), 600 + list.length*900);
}
function driveFeel(dt){
  const v = Math.abs(player.v), kmh = v*3.6;
  const dv = (player.v - (R.vPrev ?? player.v))/Math.max(dt, 1e-3);
  const dh = Math.atan2(Math.sin(player.h - (R.hPrev ?? player.h)), Math.cos(player.h - (R.hPrev ?? player.h)))/Math.max(dt, 1e-3);
  R.vPrev = player.v; R.hPrev = player.h;
  const k = Math.min(1, dt*12);
  R.acc = (R.acc || 0) + (clampN(dv, -30, 30) - (R.acc || 0))*k;
  R.yaw = (R.yaw || 0) + (clampN(dh, -3, 3) - (R.yaw || 0))*k;
  leanBodies(dt);
  // les portes du bus, ouvertes pour quelqu'un qui avait peur, se referment
  if (R.scaredDoors && R.bus?.doorsOpen && R.bus.stage !== 'stop' && (v > 1.2 || (R.t > R.scaredDoors && !R.walkers.length))){ busDoors(false); R.scaredDoors = 0; }
  const on = R.pax.filter(q => !q.walking);
  if (!on.length){ R.brk = R.lau = null; R.stillT = 0; return; }
  const a = R.acc*Math.sign(player.v || 1), sp = state.vehicle || {};
  // freinage d'un coup (en partant d'au moins 40 km/h)
  if (a < -4.5 && kmh > 5){ R.brk ??= {v0:kmh, done:false}; if (!R.brk.done && R.brk.v0 >= 40 && R.brk.v0 - kmh >= 28 && cool('jolt-brake', 12)){ R.brk.done = true; jolt('brake', R.brk.v0); } }
  else if (a > -2) R.brk = null;
  // démarrage trop fort (les bus, camions et tracteurs ne peuvent pas)
  if (a > 3.8 && (sp.accel || 0) >= 5){ R.lau ??= {v0:kmh, t0:R.t, done:false}; if (!R.lau.done && kmh - R.lau.v0 >= 40 && R.t - R.lau.t0 < 3 && cool('jolt-launch', 25)){ R.lau.done = true; jolt('launch', kmh); } }
  else if (a < 1.5) R.lau = null;
  // la vitesse : à 60 dans une rue à 50, la peur monte petit à petit ; beaucoup plus vite encore, elle monte très vite
  const lim = limitNow(), over = kmh - lim, still = v < .5;
  const rate = still ? -.08 : over > 70 ? .8 : over > 40 ? .45 : over > 20 ? .22 : over > 8 ? .1 : over > 3 ? 0 : -.035;
  for (const q of on) q.fear = clampN((q.fear || 0) + (rate > 0 ? rate*sensOf(q) : rate)*dt, 0, 3);
  if (over > 20) R.scare = {t:R.t, kind:'speed', n:0};
  // qui le dit ? un à la fois, chacun son tour (celui qui veut descendre passe en premier)
  if (R.t > (R.fearCool || 0)){
    const cand = [];
    for (const q of on){
      const lv = levelOf(q.fear);
      if (lv < (q.said || 0) && q.fear < FEAR_AT[(q.said || 1) - 1] - .35) q.said = lv;
      if (lv > (q.said || 0) && (over > 3 || lv >= 4) && !(quiet() && lv < 2)) cand.push([q, lv]);
    }
    cand.sort((x, y) => ((y[1] >= 4) - (x[1] >= 4)) || ((x[0] === R.fearLast) - (y[0] === R.fearLast)) || (y[1] - x[1]));
    const [best, bl] = cand[0] || [];
    if (best){
      best.said = bl; R.fearLast = best; R.fearCool = R.t + 4;
      if (bl >= 4){ best.wantsOut = true; best.nagT = R.t + 9; }
      say(best.per, lineFrom(FEAR_TXT[bl], best.per, {lim, v:Math.round(kmh)}));
    }
  }
  // ceux qui veulent descendre le redisent tant qu'on roule… ou changent d'avis si on conduit doucement longtemps
  for (const q of on){
    if (!q.wantsOut || q.leaving) continue;
    if (q.fear < .9){ q.wantsOut = false; q.said = levelOf(q.fear); say(q.per, q.per.dog ? 'Wouf… (il se recouche)' : 'Bon… finalement, ça va mieux. Je reste, mais doucement !'); continue; }
    if (v > 2 && R.t > (q.nagT || 0) && R.t > (R.fearCool || 0)){ q.nagT = R.t + 9; R.fearCool = R.t + 3; say(q.per, lineFrom(NAG, q.per)); }
  }
  // arrêtés : ceux qui avaient trop peur descendent
  R.stillT = still ? (R.stillT || 0) + dt : 0;
  if (R.stillT > .7){ const out = on.filter(q => q.wantsOut && !q.leaving); if (out.length) leaveScared(out); }
}
// après une frayeur, ils en reparlent un moment (l'IA aussi, grâce à la ligne « Conduite »)
function afterTalk(talkers){
  const sc = R.scare; if (!sc || R.t - sc.t > 120 || sc.n >= 3 || R.t - sc.t < 6) return false;
  if (sc.kind === 'speed' && Math.abs(player.v)*3.6 > limitNow() + 8) return false;
  sc.n++; R.nextChat = 14 + Math.random()*10;
  const people = talkers.filter(q => !q.p.dog);
  if (aiActive() && !R.aiBusy){ aiTalk('', pick(people.length ? people : talkers), true); return true; }
  if (people.length >= 2 && Math.random() < .4){
    const [x, y] = [...people].sort(() => Math.random() - .5), [la, lb] = pick(AFTER_PAIRS);
    say(x.per, la); setTimeout(() => { if (R.pax.includes(y)) say(y.per, lb); }, 2400 + la.length*40); return true;
  }
  const q = pick(talkers);
  say(q.per, q.per.dog ? 'Wouf… (il se remet à remuer la queue)' : q.per.kind === 'kid' && Math.random() < .5 ? 'Tout à l’heure, c’était comme dans un manège ! Mais j’ai eu un peu peur.' : fresh(AFTER[sc.kind] || AFTER.speed));
  return true;
}
function driveLine(){
  const kmh = Math.round(Math.abs(player.v)*3.6), lim = limitNow(), on = R.pax.filter(q => !q.walking);
  const parts = [`${kmh} km/h, limite ${lim} km/h${kmh > lim + 8 ? ', beaucoup trop vite' : kmh > lim + 3 ? ', un peu trop vite' : ''}`];
  if (R.scare && R.t - R.scare.t < 90) parts.push(`il y a ${Math.max(1, Math.round(R.t - R.scare.t))} s : ${{brake:'gros coup de frein', launch:'démarrage beaucoup trop fort', speed:'on roulait beaucoup trop vite', bump:'on a cogné quelque chose'}[R.scare.kind]}`);
  const sc = on.filter(q => (q.fear || 0) >= .6).map(q => `${q.per.name} ${q.wantsOut ? 'a très peur et veut descendre' : q.fear >= 1.3 ? 'a peur' : 's’inquiète un peu'}`);
  if (sc.length) parts.push('peur : ' + sc.join(', '));
  if (R.apologyAt && R.t - R.apologyAt < 15) parts.push('le chauffeur vient de s’excuser');
  if (quiet()) parts.push('le chauffeur a demandé le silence');
  return 'Conduite : ' + parts.join(' ; ');
}

/* ---------------- boucle ---------------- */
export function updateRide(dt){
  R.t += dt;
  processFamily();
  for (let k = R.walkers.length - 1; k >= 0; k--){
    const w = R.walkers[k], r = w.p.root;
    if (w.wait > 0){ w.wait -= dt; continue; }
    if (w.dyn) w.to = w.dyn();
    const dx = w.to.x - r.position.x, dz = w.to.z - r.position.z, d = Math.hypot(dx, dz);
    if (d < .3){ w.p.walk = 0; R.walkers.splice(k, 1); w.done?.(); continue; }
    const st = Math.min(d, w.speed*dt); r.position.x += dx/d*st; r.position.z += dz/d*st; r.position.y = player.y; r.rotation.y = Math.atan2(dx, dz);
    w.p.walk = 1; w.p.dog ? animateDog(w.p, dt) : animate(w.p, dt);
    if (w.p.dog){ w.p.root.position.y += Math.abs(Math.sin(R.t*12))*.03; }
  }
  for (const q of R.pax) if (!q.walking) q.p.dog ? animateDog(q.p, dt) : animate(q.p, dt);
  for (const q of R.waiting) q.p.dog ? animateDog(q.p, dt) : animate(q.p, dt);
  if (R.mode === 'taxi') updateTaxi(dt);
  else if (!R.mode) updateFriend(dt);
  if (R.mode === 'bus') updateBus(dt);
  animDoors(dt);
  updateTrip(); driveFeel(dt);
  if ((R.nextChat -= dt) < 0){ R.nextChat = 28 + Math.random()*30; if (Math.abs(player.v) > 2 || (R.scare && R.t - R.scare.t < 120)) chatter(); }
  // balise lumineuse sur l'objectif
  const tg = target();
  if (tg){ beacon().visible = true; beacon().position.set(tg.x, player.y, tg.z); beacon().children[1].scale.setScalar(1 + Math.sin(R.t*3)*.08); }
  else if (beaconM) beaconM.visible = false;
  if ((R.uiT = (R.uiT || 0) - dt) < 0){ R.uiT = .5; renderStatus(); }
}
function target(){
  const j = R.job;
  if (j?.stage === 'pickup') return j.spot.lane;
  if (j?.stage === 'ride') return j.dest;
  if (R.bus?.stop) return R.bus.stop.lane;
  if (R.trip) return R.trip.dest;
  return null;
}
let beaconM = null;
function beacon(){
  if (beaconM) return beaconM;
  beaconM = new THREE.Group();
  const col = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 60, 20, 1, true), new THREE.MeshBasicMaterial({color:'#f2c230', transparent:true, opacity:.16, depthWrite:false, side:THREE.DoubleSide, blending:THREE.AdditiveBlending}));
  col.position.y = 30;
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.2, 2.7, 40), new THREE.MeshBasicMaterial({color:'#f2c230', transparent:true, opacity:.75, depthWrite:false, side:THREE.DoubleSide}));
  ring.rotation.x = -Math.PI/2; ring.position.y = .08;
  beaconM.add(col, ring); scene.add(beaconM); return beaconM;
}
// pour l'écran central et la mini-carte
export function rideNav(){
  const tg = target(); if (!tg) return null;
  const j = R.job, d = Math.hypot(tg.x - player.x, tg.z - player.z);
  let a = Math.atan2(tg.x - player.x, tg.z - player.z) - player.h; a = Math.atan2(Math.sin(a), Math.cos(a));
  const nav = {dist:distTxt(d), bearing:-a};
  if (j?.stage === 'pickup' || j?.stage === 'boarding') Object.assign(nav, {title: j.friend ? 'Quelqu’un te fait signe' : 'Client à prendre', name:j.per.name, sub:j.spot.name || ''});
  else if (j?.stage === 'ride') Object.assign(nav, {title: j.friend ? `On dépose ${j.per.name}` : 'Destination', name:j.dest.name, sub: j.friend ? '' : `Course ${money(j.fare)}`});
  else if (R.bus?.stop) Object.assign(nav, {title:`Ligne ${R.bus.line} · prochain arrêt`, name:R.bus.stop.name, sub:R.bus.stage === 'stop' ? 'Montée des passagers' : ''});
  else if (R.trip) Object.assign(nav, {title:'On va à', name:R.trip.dest.name, sub:''});
  return nav;
}
export function rideMarkers(){
  const m = [], tg = target(); if (tg) m.push({x:tg.x, z:tg.z, color:'#f2c230'});
  for (const q of R.waiting) if (q.bus && !tg) m.push({x:q.p.root.position.x, z:q.p.root.position.z, color:'#6fbf86'});
  return m;
}
export function rideMusic(){ return R.music; }

/* ---------------- changement de véhicule ou de ville ---------------- */
export function rideVehicle(v, newPlace){
  clearPeople(true);
  if (R.job){ R.job = null; R.jobAt = R.t + 3; }
  if (R.mode === 'bus' && state.vehicle.id !== 'bus'){ R.mode = null; R.bus = null; }
  if (R.mode === 'bus') R.bus = {line:R.bus?.line || 1 + Math.floor(Math.random()*30), visited:[], stop:null, retry:R.t + 3};
  if (R.mode === 'taxi' && !seats().length){ R.mode = null; }
  if (newPlace){ R.trip = null; R.offer = null; R.seen.clear(); }
  R.trip = R.trip && !newPlace ? R.trip : null;
  if (R.mode !== 'taxi') meter('LIBRE', '', '#3ad06a');
  refreshPanel(); renderChat();
}
export function rideStop(){ try { speechSynthesis?.cancel(); } catch {} if (rec) rec.stop(); }

/* ---------------- interface : panneau Passagers et discussion ---------------- */
const ICON = {
  close:'<svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  mic:'<svg class="i" viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
  send:'<svg class="i" viewBox="0 0 24 24"><path d="M4 12 20 4l-6 16-3-7-7-1z"/></svg>',
  chat:'<svg class="i" viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z"/></svg>',
  people:'<svg class="i" viewBox="0 0 24 24"><circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.5"/><path d="M15.5 14.2A5 5 0 0 1 21 19"/></svg>',
};
function setMode(m){
  if (R.mode === m){ m = null; }
  if ((R.mode === 'taxi' || R.job?.friend) && R.job){
    const j = R.job, pp = R.pax.find(q => q.per === j.per); R.waiting = R.waiting.filter(q => q.p !== j.p);
    if (!pp) scene.remove(j.p.root);
    else if (pp.walking){ R.walkers = R.walkers.filter(w => w !== pp.walker); scene.remove(pp.p.root); R.pax.splice(R.pax.indexOf(pp), 1); }
    else { say(j.per, 'Bon, je descends ici. Au revoir !'); alight(pp); }
    R.job = null; meter('LIBRE', '', '#3ad06a');
  }
  if (R.mode === 'bus'){ for (const q of R.waiting) scene.remove(q.p.root); R.waiting = []; busDoors(false); R.bus = null; }
  R.mode = m;
  if (m === 'taxi'){ R.jobAt = R.t + .5; toast(state.vehicle.id === 'limo' ? 'Soirée VIP : des stars vont t’appeler' : 'Taxi : la centrale va t’envoyer un client'); }
  if (m === 'bus'){ R.bus = {line:1 + Math.floor(Math.random()*30), visited:[], stop:null, retry:R.t + .5}; toast('Ligne de bus : arrête-toi au point jaune, les portes s’ouvrent toutes seules'); }
  refreshPanel(); renderStatus();
}
export function togglePanel(force){
  const p = $('#ridePanel'), was = !p.hidden, show = force ?? p.hidden; p.hidden = !show; $('#bRide').classList.toggle('on', show);
  // la discussion reste ouverte un moment après le panneau : on peut appeler sa famille à la voix
  R.chatUntil = show ? 1e9 : was ? R.t + 25 : Math.min(R.chatUntil || 0, R.t);
  document.body.classList.toggle('rp-open', show);
  if (show){ unlockVoice(); refreshPanel(); }
  renderChat();
}
function unlockVoice(){ if (R.unlocked || !window.speechSynthesis) return; R.unlocked = true; try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch {} }
function refreshPanel(){
  const fl = $('#famList'); if (!fl) return;
  const n = seats().length;
  fl.innerHTML = FAMILY.map(f => {
    const on = R.family.has(f.id), c = f.dog ? '#b07a3e' : f.look.shirt, h = f.dog ? '#7a5228' : f.look.hair;
    return `<button data-f="${f.id}" class="${on ? 'on' : ''}" ${!on && !n ? 'disabled' : ''}><i style="--c:${c};--h:${h}"></i><span>${f.name}</span></button>`;
  }).join('');
  const sp = state.vehicle || {};
  $('#mTaxi').classList.toggle('on', R.mode === 'taxi'); $('#mBus').classList.toggle('on', R.mode === 'bus');
  $('#mTaxi').disabled = !n || sp.id === 'bus' || sp.id === 'train';
  $('#mBus').disabled = sp.id !== 'bus';
  $('#mTaxi span').textContent = sp.id === 'limo' ? 'Des stars t’attendent pour une soirée VIP' : sp.id === 'bus' || sp.id === 'train' ? 'Prends une voiture dans le menu' : 'Des clients t’attendent au bord de la route';
  $('#mBus span').textContent = sp.id === 'bus' ? 'Arrête-toi aux arrêts, les gens montent et descendent' : 'Choisis le bus dans le menu';
  $('#rpSeats').textContent = n ? `${R.pax.length} sur ${n} places` : 'Pas de place passager';
  $('#rpMoney').textContent = money(R.money);
  $('#rpVoice').checked = R.voiceOn; $('#rpFriends').checked = R.friendsOn;
  const key = !!getKey(); $('#rpAi').checked = R.aiOn; refreshKeys();
  $('#rpAiNote').textContent = key ? (R.aiOn ? 'Claude invente les réponses de tes passagers. Chaque réponse coûte un tout petit peu à l’adulte qui a donné la clé.' : 'Coche la case pour que Claude fasse parler tes passagers.')
    : R.aiOn ? 'Gratuit : la même IA que dans Évasion à l’École invente les réponses. Pas besoin de compte. Sans Internet, les passagers répondent tout seuls.'
    : 'Coche la case pour que l’IA gratuite fasse parler tes passagers.';
  $('#bChat')?.classList.toggle('on', R.chatOn);
}
function renderChat(){
  const box = $('#chat'); if (!box) return;
  const show = R.chatOn && (R.pax.length > 0 || !!R.mode || !!R.job || R.t < (R.chatUntil || 0) || R.t - (R.log.at(-1)?.t ?? -99) < 15);
  box.hidden = !show; document.body.classList.toggle('chatting', show);
  const n = isTouch ? 2 : 4;
  $('#chatLog').innerHTML = R.log.slice(-n).map(m => `<p class="${m.cls || ''}">${m.who ? `<b>${esc(m.who)}</b>` : ''}${esc(m.text)}</p>`).join('') + (R.aiBusy ? `<p class="sys think">${esc(R.aiBusy.name)} réfléchit…</p>` : '') || `<p class="sys">${R.pax.length ? 'Parle à tes passagers : écris ou appuie sur le micro' : 'Dis par exemple « Maman, viens ! » pour inviter quelqu’un'}</p>`;
}
function renderStatus(){
  const s = $('#chatStat'); if (!s) return;
  const nav = rideNav();
  const mode = R.mode === 'taxi' ? (state.vehicle.id === 'limo' ? 'VIP' : 'Taxi') : R.mode === 'bus' ? `Ligne ${R.bus?.line ?? ''}` : R.job?.friend ? 'Un ami' : R.trip ? 'Balade' : R.pax.length ? 'Passagers' : '';
  s.innerHTML = `<b>${mode}</b>${nav ? `<span>${esc(nav.name)} · ${nav.dist}</span>` : `<span>${R.pax.filter(q => !q.walking).length} à bord</span>`}<em>${money(R.money)}</em>`;
  renderChat();
}
const esc = t => String(t).replace(/[&<>"]/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;'}[c]));
/* ---------------- les clés : on colle, on appuie sur Valider, le jeu dit si ça marche ---------------- */
const KEYUI = {
  polli:{inp:'#rpPolli', ok:'#rpPolliOk', del:'#rpPolliDel', note:'#rpPolliNote', get:getPolliKey, set:setPolliKey, test:testPolliKey, msg:{
    ok:'Ta clé marche ! Elle est enregistrée sur cet appareil, et le jeu l’utilise en premier.',
    bad:'Cette clé n’est pas reconnue. Vérifie que tu as bien tout copié, du début (sk_ ou pk_) jusqu’à la fin.',
    empty:'Ta clé est enregistrée, mais tes points gratuits sont épuisés. En attendant, le jeu utilise la clé publique.',
    notext:'Ta clé est enregistrée, mais elle n’a pas le droit d’écrire du texte. Sur enter.pollinations.ai, coche « Text » pour cette clé.',
    busy:'Ta clé est enregistrée. Pollinations est très occupé : réessaie Valider dans un moment.',
    net:'Ta clé est enregistrée, mais je n’ai pas pu la vérifier. Es-tu connecté à Internet ?',
    error:'Ta clé est enregistrée, mais Pollinations a répondu bizarrement. Réessaie plus tard.',
    gone:'Ta clé est effacée de cet appareil. Le jeu utilise la clé publique.',
    dirty:'Appuie sur Valider pour enregistrer cette clé.',
    saved:'Ta clé est enregistrée sur cet appareil.',
    nokey:'Colle d’abord ta clé dans la case, puis appuie sur Valider.'}},
  claude:{inp:'#rpKey', ok:'#rpKeyOk', del:'#rpKeyDel', note:'#rpKeyNote', get:getKey, set:setKey, test:testClaudeKey, msg:{
    ok:'La clé marche. Claude fait parler les passagers ; chaque réponse est facturée à ce compte.',
    bad:'Cette clé est refusée. Vérifie qu’elle est copiée en entier (elle commence par sk-ant-).',
    busy:'Clé enregistrée. Le service est très occupé : réessaie Valider dans un moment.',
    net:'Clé enregistrée, mais je n’ai pas pu la vérifier. Es-tu connecté à Internet ?',
    error:'Clé enregistrée, mais la vérification a échoué. Réessaie plus tard.',
    gone:'La clé Claude est effacée de cet appareil.',
    dirty:'Appuie sur Valider pour enregistrer cette clé.',
    saved:'Clé enregistrée sur cet appareil.',
    nokey:'Colle d’abord la clé dans la case, puis appuie sur Valider.'}},
};
async function validateKey(kind){
  const K = KEYUI[kind], inp = $(K.inp), k = inp.value.replace(/\s+/g, '');
  if (!k){ R.keyCheck[kind] = 'nokey'; refreshPanel(); inp.focus(); return; }
  K.set(k); inp.value = k; R.aiOn = true; try { localStorage.setItem('pt_ai', '1'); } catch {}
  R.keyCheck[kind] = 'checking'; refreshPanel();
  const res = await K.test(k).catch(() => 'net');
  if (inp.value.replace(/\s+/g, '') !== k) return;          // on a changé la clé pendant la vérification
  R.keyCheck[kind] = res; refreshPanel();
  if (res === 'ok') sys(kind === 'polli' ? 'Ta clé Pollinations marche ! Elle est enregistrée sur cet appareil.' : 'La clé Claude marche. Elle est enregistrée sur cet appareil.');
}
function refreshKeys(){
  for (const kind of ['polli', 'claude']){
    const K = KEYUI[kind], has = !!K.get(), st = R.keyCheck[kind] || (has ? (kind === 'polli' && ownKeyBad() ? 'bad' : 'saved') : ''), btn = $(K.ok);
    $(K.del).hidden = !has;
    btn.disabled = st === 'checking' || st === 'ok';
    btn.textContent = st === 'checking' ? 'Vérification…' : st === 'ok' ? 'Validée' : 'Valider';
    btn.classList.toggle('done', st === 'ok');
    $(K.note).textContent = st === 'checking' ? 'Je vérifie ta clé…' : K.msg[st] || '';
  }
}
function buildUI(){
  const hud = $('#hud');
  const b = document.createElement('button'); b.id = 'bRide'; b.setAttribute('aria-label', 'Passagers'); b.innerHTML = ICON.people + '<span>Passagers</span>';
  $('#btns').insertBefore(b, $('#bCam')); b.onclick = () => togglePanel();
  const bc = document.createElement('button'); bc.id = 'bChat'; bc.setAttribute('aria-label', 'Discussion'); bc.innerHTML = ICON.chat + '<span>Discussion</span>';
  $('#btns').insertBefore(bc, $('#bCam')); bc.onclick = () => setChat(!R.chatOn);
  hud.insertAdjacentHTML('beforeend', `
  <div id="ridePanel" class="hp" hidden>
    <div class="rp-h"><b>Passagers</b><span id="rpSeats"></span><button id="rpClose" aria-label="Fermer">${ICON.close}</button></div>
    <div class="rp-t">Ta famille et tes amis</div>
    <div class="rp-fam" id="famList"></div>
    <div class="rp-t">Travailler</div>
    <div class="rp-jobs"><button id="mTaxi"><b>Taxi</b><span></span></button><button id="mBus"><b>Ligne de bus</b><span></span></button></div>
    <div class="rp-f"><span>Tirelire <b id="rpMoney"></b></span><label><input type="checkbox" id="rpFriends"> Amis qui font signe</label><label><input type="checkbox" id="rpVoice"> Voix des passagers</label></div>
    <div class="rp-t">Intelligence artificielle</div>
    <div class="rp-ai">
      <label><input type="checkbox" id="rpAi"> Les passagers réfléchissent vraiment</label>
      <p id="rpAiNote"></p>
      <div class="rp-key"><input id="rpPolli" type="password" autocomplete="off" spellcheck="false" enterkeyhint="done" placeholder="Colle ta clé Pollinations ici"><button id="rpPolliOk" class="ok">Valider</button><button id="rpPolliDel">Effacer</button></div>
      <p id="rpPolliNote"></p>
      <details class="rp-help"><summary>Comment avoir ma clé Pollinations ?</summary>
        <p>C’est gratuit, mais demande à un adulte de t’aider. Sans clé, le jeu marche déjà ; ta clé sert seulement à ce que l’IA réponde plus souvent.</p>
        <ol>
          <li>Va sur <b>enter.pollinations.ai</b> et connecte-toi (avec un compte GitHub ou Google, par exemple).</li>
          <li>Ouvre l’onglet <b>Keys</b>, puis appuie sur <b>Create</b>.</li>
          <li>Laisse <b>Quest balance only</b> coché : la clé utilise seulement tes points gratuits, jamais d’argent.</li>
          <li>Dans <b>Generate</b>, garde seulement <b>Text</b>. Laisse les autres cases vides.</li>
          <li>Appuie sur <b>Create</b>, puis copie la clé (elle commence par sk_ ou pk_).</li>
          <li>Reviens ici, colle-la dans la case juste au-dessus, puis appuie sur <b>Valider</b>. Le jeu vérifie ta clé et te dit si elle marche.</li>
        </ol>
        <p><b>Ta clé est secrète.</b> Ne la donne à personne, ne l’écris pas dans un message. Ici, elle reste seulement sur cet appareil. Si tu l’as montrée à quelqu’un, supprime-la sur enter.pollinations.ai et crées-en une autre.</p>
      </details>
      <details class="rp-help"><summary>Pour les adultes : Claude (payant)</summary>
        <p>Avec une clé API Anthropic (console.anthropic.com), c’est Claude qui fait parler les passagers. Chaque réponse est facturée à ce compte. La clé reste seulement sur cet appareil.</p>
        <div class="rp-key"><input id="rpKey" type="password" autocomplete="off" spellcheck="false" enterkeyhint="done" placeholder="Clé API Anthropic"><button id="rpKeyOk" class="ok">Valider</button><button id="rpKeyDel">Effacer</button></div>
        <p id="rpKeyNote" class="rp-note"></p>
      </details>
    </div>
  </div>
  <div id="chat" class="hp" hidden>
    <div id="chatStat"></div>
    <div id="chatLog"></div>
    <form id="chatForm" autocomplete="off">
      <input id="chatIn" placeholder="Réponds à tes passagers" maxlength="140" enterkeyhint="send">
      <button type="button" id="chatMic" aria-label="Parler au micro">${ICON.mic}</button>
      <button type="submit" id="chatSend" aria-label="Envoyer">${ICON.send}</button>
    </form>
  </div>`);
  $('#rpClose').onclick = () => togglePanel(false);
  $('#famList').onclick = e => { const btn = e.target.closest('button[data-f]'); if (btn){ unlockVoice(); toggleFamily(btn.dataset.f); } };
  $('#mTaxi').onclick = () => { unlockVoice(); setMode('taxi'); };
  $('#mBus').onclick = () => { unlockVoice(); setMode('bus'); };
  $('#rpVoice').onchange = e => { R.voiceOn = e.target.checked; try { localStorage.setItem('pt_voice', R.voiceOn ? '1' : '0'); } catch {} if (!R.voiceOn) speechSynthesis?.cancel(); };
  $('#rpFriends').onchange = e => { R.friendsOn = e.target.checked; try { localStorage.setItem('pt_friends', R.friendsOn ? '1' : '0'); } catch {} if (!R.friendsOn && R.job?.friend && R.job.stage === 'pickup'){ scene.remove(R.job.p.root); R.waiting = R.waiting.filter(q => q.p !== R.job.p); R.job = null; renderStatus(); } };
  $('#rpAi').onchange = e => { R.aiOn = e.target.checked; try { localStorage.setItem('pt_ai', R.aiOn ? '1' : '0'); } catch {} refreshPanel(); if (R.aiOn) sys('Les passagers réfléchissent maintenant avec l’IA.'); };
  for (const kind of ['polli', 'claude']){
    const K = KEYUI[kind], inp = $(K.inp);
    inp.value = K.get();                                   // la clé enregistrée reste visible (en points)
    inp.oninput = () => { const v = inp.value.trim(); R.keyCheck[kind] = !v ? '' : v === K.get() ? (R.keyCheck[kind] === 'dirty' ? '' : R.keyCheck[kind]) : 'dirty'; refreshPanel(); };
    inp.onkeydown = e => { if (e.key === 'Enter'){ e.preventDefault(); validateKey(kind); } };
    $(K.ok).onclick = () => validateKey(kind);
    $(K.del).onclick = () => { K.set(''); inp.value = ''; R.keyCheck[kind] = 'gone'; refreshPanel(); };
  }
  $('#chatForm').onsubmit = e => { e.preventDefault(); unlockVoice(); const i = $('#chatIn'), t = i.value.trim(); if (t){ i.value = ''; playerSays(t); } if (isTouch) i.blur(); };
  $('#chatMic').onclick = () => { unlockVoice(); listen(); };
  if (!SR) $('#chatMic').hidden = true;
  addEventListener('pointerdown', unlockVoice, {once:true});
}
// on peut cacher ou remettre la discussion ; les passagers parlent toujours à voix haute
function setChat(on){
  R.chatOn = on; try { localStorage.setItem('pt_chat', on ? '1' : '0'); } catch {}
  $('#bChat').classList.toggle('on', on); if (on) R.chatUntil = Math.max(R.chatUntil || 0, R.t + 25);
  if (!on && rec) rec.stop();
  toast(on ? 'Discussion affichée' : 'Discussion cachée : les passagers parlent toujours à voix haute');
  renderChat();
}
export function initRide(h){ H = h; buildUI(); refreshPanel(); window.__ride = R;
}
// Entrée ouvre la discussion même quand personne n'est encore à bord
export function focusChat(){ const c = $('#chat'); if (!c || !R.chatOn) return false; if (c.hidden){ R.chatUntil = Math.max(R.chatUntil || 0, R.t + 25); renderChat(); } $('#chatIn').focus(); return true; }
