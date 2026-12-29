// api/ai-reply.js: action = analyze | batch | validate | models
const B = require('./_ar-brain');
const { readBody, setCors, sendJson, checkAppSecret, handleOptions } = require('./_app-secret');

// Только бесплатные тарифы. Запись модели: "провайдер:модель". Нет ключа провайдера = он пропускается.
const list = (v, d) => (v || d).split(',').map((x) => x.trim()).filter(Boolean);
const STRONG = list(process.env.AI_STRONG, 'groq:openai/gpt-oss-120b,gemini:gemini-3.8-flash');
// Тяжёлая модель медленная: только по кнопке «Переписать» (deep), не в общем прогоне
const DEEP = list(process.env.AI_DEEP, 'openrouter:nvidia/nemotron-3-ultra-550b-a55b:free,groq:openai/gpt-oss-120b,gemini:gemini-3.8-flash');
const MAIN = list(process.env.AI_MAIN, 'gemini:gemini-3.5-flash-lite,gemini:gemini-3.1-flash-lite');
const CRITIC = list(process.env.AI_CRITIC, 'gemini:gemini-3.1-flash-lite,gemini:gemini-3.5-flash-lite');
const PROVIDERS = {
  gemini: { key: 'GEMINI_API_KEY', vision: true },
  groq: { key: 'GROQ_API_KEY', url: 'https://api.groq.com/openai/v1/chat/completions', maxTokens: 3000 },
  openrouter: { key: 'OPENROUTER_API_KEY', url: 'https://openrouter.ai/api/v1/chat/completions', maxTokens: 6000 },
};
const split = (id) => { const i = id.indexOf(':'); return [id.slice(0, i), id.slice(i + 1)]; };
const PHOTO_HOST = /(^|\.)(wbbasket\.ru|wildberries\.ru|wb\.ru|geobasket\.ru)$/i;

async function callGemini(model, { system, parts, schema, thinking }, ms) {
  const generationConfig = { responseMimeType: 'application/json', responseJsonSchema: schema, maxOutputTokens: 8192 };
  if (thinking) generationConfig.thinkingConfig = { thinkingLevel: thinking };
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    signal: AbortSignal.timeout(ms),
    body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }], generationConfig }),
  });
  if (!r.ok) { const e = new Error(`${model}: HTTP ${r.status} ${(await r.text()).slice(0, 300)}`); e.status = r.status; throw e; }
  const c = (await r.json()).candidates?.[0];
  if (c?.finishReason !== 'STOP') throw new Error(`${model}: finishReason ${c?.finishReason}`);
  return JSON.parse(c.content.parts.filter((p) => p.text && !p.thought).map((p) => p.text).join(''));
}

