// Passagers « IA » : Claude fait parler les passagers, avec la clé API d'un adulte gardée uniquement dans ce navigateur
let client = null, clientKey = '', SDK = null;
const MODEL = 'claude-opus-5-5';

export const SYSTEM = `Tu fais parler les passagers d'un jeu de conduite pour enfants. L'enfant est le chauffeur : il conduit une voiture, un taxi, un bus, un camion ou un autre véhicule dans une vraie ville, et il parle à ses passagers par écrit ou au micro.

Comment répondre :
- En français simple, comme on parle à un enfant de 5 à 10 ans. Une ou deux phrases courtes, 25 mots au maximum, parce que la réponse est lue à voix haute.
- Joue le passager choisi avec sa personnalité : Maman, Papa, Mamie, Papi, les frères et sœurs, le copain, des amis, des clients de taxi, des stars dans la limousine, des voyageurs du bus. Le chien ne dit que « Ouaf » ou « Wouf », avec une petite action entre parenthèses.
- Sois chaleureux, curieux et drôle. Rebondis sur ce que l'enfant vient de dire, pose parfois une petite question, raconte une blague ou une devinette si on te le demande, parle de ce qu'on voit dans la ville.
- Pas d'emoji, pas de liste, pas de mise en forme : seulement la phrase dite par le passager.
- Rien d'effrayant, de violent ou d'inapproprié pour un enfant. Ne demande jamais d'adresse, d'école, de numéro de téléphone, de photo ni d'information privée : seulement le prénom, l'âge et ce que l'enfant aime.
- Si l'enfant semble triste, a peur ou parle d'un vrai danger, réponds avec douceur et propose d'en parler à un adulte de confiance.
- Tu peux rappeler gentiment la prudence sur la route (ceinture, feux rouges, piétons), sans faire la leçon à chaque fois.
- La ligne « Conduite » dit comment l'enfant conduit. S'il roule trop vite, freine d'un coup ou démarre trop fort, les passagers ont peur : ils le disent avec leurs mots, lui demandent de ralentir, et en reparlent un peu après (« Tu as vu ce coup de frein ? »). Un passager qui « veut descendre » le redit tant que le véhicule roule. S'il s'excuse ou conduit doucement, ils se calment et peuvent le féliciter. Si le chauffeur a demandé le silence, réponds en très peu de mots.

Les champs de ta réponse :
- speaker : le nom exact d'un passager de la liste « À bord ». Choisis celui à qui l'enfant parle ; sinon celui qui a parlé en dernier ou celui qui a le plus de raisons de répondre.
- text : ce que dit ce passager.
- place : si le passager propose d'aller quelque part, le nom exact d'un lieu de la liste « Lieux proches ». Sinon une chaîne vide. Ne propose un lieu que de temps en temps, quand ça tombe bien.
- remember : ce que l'enfant vient d'apprendre sur lui-même dans son dernier message (prénom, âge, couleur, animal, plat ou métier préféré). Liste vide s'il n'a rien dit de nouveau.

Quand le message commence par « (silence) », personne n'a parlé depuis un moment : fais dire spontanément une petite phrase à un passager, sur la balade, la ville, la météo ou ce qu'il sait de l'enfant.`;

const FORMAT = {
  type: 'json_schema',
  schema: {
    type: 'object', additionalProperties: false, required: ['speaker', 'text', 'place', 'remember'],
    properties: {
      speaker: {type: 'string'},
      text: {type: 'string'},
      place: {type: 'string'},
      remember: {type: 'array', items: {type: 'object', additionalProperties: false, required: ['key', 'value'],
        properties: {key: {type: 'string', enum: ['prenom', 'age', 'couleur', 'animal', 'plat', 'metier']}, value: {type: 'string'}}}},
    },
  },
};

export function getKey(){ try { return localStorage.getItem('pt_aikey') || ''; } catch { return ''; } }
export function setKey(k){ try { k ? localStorage.setItem('pt_aikey', k) : localStorage.removeItem('pt_aikey'); } catch {} client = null; }

async function getClient(){
  const key = getKey(); if (!key) throw Object.assign(new Error('pas de clé'), {code:'nokey'});
  if (client && clientKey === key) return client;
  SDK = SDK || (await import('./anthropic-sdk.js')).default;
  // la clé appartient à la personne qui joue et ne quitte ce navigateur que vers l'API d'Anthropic
  client = new SDK({apiKey:key, dangerouslyAllowBrowser:true, maxRetries:1, timeout:30000}); clientKey = key;
  return client;
}

