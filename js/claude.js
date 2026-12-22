// Claude (Anthropic API), opt-in: reads the RangeX shot numbers off a picture of the screen, and writes a coach's read of
// a swing session from its measurements, key frames and ball numbers. Uses the official SDK (vendored in lib/anthropic,
// loaded only when used) straight from the browser with the owner's own API key, which lives only in IndexedDB (kv
// `claude`), never in backups. Only what is passed here is sent: one still of the screen, or a session's numbers and
// a few small key frames. Never the swing video.

export const MODEL = 'claude-opus-5-6';
// $ per million tokens, input / output (Claude Opus 5.6), for the running cost shown in settings
export const PRICE = { in: 4, out: 20 };

let sdk = null, client = null, clientKey = '';
async function getClient(apiKey) {
  if (!apiKey) throw new Error('No Claude API key: add one in Data & settings.');
  if (client && clientKey === apiKey) return client;
  sdk ||= await import('../lib/anthropic/anthropic-sdk.mjs');
  // The key is the owner's own, kept on their own phone, and the app has no server: browser access is the point.
  client = new sdk.Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2, timeout: 120000 });
  clientKey = apiKey;
  return client;
}

export const looksLikeKey = k => /^sk-ant-[A-Za-z0-9_-]{20,}$/.test(String(k || '').trim());

// A plain message for the screen from an SDK error.
export function errorText(e) {
  const s = e?.status;
  if (s === 401) return 'Claude refused the API key (check it in Data & settings).';
  if (s === 403) return 'This API key isn\'t allowed to use Claude (check the key\'s workspace and permissions).';
  if (s === 429) return 'Claude is rate limited right now; try again in a minute.';
  if (s === 400 && /credit|balance|billing/i.test(e?.message || '')) return 'Your Anthropic account is out of credit.';
  if (s >= 500) return 'Claude is having trouble right now; try again later.';
  if (e?.name === 'APIConnectionError' || /fetch|network/i.test(e?.message || '')) return 'Couldn\'t reach Claude (no connection?).';
  return String(e?.message || e);
}

// One request with structured output. Returns { data, usage, model }. Throws with a plain message.
async function ask(apiKey, { system, content, schema, effort, maxTokens = 8000 }) {
  const c = await getClient(apiKey);
  let lastStop = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    let r;
    try {
      r = await c.beta.messages.create({
        model: MODEL, max_tokens: maxTokens,
        betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default', // a policy decline is re-run on a fallback model
        system,
        output_config: { effort, format: { type: 'json_schema', schema } },
        messages: [{ role: 'user', content }],
      });
    } catch (e) { const err = new Error(errorText(e)); err.status = e?.status; throw err; }
    lastStop = r.stop_reason;
    if (r.stop_reason === 'schema_enforcement_failed') continue; // billed, but discard; resending can succeed
    if (r.stop_reason === 'refusal') throw new Error('Claude declined to read this.');
    if (r.stop_reason === 'max_tokens') throw new Error('Claude\'s answer was cut off.');
    const text = r.content.filter(b => b.type === 'text').map(b => b.text).join('');
    let data; try { data = JSON.parse(text); } catch { continue; }
    return { data, usage: { in: r.usage?.input_tokens || 0, out: r.usage?.output_tokens || 0 }, model: r.model };
  }
  throw new Error(`Claude's answer couldn't be used (${lastStop || 'unreadable'}).`);
}

// A canvas, image or video frame -> base64 JPEG, longest side at most `max` px (Claude downsizes anything larger).
export function toJpeg(src, max = 1568, q = 0.88) {
  const w = src.videoWidth || src.naturalWidth || src.width, h = src.videoHeight || src.naturalHeight || src.height;
  const s = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/jpeg', q); c.width = c.height = 0;
  return url.slice(url.indexOf(',') + 1);
}
// base64 or a data: URL (the app's key frames are JPEG data URLs) -> an image block
const image = src => { const m = /^data:(image\/[a-z]+);base64,/.exec(src); return { type: 'image', source: { type: 'base64', media_type: m ? m[1] : 'image/jpeg', data: m ? src.slice(m[0].length) : String(src) } }; };

// ---------------- the RangeX shot screen ----------------
export const SCREEN_KEYS = ['height', 'carry', 'total', 'clubSpeed', 'launch', 'attack', 'spin', 'ballSpeed', 'smash', 'path', 'face', 'launchDir', 'sideSpin', 'faceToPath'];
const LABELS = { height: 'HEIGHT', carry: 'CARRY', total: 'TOTAL', clubSpeed: 'CLUB SPEED', launch: 'LAUNCH ANG.', attack: 'ATTACK ANG.', spin: 'BACK SPIN', ballSpeed: 'BALL SPEED',
  smash: 'SMASH FAC.', path: 'CLUB PATH', face: 'FACE ANG.', launchDir: 'LAUNCH DIR.', sideSpin: 'SIDE SPIN', faceToPath: 'FACE TO PATH' };