async function callOpenAI(p, model, { system, parts, schema }, ms) {
  const r = await fetch(p.url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env[p.key]}` },
    signal: AbortSignal.timeout(ms),
    body: JSON.stringify({
      model, max_tokens: p.maxTokens, response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: `${system}\n\nВерни только JSON строго по схеме:\n${JSON.stringify(schema)}` },
        { role: 'user', content: parts.map((x) => x.text).filter(Boolean).join('\n') },
      ],
    }),
  });
  if (!r.ok) { const e = new Error(`${model}: HTTP ${r.status} ${(await r.text()).slice(0, 300)}`); e.status = r.status; throw e; }
  const c = (await r.json()).choices?.[0];
  if (c?.finish_reason !== 'stop') throw new Error(`${model}: finish_reason ${c?.finish_reason}`);
  return JSON.parse(c.message.content.replace(/^```(json)?|```$/g, '').trim());
}

function fits(v, s) {
  if (!s) return true;
  if (s.type === 'object') return !!v && typeof v === 'object' && !Array.isArray(v) && (s.required || []).every((k) => k in v && fits(v[k], s.properties[k]));
  if (s.type === 'array') return Array.isArray(v) && v.every((x) => fits(x, s.items));
  if (s.type === 'integer') return Number.isInteger(v);
  return typeof v === s.type && (!s.enum || s.enum.includes(v));
}

async function ask(models, opts, deadline, skip = [], cap = 15000) {
  const limited = []; const errors = []; const hasPhoto = opts.parts.some((x) => x.inlineData);
  for (const id of models) {
    const [prov, model] = split(id); const p = PROVIDERS[prov];
    if (!p || !process.env[p.key] || skip.includes(id) || (hasPhoto && !p.vision)) continue;
    const slow = !MAIN.includes(id) && !CRITIC.includes(id);
    const ms = () => Math.min(slow ? cap : 15000, deadline - (slow ? 16000 : 0) - Date.now());
    if (ms() < 3000) continue;
    try {
      let data;
      if (prov !== 'gemini') data = await callOpenAI(p, model, opts, ms());
      else {
        try { data = await callGemini(model, opts, ms()); }
        catch (e) {
          if (e.status !== 400 || !/thinking/i.test(e.message)) throw e;
          data = await callGemini(model, { ...opts, thinking: null }, Math.max(1000, ms()));
        }
      }
      if (!fits(data, opts.schema)) throw new Error(`${model}: ответ не по схеме`);
      return { model: id, data, limited };
    } catch (e) { errors.push(e.message); if (e.status === 429) limited.push(id); }
  }
  const err = new Error(errors.join(' | ') || 'нет доступной модели');
  err.quota = limited.length > 0 && limited.length === errors.length;
  throw err;
}

async function loadPhotos(links = []) {
  const out = []; let failed = false;
  await Promise.all((links || []).slice(0, 3).map(async (l) => {
    try {
      const u = new URL(l.fullSize || l.miniSize || l);
      if (u.protocol !== 'https:' || !PHOTO_HOST.test(u.hostname)) throw new Error('host');
      const r = await fetch(u, { signal: AbortSignal.timeout(5000), redirect: 'error' });
      const type = (r.headers.get('content-type') || '').split(';')[0];
      const buf = Buffer.from(await r.arrayBuffer());
      if (!r.ok || !/^image\/(jpeg|png|webp)$/.test(type) || buf.length > 5e6) throw new Error('bad image');
      out.push({ inlineData: { mimeType: type, data: buf.toString('base64') } });
    } catch { failed = true; }
  }));
  return { photos: out, failed };
}

async function analyze(body) {
  const { review, facts = {}, knowledge = [], examples, recentOpenings, hint, config, skip = [], models, deep } = body;
  const t0 = Date.now();
  const deadline = Date.now() + 52000;
  const cfg = { ...B.DEFAULT_CONFIG, ...config };
  const { photos, failed } = await loadPhotos(review.photoLinks);
  const tPhoto = Date.now();
  const easy = review.rating === 5 && !review.cons && !photos.length;
  const hard = review.rating <= 3 || !!review.cons || !!hint;
  const { data: a, model, limited } = await ask(models || [...(deep || hint ? DEEP : hard ? STRONG : []), ...MAIN], {
    system: B.SYSTEM_PROMPT, schema: B.ANALYSIS_SCHEMA, thinking: easy || !(deep || hint) ? 'low' : 'medium',
    parts: [{ text: B.buildUserPrompt({ review, facts, knowledge, examples, recentOpenings, hint }) }, ...photos],
  }, deadline, skip, deep || hint ? 25000 : 10000);
  const tModel = Date.now();
  const variants = (a.variants || []).slice(0, 3).map((v) => {
    const reply = B.finalize(v.text, a.lang, review.userName);
    return { strategy: v.strategy, reply, check: B.validateReply(reply, { facts, knowledge, review, maxLen: cfg.maxLen }) };
  });
  if (!variants[a.recommended]?.check.ok) { const i = variants.findIndex((v) => v.check.ok); if (i >= 0) a.recommended = i; }
  const best = variants[a.recommended];
  let critic = null;
  if (best?.check.ok && (a.issues.length || review.rating <= 3)) {
    try {
      critic = (await ask(CRITIC, { system: B.CRITIC_PROMPT, schema: B.CRITIC_SCHEMA, thinking: 'low',
        parts: [{ text: JSON.stringify({ review: { rating: review.rating, text: B.reviewText(review) }, facts, knowledge, issues: a.issues, reply: best.reply }) }] }, deadline, skip)).data;
    } catch (e) { critic = { ok: false, problems: ['контроль недоступен'] }; }
  }
  const { decision, reasons } = B.route({ review, analysis: a, variants, critic, facts, knowledge, photoFailed: failed, config: cfg });
  return { decision, reasons, analysis: a, variants, recommended: a.recommended, model, limited,
    ms: { photos: tPhoto - t0, model: tModel - tPhoto, critic: Date.now() - tModel } };
}

const BATCH_SCHEMA = { type: 'object', required: ['items'], properties: { items: { type: 'array', items: {
  type: 'object', required: ['n', ...B.ANALYSIS_SCHEMA.required], properties: { n: { type: 'integer' }, ...B.ANALYSIS_SCHEMA.properties } } } } };

async function batch({ items = [], knowledge = [], examples, recentOpenings, config, skip = [] }) {
  const cfg = { ...B.DEFAULT_CONFIG, ...config }; const t0 = Date.now();
  const list5 = items.slice(0, 5);
  const text = list5.map(({ review, facts }, n) => `=== ОТЗЫВ n=${n} ===\n` + B.buildUserPrompt({ review, facts, knowledge: [], examples: [], recentOpenings: [] })).join('\n\n');
  const { data, model, limited } = await ask(MAIN, {
    system: B.SYSTEM_PROMPT + '\n\nТебе дают несколько НЕЗАВИСИМЫХ отзывов. Разбери каждый отдельно, верни items с тем же n. Не переноси факты и детали между отзывами. Ответы начинай по-разному.',
    schema: BATCH_SCHEMA, thinking: 'low',
    parts: [{ text: B.buildUserPrompt({ review: {}, facts: {}, knowledge, examples, recentOpenings }).split('</facts>')[1] + '\n\n' + text }],
  }, Date.now() + 40000, skip);
  const results = list5.map(({ review, facts = {} }, n) => {
    const found = (data.items || []).filter((x) => x.n === n); const a = found[0];
    if (found.length !== 1 || !a || (a.issues && a.issues.length) || !a.variants || !a.variants.length) return { id: review.id, redo: true };
    const reply = B.finalize(a.variants[0].text, a.lang, review.userName);
    const variants = [{ strategy: 'thanks', reply, check: B.validateReply(reply, { facts, knowledge, review, maxLen: cfg.maxLen }) }];
    a.recommended = 0;
    const { decision, reasons } = B.route({ review, analysis: a, variants, critic: null, facts, knowledge, config: cfg });
    if (decision === 'choose') return { id: review.id, redo: true, reasons };
    return { id: review.id, decision, reasons, analysis: a, variants, recommended: 0, model };
  });
  return { results, limited, ms: { model: Date.now() - t0 } };
}

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;
  setCors(res);
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'POST only' });
    return;
  }
  if (!checkAppSecret(req, res)) return;
  try {
    const b = readBody(req) || {};
    if (b.action === 'validate') {
      sendJson(res, 200, B.validateReply(b.text, { strictFacts: false }));
      return;
    }
    if (b.action === 'batch') {
      sendJson(res, 200, await batch(b));
      return;
    }
    if (b.action !== 'models' && !b.review?.id) {
      sendJson(res, 400, { error: 'review.id обязателен' });
      return;
    }
    if (b.action === 'models') {
      sendJson(res, 200, [...new Set([...DEEP, ...STRONG, ...MAIN])].filter((id) => process.env[PROVIDERS[split(id)[0]]?.key]));
      return;
    }
    if (b.models && !b.models.every((m) => [...DEEP, ...STRONG, ...MAIN].includes(m))) {
      sendJson(res, 400, { error: 'модель не из списка' });
      return;
    }
    sendJson(res, 200, await analyze(b));
  } catch (e) {
    if (e.quota) {
      sendJson(res, 429, { error: 'QUOTA', message: 'Бесплатный лимит исчерпан' });
      return;
    }
    sendJson(res, 502, { error: String(e.message || e) });
  }
};
module.exports.config = { maxDuration: 60 };