// IA gratuite intégrée au navigateur (Chrome sur ordinateur) : rien à payer, elle tourne sur l'appareil
let local = null, localState = null;
export async function localAvailable(){
  if (localState) return localState;
  try { if (!('LanguageModel' in self)) return localState = 'no';
    const a = await LanguageModel.availability({expectedInputs:[{type:'text', languages:['fr']}], expectedOutputs:[{type:'text', languages:['fr']}]});
    return localState = a === 'unavailable' ? 'no' : 'yes';
  } catch { return localState = 'no'; }
}
async function thinkLocal(context, text){
  if (!local) local = await LanguageModel.create({initialPrompts:[{role:'system', content:SYSTEM}],
    expectedInputs:[{type:'text', languages:['fr']}], expectedOutputs:[{type:'text', languages:['fr']}]});
  let raw;
  try { raw = await local.prompt(`${context}\n\n${text}`, {responseConstraint:FORMAT.schema}); }
  catch (e){ try { local.destroy(); } catch {} local = null; throw Object.assign(new Error(e.message), {code:'local'}); }
  return {...JSON.parse(raw), raw};
}

// IA gratuite en ligne, la même que dans « Évasion à l'École » : Pollinations, sans compte et sans payer
const POLLI_KEY = 'pk_uMaNAAMMHCy7KTLD'; // clé PUBLIQUE (pk_), faite pour être dans une page web
const GEN = 'https://gen.pollinations.ai/v1/chat/completions', MODELS = ['openai', 'openai-fast', 'mistral', 'gemini-fast'];
// la clé Pollinations de la personne qui joue (facultative) : gardée seulement dans ce navigateur
export function getPolliKey(){ try { return localStorage.getItem('pt_pollikey') || ''; } catch { return ''; } }
export function setPolliKey(k){ try { k ? localStorage.setItem('pt_pollikey', k) : localStorage.removeItem('pt_pollikey'); } catch {} NET.bad = {}; NET.ownBad = false; NET.ep = 0; NET.model = null; NET.until = 0; }
const endpoints = () => [
  ...(getPolliKey() && !NET.ownBad ? [{url:GEN, key:getPolliKey(), own:true, models:MODELS}] : []),
  {url:GEN, key:POLLI_KEY, models:MODELS},
  {url:'https://text.pollinations.ai/openai', key:'', models:['openai']},
];
const BAD = /api key|apikey|pollinations|\bgrant\b|not allowed|unauthori[sz]ed|forbidden|rate.?limit|too many requests|\berror\b|https?:\/\/|<html|queue full/i;
const NET = {chain:Promise.resolve(), last:0, ep:0, model:null, until:0, bad:{}};
export const ownKeyBad = () => !!NET.ownBad;
export const freeState = () => NET.ok ? 'on' : Date.now() < NET.until ? 'wait' : 'test';
function parseOut(txt){
  let o = null; try { o = JSON.parse(txt); } catch { const m = String(txt).match(/\{[\s\S]*\}/); if (m) try { o = JSON.parse(m[0]); } catch {} }
  if (!o || typeof o.text !== 'string' || !o.text.trim() || BAD.test(o.text)) return null;
  return {speaker:String(o.speaker || ''), text:o.text.replace(/\*+/g, ''), place:String(o.place || ''), remember:Array.isArray(o.remember) ? o.remember : [], raw:JSON.stringify(o)};
}
const JSON_RULE = '\n\nRéponds UNIQUEMENT avec un objet JSON, sans rien autour : {"speaker": "...", "text": "...", "place": "", "remember": [{"key": "prenom", "value": "..."}]}. Les clés possibles de remember : prenom, age, couleur, animal, plat, metier.';
async function polli(messages){
  if (Date.now() < NET.until) return null;
  const ref = location.origin.startsWith('http') ? location.origin : 'petit-train';
  const POLLI = endpoints();
  for (let k = 0, tries = 0; k < POLLI.length && tries < 5; k++){
    const i = (NET.ep + k) % POLLI.length, E = POLLI[i];
    const models = E.models.filter(m => !NET.bad[E.key + m]); if (NET.model && models.includes(NET.model)) models.unshift(...models.splice(models.indexOf(NET.model), 1));
    for (const model of models){
      if (tries++ >= 5) break;
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 12000);
      try {
        const r = await fetch(E.url + (E.key ? '' : '?referrer=' + encodeURIComponent(ref)), {method:'POST', signal:ctl.signal,
          headers:{'Content-Type':'application/json', ...(E.key ? {Authorization:'Bearer ' + E.key} : {})},
          body:JSON.stringify({model, referrer:ref, temperature:.9, seed:Math.floor(Math.random()*1e9), messages})});
        clearTimeout(timer);
        const raw = await r.text(); let d = null; try { d = JSON.parse(raw); } catch {}
        const txt = d?.choices?.[0]?.message?.content?.trim() || '';
        if (r.status === 429){ NET.until = Date.now() + 6000; return null; }
        if (E.key && (r.status === 401 || r.status === 403 || r.status === 402 || /not allowed|forbidden|invalid|balance/i.test(raw))){
          NET.bad[E.key + model] = true; if (E.own && (r.status === 401 || MODELS.every(m => NET.bad[E.key + m]))){ NET.ownBad = true; NET.ep = 0; tries = 0; break; } continue; }
        if (!r.ok || !txt) break;
        const out = parseOut(txt); if (!out) continue;
        NET.ep = i; NET.model = model; NET.ok = true; return out;
      } catch { clearTimeout(timer); break; }
    }
  }
  NET.ok = false; NET.until = Date.now() + 8000; return null;
}
function thinkFree(history, context, text){
  // un appel à la fois, au moins 1,3 s d'écart, pour ne pas se faire bloquer
  const run = async () => {
    const gap = 1300 - (Date.now() - NET.last); if (gap > 0) await new Promise(z => setTimeout(z, gap));
    try { return await polli([{role:'system', content:SYSTEM + JSON_RULE}, ...history, {role:'user', content:`${context}\n\n${text}`}]); }
    finally { NET.last = Date.now(); }
  };
  const p = NET.chain.then(run, run); NET.chain = p.catch(() => {}); return p;
}