export const SCREEN_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['is_shot_screen', 'club_text', 'distance_unit', 'values', 'unclear'],
  properties: {
    is_shot_screen: { type: 'boolean', description: 'true only if the picture shows a RangeX (or similar launch monitor) shot data panel with numbers' },
    club_text: { type: 'string', description: 'the club name exactly as shown on the screen, e.g. "Wedge 56 (S)", "Iron 7", "Driver"; empty if not visible' },
    distance_unit: { type: 'string', enum: ['m', 'yd', 'unknown'] },
    values: { type: 'object', additionalProperties: false, required: SCREEN_KEYS,
      properties: Object.fromEntries(SCREEN_KEYS.map(k => [k, { type: ['number', 'null'], description: LABELS[k] }])) },
    unclear: { type: 'array', items: { type: 'string', enum: SCREEN_KEYS }, description: 'fields whose digits you could not read with certainty' },
  },
};
const SCREEN_SYSTEM = `You read numbers off photos of a golf simulator's shot screen (RangeX). The "Shot Data" panel is a grid of orange labels with white values under each: ${SCREEN_KEYS.map(k => LABELS[k]).join(', ')}. The club in use is shown in small text near the top left (e.g. "Wedge 56 (S)").
Rules:
- Copy each value exactly as displayed, keeping its decimals. Give null for a field that is not shown.
- Direction values (CLUB PATH, FACE ANG., LAUNCH DIR., SIDE SPIN, FACE TO PATH) show L or R: L is negative, R is positive (e.g. "2.3 L" -> -2.3, "1.0 R" -> 1.0). A value with no letter, such as 0.0, is 0.
- ATTACK ANG. can be negative (shown with a minus sign).
- Distances: report distance_unit from the unit shown (m or yd); if no unit is visible, "unknown".
- If any digit is uncertain (glare, blur, angle), still give your best reading but list that field in unclear. Never guess a value you cannot see at all; use null.
- If the picture is not a shot data screen, set is_shot_screen false and every value null.`;

// Read one picture of the screen. Returns { screen, clubText, unit, values: {key: number|null}, unclear: [keys], usage, model }.
export async function readScreen(apiKey, b64jpeg) {
  const { data, usage, model } = await ask(apiKey, { system: SCREEN_SYSTEM, schema: SCREEN_SCHEMA, effort: 'low', maxTokens: 4000,
    content: [image(b64jpeg), { type: 'text', text: 'Read the shot data and the club from this screen.' }] });
  const values = {};
  for (const k of SCREEN_KEYS) { const v = data.values?.[k]; values[k] = Number.isFinite(v) ? v : null; }
  return { screen: !!data.is_shot_screen, clubText: String(data.club_text || ''), unit: data.distance_unit, values, unclear: (data.unclear || []).filter(k => SCREEN_KEYS.includes(k)), usage, model };
}

// ---------------- a coach's read of one swing ----------------
export const COACH_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['headline', 'what_happened', 'top_fix', 'also', 'agree_with_app', 'caveats'],
  properties: {
    headline: { type: 'string', description: 'one plain sentence: the main thing to change, or that the swing is sound' },
    what_happened: { type: 'string', description: '2-4 sentences linking what the body did to what the ball did, citing the numbers' },
    top_fix: { type: 'object', additionalProperties: false, required: ['title', 'why', 'feel', 'drill', 'reps', 'check'],
      properties: { title: { type: 'string' }, why: { type: 'string' }, feel: { type: 'string' }, drill: { type: 'string' }, reps: { type: 'string' }, check: { type: 'string', description: 'how to verify on the next session, ideally with a RangeX number or a frame to look at' } } },
    also: { type: 'array', items: { type: 'string' }, description: 'up to 3 short secondary notes, most important first' },
    agree_with_app: { type: 'string', description: 'one or two sentences: do you agree with the app\'s #1 fault, and if not, why' },
    caveats: { type: 'string', description: 'what one phone camera or these frames cannot show; empty if nothing important' },
  },
};
const COACH_SYSTEM = `You are a PGA Tour-level golf coach reviewing one swing for a golfer working toward a scratch handicap. You get the app's measurements from body tracking on a phone video (2D estimates: distances in torso lengths, about 50 cm each; angles from one camera), the faults it flagged, key frames (address, top, impact, finish; a dashed hand path when present), and, when it was hit on the RangeX simulator, the measured ball and club numbers.
How to coach:
- Treat the ball and club numbers as measured truth; treat body numbers as estimates and say so when it matters.
- Find the one change that would most improve the ball flight. Tie cause to effect with the numbers (e.g. path, face to path, attack, smash, start line).
- Be specific: one feel in the golfer's own body, one drill with reps, and a checkpoint they can verify next session. No generic tips.
- Look at the frames yourself; if they contradict the app's measurements, say which you trust and why.
- Don't invent numbers that aren't given. Keep it short and plain; distances in the golfer's units.`;

// payload: { text: the session described in words and numbers, frames: [{ label, b64 }] }. Returns { coach, usage, model }.
export async function coachSwing(apiKey, { text, frames = [] }) {
  const content = [];
  for (const f of frames.slice(0, 10)) { content.push({ type: 'text', text: f.label }); content.push(image(f.b64)); }
  content.push({ type: 'text', text });
  const { data, usage, model } = await ask(apiKey, { system: COACH_SYSTEM, schema: COACH_SCHEMA, effort: 'medium', maxTokens: 16000, content });
  return { coach: data, usage, model };
}

// A tiny request to check the key works (costs a fraction of a cent).
export async function ping(apiKey) {
  const { usage } = await ask(apiKey, { system: 'Answer with ok true.', effort: 'low', maxTokens: 2000, content: [{ type: 'text', text: 'Check.' }],
    schema: { type: 'object', additionalProperties: false, required: ['ok'], properties: { ok: { type: 'boolean' } } } });
  return usage;
}

export const costOf = u =>((u?.in || 0) * PRICE.in + (u?.out || 0) * PRICE.out) / 1e6;
