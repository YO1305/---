/**
 * Vercel: чтение карточек WB Content API.
 * POST /api/wb-cards  header x-app-secret
 * body: { cursor?: { updatedAt, nmID }, limit?: 100 }
 * Токен только из env WB_CONTENT_TOKEN.
 */
const { readBody, setCors, sendJson, checkAppSecret, handleOptions, mapUpstreamStatus } = require('./_app-secret');

const WB_BASE = 'https://content-api.wildberries.ru';
const BRAND_CARE_TEMP = 40;

function charMap(card) {
  const out = {};
  const list = card.characteristics || [];
  (Array.isArray(list) ? list : []).forEach((ch) => {
    const name = String(ch.name || ch.Name || '').trim();
    if (!name) return;
    const val = ch.value != null ? ch.value : ch.values;
    out[name] = Array.isArray(val) ? val.join(', ') : val;
  });
  return out;
}

function pickChar(chars, names) {
  const keys = Object.keys(chars);
  for (const want of names) {
    const hit = keys.find((k) => k.toLowerCase() === want.toLowerCase());
    if (hit && chars[hit] != null && String(chars[hit]).trim() !== '') return chars[hit];
  }
  for (const want of names) {
    const hit = keys.find((k) => k.toLowerCase().includes(want.toLowerCase()));
    if (hit && chars[hit] != null && String(chars[hit]).trim() !== '') return chars[hit];
  }
  return null;
}

function parseTemp(v) {
  if (v == null || v === '') return null;
  const m = String(v).match(/(\d{2})/);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 20 && n <= 95 ? n : null;
}

function parseGsm(v) {
  if (v == null || v === '') return null;
  const m = String(v).match(/(\d{2,4})/);
  return m ? Number(m[1]) : null;
}

function mapCard(card) {
  const chars = charMap(card);
  const nmId = Number(card.nmID || card.nmId || card.nm_id || 0) || null;
  const careRaw = pickChar(chars, ['температура стирки', 'макс. температура стирки', 'температура', 'уход']);
  const careMaxTempC = parseTemp(careRaw);
  const densityRaw = pickChar(chars, ['плотность', 'г/м', 'gsm']);
  const fabric = pickChar(chars, ['ткань', 'тип ткани', 'материал']);
  const composition = pickChar(chars, ['состав', 'состав ткани']);
  const setContents = pickChar(chars, ['комплектация', 'состав комплекта']);
  const sizes = pickChar(chars, ['размер', 'размерный ряд']);
  const bleachRaw = pickChar(chars, ['отбелива', 'отбелен']);
  let bleached = null;
  if (bleachRaw != null) {
    const s = String(bleachRaw).toLowerCase();
    if (/неотбел|без отбел|эко/.test(s)) bleached = false;
    else if (/отбел|да|yes/.test(s)) bleached = true;
  }
  const conflicts = [];
  if (careMaxTempC != null && careMaxTempC !== BRAND_CARE_TEMP) {
    conflicts.push(`температура в карточке WB ${careMaxTempC}° отличается от правила бренда ${BRAND_CARE_TEMP}°`);
  }
  return {
    nmId,
    vendorCode: card.vendorCode || card.vendor_code || '',
    title: card.title || card.name || '',
    category: card.subjectName || card.object || '',
    fabric,
    composition,
    densityGsm: parseGsm(densityRaw),
    setContents,
    sizes,
    careMaxTempC,
    bleached,
    characteristics: chars,
    conflicts,
    rawUpdatedAt: card.updatedAt || null
  };
}

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;
  setCors(res);
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'POST only' });
    return;
  }
  if (!checkAppSecret(req, res)) return;

  const token = String(process.env.WB_CONTENT_TOKEN || '').trim();
  if (!token) {
    sendJson(res, 503, {
      error: 'WB_CONTENT_TOKEN не задан на сервере. Добавьте токен WB категории «Контент» в Vercel.'
    });
    return;
  }

  const body = readBody(req) || {};
  const limit = Math.min(100, Math.max(1, Number(body.limit) || 100));
  const cursor = { limit };
  if (body.cursor && body.cursor.updatedAt) cursor.updatedAt = body.cursor.updatedAt;
  if (body.cursor && body.cursor.nmID != null) cursor.nmID = Number(body.cursor.nmID);

  try {
    const upstream = await fetch(`${WB_BASE}/content/v2/get/cards/list`, {
      method: 'POST',
      headers: {
        Authorization: token,
        Accept: 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        settings: {
          cursor,
          filter: { withPhoto: -1 }
        }
      })
    });
    const text = await upstream.text();
    if (!upstream.ok) {
      sendJson(res, upstream.status, mapUpstreamStatus(upstream.status, text));
      return;
    }
    let json = {};
    try { json = text ? JSON.parse(text) : {}; } catch { json = {}; }
    const cards = json.cards || json.data?.cards || [];
    const next = json.cursor || json.data?.cursor || {};
    sendJson(res, 200, {
      cards: (Array.isArray(cards) ? cards : []).map(mapCard),
      cursor: {
        updatedAt: next.updatedAt || null,
        nmID: next.nmID ?? null,
        total: next.total ?? cards.length
      }
    });
  } catch (err) {
    sendJson(res, 502, { error: 'Не удалось связаться с WB Content API.', detail: String(err?.message || err) });
  }
};
module.exports.config = { maxDuration: 60 };