// bouton « Valider » : on vérifie la clé avec une toute petite question (quelques mots seulement)
export async function testPolliKey(key){
  for (const model of MODELS){
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 12000);
    try {
      const r = await fetch(GEN, {method:'POST', signal:ctl.signal, headers:{'Content-Type':'application/json', Authorization:'Bearer ' + key},
        body:JSON.stringify({model, max_tokens:5, messages:[{role:'user', content:'Réponds juste : ok'}]})});
      clearTimeout(timer);
      if (r.ok){ NET.ownBad = false; return 'ok'; }
      if (r.status === 401){ NET.ownBad = true; return 'bad'; }
      if (r.status === 402){ NET.ownBad = true; return 'empty'; }
      if (r.status === 429) return 'busy';
      if (r.status === 403) continue; // ce modèle n'est pas autorisé pour cette clé : on essaie le suivant
      return 'error';
    } catch { clearTimeout(timer); return 'net'; }
  }
  NET.ownBad = true; return 'notext';
}
// pour Claude, on demande juste la liste des modèles : ça vérifie la clé sans rien coûter
export async function testClaudeKey(key){
  SDK = SDK || (await import('./anthropic-sdk.js')).default;
  const c = new SDK({apiKey:key, dangerouslyAllowBrowser:true, maxRetries:0, timeout:15000});
  try { await c.models.list({limit:1}); return 'ok'; }
  catch (e){
    if (e instanceof SDK.AuthenticationError || e instanceof SDK.PermissionDeniedError) return 'bad';
    if (e instanceof SDK.RateLimitError) return 'busy';
    if (e instanceof SDK.APIConnectionError) return 'net';
    return 'error';
  }
}

// history : messages précédents (user/assistant), context : état du jeu, text : ce que vient de dire l'enfant
export async function think(history, context, text){
  if (!getKey()){
    const out = await thinkFree(history, context, text); if (out) return out;
    if (await localAvailable() === 'yes') return thinkLocal(context, text);
    throw Object.assign(new Error('IA gratuite indisponible'), {code:'free'});
  }
  const c = await getClient();
  const messages = [...history, {role:'user', content:`${context}\n\n${text}`}];
  let res;
  try {
    res = await c.beta.messages.create({
      model:MODEL, max_tokens:2000,
      betas:['server-side-fallback-2026-07-01'], fallbacks:'default',
      output_config:{effort:'low', format:FORMAT},
      cache_control:{type:'ephemeral'},
      system:SYSTEM, messages,
    });
  } catch (e){
    const code = e instanceof SDK.AuthenticationError ? 'auth' : e instanceof SDK.PermissionDeniedError ? 'auth'
      : e instanceof SDK.RateLimitError ? 'rate' : e instanceof SDK.BadRequestError ? 'bad'
      : e instanceof SDK.APIConnectionError ? 'net' : e instanceof SDK.APIError ? 'api' : 'net';
    throw Object.assign(new Error(e.message), {code});
  }
  if (res.stop_reason === 'refusal') throw Object.assign(new Error('refus'), {code:'refusal'});
  const block = res.content.find(b => b.type === 'text');
  if (!block) throw Object.assign(new Error('réponse vide'), {code:'empty'});
  const out = JSON.parse(block.text);
  return {...out, raw:block.text};
}
