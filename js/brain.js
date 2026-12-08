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

// history : messages précédents (user/assistant), context : état du jeu, text : ce que vient de dire l'enfant
export async function think(history, context, text){
  if (!getKey()) return thinkLocal(context, text);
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
