/**
 * Раздел «Автоответ» на отзывы Wildberries. v2.
 * Ключи WB/Gemini только на сервере. testMode по умолчанию включён.
 */
(function () {
  'use strict';

  const SECRET_KEY = 'yo_autoreply_secret';
  const DOC_INBOX = 'autoreply_inbox';
  const DOC_TEMPLATES = 'autoreply_templates';
  const DOC_STOPWORDS = 'autoreply_stopwords';
  const DOC_CONFIG = 'autoreply_config';
  const DOC_KNOWLEDGE = 'autoreply_knowledge';
  const COL_ITEMS = 'autoreply_items';
  const COL_PRODUCTS = 'autoreply_products';
  const COL_EXAMPLES = 'autoreply_examples';
  const MAX_BATCH = 100;
  const WB_GAP_MS = 1100;
  const WB_RETRY = 3;
  const ANALYZE_GAP_MS = 6500;
  const SIGN_RU = 'Команда BAHMAL HOME';

  const DEFAULT_STOP_WORDS = [
    'брак', 'бракован', 'дыр', 'порван', 'разошл', 'шов', 'швы', 'нитк', 'торчат', 'линя', 'полинял', 'выцвет',
    'сел', 'села', 'усадк', 'садит', 'размер', 'маленьк', 'большой', 'не подош', 'не соответ', 'не тот', 'не та',
    'другой цвет', 'цвет не', 'пятн', 'грязн', 'запах', 'воня', 'катышк', 'скатал', 'тонк', 'просвечива',
    'кривой', 'кривая', 'вернул', 'возврат', 'верну', 'обман', 'подделк', 'не пришл', 'не доставл', 'пустая',
    'некомплект', 'не хватает', 'нет наволоч',
    'yirtiq', 'sifatsiz', 'kichik', 'katta', 'rangi', 'hidi', 'qaytar', 'nuqson'
  ];

  const DEFAULT_TEMPLATES = {
    5: [
      'Благодарим Вас за высокую оценку. Рады, что выбрали BAHMAL HOME. Пусть дома будет уютно.',
      'Спасибо за пять звёзд. Приятно знать, что покупка Вас порадовала.',
      'Спасибо за доверие и высокую оценку. Рады быть частью Вашего дома.'
    ],
    4: [
      'Спасибо за хорошую оценку. Рады, что в целом покупка Вам понравилась.',
      'Благодарим Вас за оценку. Продолжаем работать над качеством каждой детали.',
      'Спасибо, что выбрали BAHMAL HOME и оценили покупку.'
    ],
    3: [
      'Спасибо за оценку. Жаль, что покупка понравилась Вам не полностью. Будем работать над качеством.',
      'Благодарим за честную оценку. Нам есть над чем работать, и мы это учтём.',
      'Спасибо, что оценили покупку. Нам важно, чтобы текстиль радовал полностью.'
    ],
    1: [
      'Жаль, что покупка Вас разочаровала. Если с товаром что-то не так, заявку на возврат можно оформить в личном кабинете Wildberries.',
      'Нам жаль, что товар не оправдал ожиданий. Если Вы заметили недостаток, возврат можно оформить в личном кабинете Wildberries.',
      'Спасибо за честную оценку. Жаль, что покупка не подошла. Заявку на возврат можно оформить в личном кабинете Wildberries.'
    ]
  };

  const DEFAULT_KNOWLEDGE = [
    { id: 'shrink_hot', topic: 'shrinkage', approved: true, when: 'Покупатель сам написал температуру выше 40 градусов', say: 'При высокой температуре хлопковое волокно сильно сжимается, поэтому изделие садится. Рекомендуем стирку до 40 градусов.', dont: 'Не упрекать. Не обещать, что размер вернётся.' },
    { id: 'shrink_ok', topic: 'shrinkage', approved: true, when: 'Стирал при 40 градусах и ниже, а изделие село', say: 'Так быть не должно. Признать проблему, извиниться, возврат через личный кабинет. cause = product_defect.', dont: 'Не объяснять уходом.' },
    { id: 'shrink_unknown', topic: 'shrinkage', approved: true, when: 'Село, но температура не указана', say: 'Посочувствовать, сказать о рекомендации до 40 градусов как о справке, указать возврат. cause = unknown.', dont: 'Не утверждать, что стирали горячей водой.' },
    { id: 'cotton_specks', topic: 'specks', approved: false, fabrics: 'только эко/неотбелённый хлопок', when: 'Мелкие тёмные или бежевые точки на неотбелённом хлопке', say: 'Это частицы хлопковой коробочки, признак неотбелённого натурального хлопка. На прочность не влияют.', dont: 'Не применять к отбелённой и набивной ткани: там точки это возможный брак.' },
    { id: 'wrinkles', topic: 'wrinkles', approved: false, when: 'Мнётся изделие из 100% хлопка', say: 'Натуральный хлопок мнётся сильнее тканей с синтетикой. Помогает не пересушивать и гладить слегка влажным.', dont: 'Не говорить, что не мнётся.' },
    { id: 'stiff_new', topic: 'stiff', approved: false, when: 'Новая ткань жёсткая, ещё не стирали', say: 'После первых стирок хлопок обычно становится мягче.', dont: 'Не обещать, если уже стирали несколько раз.' },
    { id: 'smell_new', topic: 'smell', approved: false, when: 'Лёгкий запах новой ткани, до стирки', say: 'Рекомендуем выстирать до первого использования и просушить на воздухе.', dont: 'Резкий, химический запах или запах плесени: needs_human.' },
    { id: 'color_hot', topic: 'color_bleed', approved: false, when: 'Покупатель сам написал про стирку выше 40 градусов, отбеливатель или стирку с вещами другого цвета', say: 'Для цветного хлопка: до 40 градусов, без отбеливателя, отдельно от вещей другого цвета.', dont: 'Если стирали правильно, это product_defect.' },
    { id: 'color_screen', topic: 'color_mismatch', approved: false, when: 'Оттенок немного отличается от фото', say: 'Оттенок на экране может немного отличаться из-за настроек экрана и освещения.', dont: 'Пришёл совсем другой цвет или рисунок: order_mistake.' },
    { id: 'thin_fabric', topic: 'thin', approved: false, when: 'Кажется тонким', say: 'Назвать ткань и плотность из facts, объяснить, что она лёгкая и дышит.', dont: 'Нет плотности в facts: добавить в missing_facts.' },
    { id: 'threads_trim', topic: 'threads', approved: false, when: 'Одна-две незакреплённые нитки, шов цел', say: 'Признать недочёт отделки. Нитку можно аккуратно срезать, шов это не ослабит.', dont: 'Шов расходится: topic seam, product_defect.' }
  ];

  const STRATEGY_LABEL = { expert: 'Как специалист', care: 'Извиниться и помочь', short: 'Коротко', thanks: 'Благодарность' };

  let _busy = false;
  let _cache = [];
  let _unanswered = null;
  let _tab = 'pending';
  let _filterRating = '';
  let _filterDateFrom = '';
  let _filterDateTo = '';
  let _stopWords = DEFAULT_STOP_WORDS.slice();
  let _templates = JSON.parse(JSON.stringify(DEFAULT_TEMPLATES));
  let _storedTemplates = null;
  let _testMode = true;
  let _knowledge = DEFAULT_KNOWLEDGE.map((x) => Object.assign({}, x));
  let _passports = {};
  let _examples = [];
  let _inbox = null;
  let _skipUntil = {};
  let _limitedStreak = {};
  let _runSkip = [];
  let _stopPressed = false;
  let _wbSendQueue = [];
  let _wbSending = false;
  let _renderTimer = 0;
  let _holdRender = false;
  let _localSaveTimer = 0;

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function getSecret() {
    try {
      return String(localStorage.getItem(SECRET_KEY) || '').trim();
    } catch {
      return '';
    }
  }

  function setSecret(v) {
    localStorage.setItem(SECRET_KEY, String(v || '').trim());
  }

  function dbRef() {
    return typeof db !== 'undefined' ? db : window.db;
  }

  function combinedReviewText(fb) {
    return [fb.text, fb.pros, fb.cons, ...(fb.bables || [])].map((x) => String(x || '')).join(' \n ');
  }

  function isBlankReview(fb) {
    return !String(fb.text || '').trim()
      && !String(fb.pros || '').trim()
      && !String(fb.cons || '').trim()
      && !(fb.bables && fb.bables.length)
      && !(fb.photoLinks && fb.photoLinks.length);
  }

  function isPendingRow(r) {
    if (!r) return false;
    if (r.status === 'pending') return true;
    if (r.sentToWb === false && r.status === 'answered') return true;
    return r.status === 'answered' && String(r.error || '') === 'test';
  }

  function isSentRow(r) {
    return r && (r.status === 'answered' || r.status === 'rejected') && !isPendingRow(r);
  }

  function isChooseRow(r) {
    return r && (r.status === 'choose' || r.status === 'manual');
  }

  function complaintReason(fb) {
    const v = fb && (fb.supplierFeedbackValuation ?? fb.supplier_feedback_valuation);
    if (v == null || v === '' || v === false) return 0;
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }

  /** Жалоба продавца на отзыв / снят с публикации — не отвечаем. */
  function isComplainedOrUnpublished(fb) {
    if (!fb) return false;
    if (complaintReason(fb) > 0) return true;
    const st = String(fb.wbState || fb.state || '').toLowerCase();
    if (st && /archive|hidden|delete|unpublish|снят|скрыт|удален/.test(st)) return true;
    return false;
  }

  function hasDraft(stored) {
    if (!stored) return false;
    return stored.status === 'pending' || stored.status === 'choose' || stored.status === 'answered' || isPendingRow(stored);
  }

  function readFiltersFromDom() {
    _filterRating = String(document.getElementById('arFilterRating')?.value || '');
    _filterDateFrom = String(document.getElementById('arFilterFrom')?.value || '');
    _filterDateTo = String(document.getElementById('arFilterTo')?.value || '');
  }

  function dateToUnix(dateStr, endOfDay) {
    if (!dateStr) return '';
    const iso = endOfDay ? `${dateStr}T23:59:59` : `${dateStr}T00:00:00`;
    const ms = Date.parse(iso);
    return Number.isFinite(ms) ? String(Math.floor(ms / 1000)) : '';
  }

  function dateKey(value) {
    if (!value) return '';
    if (typeof value === 'object' && typeof value.toDate === 'function') {
      try {
        return value.toDate().toISOString().slice(0, 10);
      } catch {
        return '';
      }
    }
    const s = String(value);
    const iso = s.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
    const ru = s.match(/^(\d{2})\.(\d{2})\.(\d{4})/);
    if (ru) return `${ru[3]}-${ru[2]}-${ru[1]}`;
    const ms = Date.parse(s);
    return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : '';
  }

  function matchesFilters(fb, rating, from, to) {
    if (rating && Number(fb.rating) !== Number(rating)) return false;
    const d = dateKey(fb.createdDate || fb.answeredAt);
    if (from && d && d < from) return false;
    if (to && d && d > to) return false;
    return true;
  }

  function matchStopWords(text, words) {
    const hay = String(text || '').toLowerCase();
    if (!hay.trim()) return [];
    const list = Array.isArray(words) && words.length ? words : DEFAULT_STOP_WORDS;
    return list.filter((w) => {
      const stem = String(w || '').trim().toLowerCase();
      return stem && hay.includes(stem);
    });
  }

  function highlightStops(text) {
    const raw = String(text || '');
    if (!raw) return '<span class="muted">только оценка</span>';
    let html = esc(raw);
    matchStopWords(raw, _stopWords).forEach((w) => {
      const re = new RegExp('(' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi');
      html = html.replace(re, '<mark class="ar-stop">$1</mark>');
    });
    return html;
  }

  function pickTemplate(templates, rating) {
    const key = Number(rating) <= 2 ? 1 : Number(rating) >= 5 ? 5 : Number(rating);
    const arr = (templates && templates[key]) || DEFAULT_TEMPLATES[key] || DEFAULT_TEMPLATES[5];
    if (!arr || !arr.length) return DEFAULT_TEMPLATES[5][0];
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function withSign(text) {
    const t = String(text || '').trim();
    if (/команда bahmal home|bahmal home jamoasi|bahmal home жамоаси|bahmal home team/i.test(t.split('\n').pop() || '')) return t;
    return `${t}\n${SIGN_RU}`;
  }

  function findProductByNmId(nmId) {
    const id = String(nmId || '').trim();
    if (!id || typeof readProductsSafe !== 'function') return null;
    return readProductsSafe().find((p) => {
      const c = p?.calc || {};
      const keys = [p.wbSku, p.wb_nmid, p.wb_nm_id, p.nmid, c.mpWbNmid];
      return keys.some((v) => String(v || '').trim() === id);
    }) || null;
  }

  function wbCardUrl(nmId) {
    const id = String(nmId || '').trim();
    return id ? `https://www.wildberries.ru/catalog/${encodeURIComponent(id)}/detail.aspx` : '';
  }

  function photoList(raw) {
    const src = raw.photoLinks || raw.photos || raw.photo || [];
    if (!Array.isArray(src)) return [];
    return src.map((p) => {
      if (typeof p === 'string') return { fullSize: p, miniSize: p };
      return { fullSize: p.fullSize || p.full_size || p.url || '', miniSize: p.miniSize || p.mini_size || p.preview || p.fullSize || '' };
    }).filter((p) => p.fullSize || p.miniSize);
  }

  function normalizeFeedback(raw) {
    const details = raw.productDetails || {};
    const bables = raw.bables || raw.tags || [];
    return {
      id: String(raw.id || ''),
      nmId: String(details.nmId || raw.nmId || ''),
      productName: String(details.productName || raw.productName || ''),
      rating: Number(raw.productValuation ?? raw.rating ?? 0) || 0,
      text: String(raw.text || ''),
      pros: String(raw.pros || ''),
      cons: String(raw.cons || ''),
      userName: String(raw.userName || raw.userNameDisplay || ''),
      createdDate: raw.createdDate || raw.createdDt || '',
      answered: !!(raw.answer && (raw.answer.text || raw.isAnswered || raw.answer.state)),
      answerState: raw.answer ? String(raw.answer.state || raw.answer.status || '') : '',
      answerText: raw.answer ? String(raw.answer.text || '') : '',
      bables: Array.isArray(bables) ? bables.map(String) : [],
      photoLinks: photoList(raw),
      matchingSize: String(raw.matchingSize || raw.sizeMatch || ''),
      color: String(details.color || raw.color || ''),
      orderStatus: String(raw.orderStatus || raw.status || ''),
      wbState: String(raw.state || ''),
      supplierFeedbackValuation: Number(raw.supplierFeedbackValuation || 0) || 0,
      isAbleSupplierFeedbackValuation: raw.isAbleSupplierFeedbackValuation,
      parentFeedbackId: String(raw.parentFeedbackId || ''),
      childFeedbackId: String(raw.childFeedbackId || '')
    };
  }

  async function apiJson(url, options) {
    const secret = getSecret();
    if (!secret) throw new Error('Укажите пароль автоответа в настройках раздела.');
    const headers = Object.assign(
      { Accept: 'application/json', 'Content-Type': 'application/json', 'x-app-secret': secret },
      options?.headers || {}
    );
    const res = await fetch(url, Object.assign({}, options, { headers }));
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = { error: text.slice(0, 200) };
    }
    if (!res.ok) {
      const err = new Error(json?.message || json?.error || `HTTP ${res.status}`);
      err.status = res.status;
      err.body = json;
      throw err;
    }
    return json;
  }

  async function wbGet(path, query) {
    const qs = new URLSearchParams(Object.assign({ path }, query || {}));
    return apiJson(`/api/wb-proxy?${qs.toString()}`);
  }

  async function wbAnswer(id, text) {
    return apiJson('/api/wb-proxy?path=api/v1/feedbacks/answer', {
      method: 'POST',
      body: JSON.stringify({ id, text })
    });
  }

  async function wbAnswerWithRetry(id, text) {
    let last = null;
    for (let i = 0; i < WB_RETRY; i += 1) {
      try {
        return await wbAnswer(id, text);
      } catch (e) {
        last = e;
        if (e.status !== 429) throw e;
        await sleep(2000 * (i + 1));
      }
    }
    throw last;
  }

  function settingsDoc(id) {
    return dbRef().collection('system').doc(id);
  }

  function isPermissionError(err) {
    const m = String(err?.code || err?.message || err);
    return /permission-denied|insufficient permissions|Missing or insufficient/i.test(m);
  }

  function friendlyError(err) {
    if (isPermissionError(err)) {
      return 'Не удалось сохранить черновик в Firestore. Обновите страницу и попробуйте ещё раз.';
    }
    return err?.message || String(err);
  }

  function safeFbKey(id) {
    return String(id || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 700);
  }

  function sanitizePayload(obj) {
    if (obj == null) return null;
    if (obj instanceof Date) return obj.toISOString();
    if (typeof obj === 'object' && typeof obj.toDate === 'function') {
      try {
        return obj.toDate().toISOString();
      } catch {
        return String(obj);
      }
    }
    if (Array.isArray(obj)) return obj.map(sanitizePayload).filter((x) => x !== undefined);
    if (typeof obj !== 'object') return obj;
    const out = {};
    Object.keys(obj).forEach((k) => {
      const v = obj[k];
      if (v === undefined) return;
      out[k] = typeof v === 'object' && v !== null ? sanitizePayload(v) : v;
    });
    return out;
  }

  function readLocalInbox() {
    try {
      const parsed = JSON.parse(localStorage.getItem('yo_ar_inbox') || '{}');
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  function slimRow(row) {
    if (!row || typeof row !== 'object') return row;
    const out = {};
    Object.keys(row).forEach((k) => {
      if (k === 'aiReply') return;
      out[k] = row[k];
    });
    if (Array.isArray(out.variants)) {
      out.variants = out.variants.map((v) => ({
        strategy: v.strategy,
        reply: v.reply,
        check: v.check ? { ok: !!v.check.ok, errors: v.check.errors || [] } : v.check
      }));
    }
    return out;
  }

  function writeLocalInbox() {
    if (_localSaveTimer) clearTimeout(_localSaveTimer);
    _localSaveTimer = setTimeout(() => {
      try {
        const slim = {};
        Object.keys(_inbox || {}).forEach((k) => { slim[k] = slimRow(_inbox[k]); });
        localStorage.setItem('yo_ar_inbox', JSON.stringify(slim));
      } catch (_) { /* quota */ }
    }, 400);
  }

  async function migrateInboxIfNeeded() {
    if (!dbRef()) return;
    try {
      const flag = localStorage.getItem('yo_ar_migrated_v2');
      const snap = await settingsDoc(DOC_INBOX).get();
      const items = snap.exists && snap.data()?.items && typeof snap.data().items === 'object' ? snap.data().items : {};
      const keys = Object.keys(items);
      if (!keys.length) {
        localStorage.setItem('yo_ar_migrated_v2', '1');
        return;
      }
      const col = dbRef().collection(COL_ITEMS);
      const existing = await col.limit(5).get();
      if (flag === '1' && !existing.empty) return;
      let copied = 0;
      for (const k of keys) {
        const row = items[k];
        const id = safeFbKey(row?.id || k);
        if (!id) continue;
        const doc = col.doc(id);
        const has = await doc.get();
        if (has.exists) continue;
        await doc.set(sanitizePayload(Object.assign({ id }, row)), { merge: true });
        copied += 1;
      }
      console.log('autoreply migrate inbox', { source: keys.length, copied });
      localStorage.setItem('yo_ar_migrated_v2', '1');
    } catch (e) {
      console.warn('autoreply migrate', e);
    }
  }

  async function loadInboxMap() {
    const local = readLocalInbox();
    let remote = {};
    try {
      await migrateInboxIfNeeded();
      const snap = await dbRef().collection(COL_ITEMS).get();
      snap.forEach((d) => {
        remote[d.id] = Object.assign({ id: d.id }, d.data() || {});
      });
    } catch (e) {
      console.warn('autoreply items remote', e);
      try {
        const snap = await settingsDoc(DOC_INBOX).get();
        const data = snap.exists ? snap.data() || {} : {};
        if (data.items && typeof data.items === 'object' && !Array.isArray(data.items)) remote = data.items;
      } catch (e2) {
        console.warn('autoreply inbox fallback', e2);
      }
    }
    _inbox = Object.assign({}, remote, local, _inbox && typeof _inbox === 'object' ? _inbox : {});
    writeLocalInbox();
    return _inbox;
  }

  async function loadPassports() {
    _passports = {};
    if (!dbRef()) return;
    try {
      const snap = await dbRef().collection(COL_PRODUCTS).get();
      snap.forEach((d) => {
        _passports[d.id] = d.data() || {};
      });
    } catch (e) {
      console.warn('autoreply products', e);
    }
  }

  async function loadExamples() {
    _examples = [];
    if (!dbRef()) return;
    try {
      const snap = await dbRef().collection(COL_EXAMPLES).limit(80).get();
      snap.forEach((d) => _examples.push(Object.assign({ id: d.id }, d.data() || {})));
    } catch (e) {
      console.warn('autoreply examples', e);
    }
  }

  async function loadSettings() {
    try {
      const [tSnap, sSnap, cSnap, kSnap] = await Promise.all([
        settingsDoc(DOC_TEMPLATES).get(),
        settingsDoc(DOC_STOPWORDS).get(),
        settingsDoc(DOC_CONFIG).get(),
        settingsDoc(DOC_KNOWLEDGE).get()
      ]);
      if (tSnap.exists) {
        const data = tSnap.data() || {};
        _storedTemplates = {
          5: Array.isArray(data[5]) ? data[5] : [],
          4: Array.isArray(data[4]) ? data[4] : [],
          3: Array.isArray(data[3]) ? data[3] : [],
          1: Array.isArray(data[1]) ? data[1] : []
        };
        _templates = {
          5: _storedTemplates[5].length ? _storedTemplates[5] : DEFAULT_TEMPLATES[5],
          4: _storedTemplates[4].length ? _storedTemplates[4] : DEFAULT_TEMPLATES[4],
          3: _storedTemplates[3].length ? _storedTemplates[3] : DEFAULT_TEMPLATES[3],
          1: _storedTemplates[1].length ? _storedTemplates[1] : DEFAULT_TEMPLATES[1]
        };
      } else {
        _storedTemplates = null;
        _templates = JSON.parse(JSON.stringify(DEFAULT_TEMPLATES));
      }
      if (sSnap.exists && Array.isArray(sSnap.data()?.words) && sSnap.data().words.length) {
        _stopWords = sSnap.data().words.map(String);
      } else {
        _stopWords = DEFAULT_STOP_WORDS.slice();
      }
      if (cSnap.exists && typeof cSnap.data()?.testMode === 'boolean') {
        _testMode = cSnap.data().testMode;
      } else {
        _testMode = true;
      }
      if (kSnap.exists && Array.isArray(kSnap.data()?.items) && kSnap.data().items.length) {
        _knowledge = kSnap.data().items;
      } else {
        _knowledge = DEFAULT_KNOWLEDGE.map((x) => Object.assign({}, x));
        try {
          await settingsDoc(DOC_KNOWLEDGE).set({ items: _knowledge }, { merge: true });
        } catch (_) { /* first write may fail until rules deploy */ }
      }
    } catch (e) {
      console.warn('autoreply settings', e);
    }
    await Promise.all([loadPassports(), loadExamples()]);
  }

  async function saveTemplates(next) {
    _templates = next;
    _storedTemplates = next;
    await settingsDoc(DOC_TEMPLATES).set({ 5: next[5], 4: next[4], 3: next[3], 1: next[1] }, { merge: true });
  }

  async function saveStopWords(words) {
    _stopWords = words;
    await settingsDoc(DOC_STOPWORDS).set({ words }, { merge: true });
  }

  async function saveTestMode(on) {
    _testMode = !!on;
    await settingsDoc(DOC_CONFIG).set({ testMode: _testMode }, { merge: true });
  }

  async function saveKnowledge(items) {
    _knowledge = items;
    await settingsDoc(DOC_KNOWLEDGE).set({ items }, { merge: true });
  }

  async function getStored(id) {
    if (!id) return null;
    if (!_inbox) {
      try {
        await loadInboxMap();
      } catch {
        _inbox = _inbox || {};
      }
    }
    const row = _inbox[safeFbKey(id)];
    return row ? Object.assign({ id: row.id || id }, row) : null;
  }

  function findCacheRow(id) {
    const sid = String(id || '');
    return _cache.find((r) => String(r.id) === sid) || null;
  }

  function applyCachePayload(payload) {
    const sid = String(payload.id || '');
    const ix = _cache.findIndex((r) => String(r.id) === sid);
    if (ix >= 0) _cache[ix] = Object.assign({}, _cache[ix], payload);
    else _cache.push(payload);
  }

  async function upsertFeedback(doc) {
    const id = String(doc.id || '').trim();
    if (!id) return;
    const key = safeFbKey(id);
    const prev = (_inbox && _inbox[key]) || findCacheRow(id) || {};
    const payload = sanitizePayload(slimRow(Object.assign({ id, _kind: 'wb_feedback' }, prev, doc)));
    if (!_inbox) _inbox = {};
    _inbox[key] = payload;
    applyCachePayload(payload);
    writeLocalInbox();
    if (!dbRef()) return payload;
    try {
      await dbRef().collection(COL_ITEMS).doc(key).set(payload, { merge: true });
    } catch (e) {
      console.warn('autoreply item write', e);
      const patch = {};
      patch['items.' + key] = payload;
      try {
        await settingsDoc(DOC_INBOX).update(patch);
      } catch (e2) {
        await settingsDoc(DOC_INBOX).set(patch, { merge: true });
      }
    }
    return payload;
  }

  function rowsFromInbox() {
    return Object.keys(_inbox || {}).map((k) => {
      const row = _inbox[k] || {};
      return Object.assign({ id: row.id || k }, row);
    });
  }

  async function loadFeedbacksFromDb() {
    const keep = Array.isArray(_cache) ? _cache.slice() : [];
    try {
      await loadInboxMap();
    } catch (e) {
      console.warn('autoreply inbox', e);
      _inbox = _inbox || {};
    }
    const byId = new Map();
    keep.forEach((r) => { if (r && r.id) byId.set(String(r.id), r); });
    rowsFromInbox().forEach((r) => {
      if (r && r.id) byId.set(String(r.id), Object.assign({}, byId.get(String(r.id)) || {}, r));
    });
    _cache = Array.from(byId.values());
    _cache.sort((a, b) => String(b.createdDate || '').localeCompare(String(a.createdDate || '')));
  }

  function compactFacts(facts) {
    if (!facts || typeof facts !== 'object') return {};
    const out = {};
    Object.keys(facts).forEach((k) => {
      if (k === 'override' || k === 'characteristics' || k === 'rawUpdatedAt') return;
      const v = facts[k];
      if (v == null || v === '') return;
      if (Array.isArray(v) && !v.length) return;
      out[k] = v;
    });
    return out;
  }

  function buildFacts(nmId) {
    const id = String(nmId || '').trim();
    const passport = _passports[id] || {};
    const yo = findProductByNmId(id);
    const fromYo = yo ? {
      article1c: String(yo.article1c || yo.name || '').trim() || null,
      category: String(yo.category || '').trim() || null,
      design: String(yo.design || yo.calc?.productDesign || '').trim() || null,
      fabric: String(yo.fabric || yo.calc?.fabric || '').trim() || null,
      composition: String(yo.composition || yo.calc?.composition || '').trim() || null
    } : {};
    const merged = Object.assign({}, fromYo, passport, passport.override || {}, { nmId: id ? Number(id) || id : null });
    return compactFacts(merged);
  }

  function recentOpenings() {
    return _cache
      .filter(isSentRow)
      .sort((a, b) => String(b.answeredAt || '').localeCompare(String(a.answeredAt || '')))
      .slice(0, 15)
      .map((r) => String(r.reply || '').split('\n')[0].slice(0, 80))
      .filter(Boolean);
  }

  function pickExamples(fb) {
    const langHint = /[ўқғҳ]/i.test(combinedReviewText(fb)) ? 'uz_cyrl'
      : /[а-яё]/i.test(combinedReviewText(fb)) ? 'ru'
        : /[a-z]/i.test(combinedReviewText(fb)) ? 'uz_latn' : 'ru';
    const same = _examples.filter((e) => String(e.lang || '') === langHint);
    const pool = (same.length ? same : _examples).slice(0, 4);
    return pool.map((e) => ({ topic: e.topic, lang: e.lang, rating: e.rating, review: e.review, reply: e.reply }));
  }

  function currentSkip() {
    const now = Date.now();
    const skip = _runSkip.slice();
    Object.keys(_skipUntil).forEach((id) => {
      if (_skipUntil[id] > now) skip.push(id);
    });
    return [...new Set(skip)];
  }

  function noteLimited(ids) {
    (ids || []).forEach((id) => {
      _skipUntil[id] = Date.now() + 60000;
      _limitedStreak[id] = (_limitedStreak[id] || 0) + 1;
      if (_limitedStreak[id] >= 3 && !_runSkip.includes(id)) _runSkip.push(id);
    });
  }

  async function call(body) {
    try {
      return await apiJson('/api/ai-reply', { method: 'POST', body: JSON.stringify(body) });
    } catch (e) {
      if (e.status === 429 || e.body?.error === 'QUOTA') {
        const err = new Error(e.body?.message || e.message || 'QUOTA');
        err.code = 'QUOTA';
        err.status = 429;
        err.body = e.body;
        throw err;
      }
      throw e;
    }
  }

  async function aiAnalyze(payload) {
    return call(Object.assign({ action: 'analyze' }, payload));
  }

  async function runQueue(reviews, { call: callFn, factsOf, shared, onDone, onError, onStop, isStopped = () => false,
    workers = 4, perMinute = 10, windowMs = 60000 }) {
    const isEasy = (r) => r.rating >= 4 && !(r.cons || '').trim() && !r.photoLinks?.length && String(r.text || '').length < 600;
    const easy = reviews.filter(isEasy);
    const jobs = reviews.filter((r) => !isEasy(r)).map((r) => [r]);
    const packs = [];
    for (let i = 0; i < easy.length; i += 5) packs.push(easy.slice(i, i + 5));
    jobs.unshift(...packs);
    const starts = []; const limits = {}; const until = {}; let stop = false; let active = 0;

    async function slot() {
      for (;;) {
        if (stop || isStopped()) return;
        const now = Date.now();
        while (starts.length && now - starts[0] >= windowMs) starts.shift();
        if (starts.length < perMinute) { starts.push(now); return; }
        await sleep(Math.min(200, windowMs - (now - starts[0]) + 5));
      }
    }
    const skip = () => Object.keys(until).filter((m) => until[m] > Date.now());
    const note = (limited = []) => (limited || []).forEach((m) => {
      limits[m] = (limits[m] || 0) + 1;
      until[m] = limits[m] >= 3 ? Infinity : Date.now() + windowMs;
    });

    async function worker() {
      for (;;) {
        if (stop || isStopped()) return;
        const job = jobs.shift();
        if (!job) { if (!active) return; await sleep(windowMs / 300); continue; }
        active += 1;
        try {
          await slot();
          if (stop || isStopped()) { jobs.unshift(job); return; }
          if (job.length > 1) {
            const out = await callFn({ action: 'batch', items: job.map((review) => ({ review, facts: factsOf(review) })), ...shared, skip: skip() });
            note(out.limited);
            console.log('autoreply batch', { model: out.model, ms: out.ms, n: job.length });
            for (const r of job) {
              const res = (out.results || []).find((x) => x.id === r.id);
              if (!res || res.redo) jobs.push([r]);
              else await onDone(r, res);
            }
          } else {
            const out = await callFn({ action: 'analyze', review: job[0], facts: factsOf(job[0]), ...shared, skip: skip() });
            note(out.limited);
            console.log('autoreply ai', { id: job[0].id, model: out.model, ms: out.ms });
            await onDone(job[0], out);
          }
        } catch (e) {
          if (e.code === 'QUOTA') {
            jobs.push(job); limits.all = (limits.all || 0) + 1;
            if (limits.all > workers) { stop = true; onStop?.('Бесплатный лимит на сегодня закончился'); }
            else await sleep(windowMs);
          } else if (job.length > 1) job.forEach((r) => jobs.push([r]));
          else onError(job[0], e);
        } finally { active -= 1; }
        await sleep(0);
      }
    }
    await Promise.all(Array.from({ length: workers }, worker));
  }

  async function aiValidate(text) {
    return apiJson('/api/ai-reply', {
      method: 'POST',
      body: JSON.stringify({ action: 'validate', text })
    });
  }

  async function fetchFeedbackById(id) {
    try {
      const json = await wbGet('api/v1/feedback', { id: String(id) });
      const raw = json?.data || json?.feedback || json;
      return normalizeFeedback(raw);
    } catch (e) {
      console.warn('autoreply get feedback', e);
      return null;
    }
  }

  function fieldsFromOut(out) {
    const a = out.analysis || {};
    return {
      variants: out.variants || [],
      recommended: out.recommended,
      reasons: out.reasons || [],
      issues: a.issues || [],
      summaryRu: a.summary_ru || '',
      confidence: a.confidence,
      model: out.model || '',
      lang: a.lang || '',
      sentiment: a.sentiment || '',
      source: 'ai'
    };
  }

  async function processOne(fb, extra = {}) {
    const stored = await getStored(fb.id);
    if (isComplainedOrUnpublished(fb) || isComplainedOrUnpublished(stored)) {
      const row = Object.assign({}, stored || {}, { id: fb.id, status: 'skipped', error: 'жалоба / снят с публикации', sentToWb: false });
      await upsertFeedback(row);
      return { status: 'skipped', reason: 'жалоба / снят с публикации' };
    }
    if (fb.answered || (stored && (stored.status === 'answered' || isSentRow(stored)))) {
      return { status: 'skipped', reason: 'уже отвечен' };
    }
    if (!extra.force && stored && hasDraft(stored) && stored.status !== 'error' && stored.status !== 'manual') {
      return { status: 'skipped', reason: 'уже в черновиках' };
    }

    const nowIso = new Date().toISOString();
    const base = {
      id: fb.id,
      nmId: fb.nmId,
      productName: fb.productName,
      rating: fb.rating,
      text: fb.text,
      pros: fb.pros,
      cons: fb.cons,
      userName: fb.userName,
      createdDate: fb.createdDate || nowIso,
      bables: fb.bables || [],
      photoLinks: fb.photoLinks || [],
      matchingSize: fb.matchingSize || '',
      color: fb.color || '',
      orderStatus: fb.orderStatus || '',
      hint: extra.hint || stored?.hint || ''
    };

    if (isBlankReview(fb)) {
      const reply = withSign(pickTemplate(_templates, fb.rating));
      const check = await aiValidate(reply);
      if (!check.ok) {
        const row = Object.assign({}, base, { status: 'error', error: (check.errors || []).join('; '), source: 'template', reply });
        await upsertFeedback(row);
        return row;
      }
      const decision = _testMode ? 'pending' : 'auto';
      if (decision === 'auto') await sendToWb(fb.id, reply, { editedByHuman: false });
      const row = Object.assign({}, base, {
        status: decision === 'auto' ? 'answered' : 'pending',
        reply,
        source: 'template',
        sentToWb: decision === 'auto',
        answeredAt: decision === 'auto' ? nowIso : '',
        error: ''
      });
      await upsertFeedback(row);
      return row;
    }

    const facts = buildFacts(fb.nmId);
    const out = await aiAnalyze({
      review: {
        id: fb.id,
        rating: fb.rating,
        text: fb.text,
        pros: fb.pros,
        cons: fb.cons,
        bables: fb.bables || [],
        photoLinks: fb.photoLinks || [],
        matchingSize: fb.matchingSize,
        color: fb.color,
        orderStatus: fb.orderStatus,
        userName: fb.userName,
        productName: facts.article1c || fb.productName
      },
      facts,
      knowledge: _knowledge,
      examples: pickExamples(fb),
      recentOpenings: recentOpenings(),
      hint: extra.hint || '',
      deep: !!extra.deep,
      config: { testMode: _testMode },
      skip: currentSkip()
    });
    console.log('autoreply ai', { id: fb.id, model: out.model, ms: out.ms });
    noteLimited(out.limited);
    const extraFields = fieldsFromOut(out);
    const best = (out.variants || [])[out.recommended] || (out.variants || [])[0];

    if (out.decision === 'choose') {
      const row = Object.assign({}, base, extraFields, {
        status: 'choose',
        reply: '',
        error: '',
        sentToWb: false
      });
      await upsertFeedback(row);
      return row;
    }

    const reply = best?.reply || '';
    const row = Object.assign({}, base, extraFields, {
      status: out.decision === 'auto' ? 'answered' : 'pending',
      reply,
      chosenStrategy: best?.strategy || '',
      sentToWb: out.decision === 'auto',
      answeredAt: out.decision === 'auto' ? nowIso : '',
      error: ''
    });
    await upsertFeedback(row);
    if (out.decision === 'auto' && reply) enqueueWbSend(fb.id, reply, { editedByHuman: false, chosenStrategy: best?.strategy });
    return row;
  }

  function enqueueWbSend(id, text, meta) {
    _wbSendQueue.push({ id, text, meta: meta || {} });
    void drainWbSendQueue();
  }

  async function drainWbSendQueue() {
    if (_wbSending) return;
    _wbSending = true;
    while (_wbSendQueue.length) {
      const job = _wbSendQueue.shift();
      try {
        await sendToWb(job.id, job.text, job.meta);
        await upsertFeedback({
          id: job.id,
          reply: job.text,
          status: 'answered',
          sentToWb: true,
          error: '',
          answeredAt: new Date().toISOString()
        });
      } catch (e) {
        console.warn('autoreply wb send', e);
        try {
          await upsertFeedback({ id: job.id, status: 'error', error: friendlyError(e), sentToWb: false });
        } catch (_) { /* ignore */ }
      }
      await sleep(WB_GAP_MS);
    }
    _wbSending = false;
  }

  async function sendToWb(id, text, meta = {}) {
    const live = await fetchFeedbackById(id);
    if (live && isComplainedOrUnpublished(live)) {
      await upsertFeedback({ id, status: 'skipped', error: 'жалоба / снят с публикации', sentToWb: false });
      return { skipped: true, reason: 'unpublished' };
    }
    if (live && (live.answered || live.answerText)) {
      await upsertFeedback({ id, status: 'answered', sentToWb: true, reply: live.answerText || text, error: '' });
      return { skipped: true };
    }
    const check = await aiValidate(text);
    if (!check.ok) throw new Error('Проверка не пройдена: ' + (check.errors || []).join('; '));
    await wbAnswerWithRetry(id, text);
    if (meta.editedByHuman || meta.chosenStrategy) {
      try {
        const row = findCacheRow(id) || {};
        await dbRef().collection(COL_EXAMPLES).add(sanitizePayload({
          topic: (row.issues && row.issues[0] && row.issues[0].topic) || 'other',
          lang: row.lang || 'ru',
          rating: row.rating,
          review: combinedReviewText(row),
          reply: text,
          createdAt: new Date().toISOString()
        }));
      } catch (e) {
        console.warn('autoreply example', e);
      }
    }
    return { ok: true };
  }

  async function refreshRejected() {
    try {
      const from = String(Math.floor((Date.now() - 7 * 24 * 3600 * 1000) / 1000));
      const json = await wbGet('api/v1/feedbacks', { isAnswered: 'true', take: '100', skip: '0', order: 'dateDesc', dateFrom: from });
      const rawList = json?.data?.feedbacks || json?.data || json?.feedbacks || [];
      const states = {};
      (Array.isArray(rawList) ? rawList : []).forEach((raw) => {
        const fb = normalizeFeedback(raw);
        const st = fb.answerState || 'unknown';
        states[st] = (states[st] || 0) + 1;
        if (/reject|decline|fail|error|отклон/i.test(st)) {
          void upsertFeedback({
            id: fb.id,
            status: 'rejected',
            error: 'WB: ' + st,
            reply: fb.answerText,
            sentToWb: true
          });
        }
      });
      console.log('autoreply answer.state (7 дней)', states);
    } catch (e) {
      console.warn('autoreply rejected scan', e);
    }
  }

  async function fetchUnansweredForRun() {
    readFiltersFromDom();
    const t0 = Date.now();
    const out = [];
    let skip = 0;
    const take = 100;
    const maxScan = 1000;
    let scanned = 0;
    setProgress('', '', 'Загружаю отзывы…');
    while (out.length < MAX_BATCH && skip < maxScan) {
      const query = { isAnswered: 'false', take: String(take), skip: String(skip), order: 'dateAsc' };
      const fromUnix = dateToUnix(_filterDateFrom, false);
      const toUnix = dateToUnix(_filterDateTo, true);
      if (fromUnix) query.dateFrom = fromUnix;
      if (toUnix) query.dateTo = toUnix;
      const listJson = await wbGet('api/v1/feedbacks', query);
      const rawList = listJson?.data?.feedbacks || listJson?.data || listJson?.feedbacks || [];
      const chunk = (Array.isArray(rawList) ? rawList : []).map(normalizeFeedback).filter((x) => x.id);
      scanned += chunk.length;
      if (!chunk.length) break;
      chunk.forEach((fb) => {
        if (out.length >= MAX_BATCH) return;
        if (isComplainedOrUnpublished(fb)) return;
        if (matchesFilters(fb, _filterRating, _filterDateFrom, _filterDateTo)) out.push(fb);
      });
      setProgress(out.length, MAX_BATCH, `Загружаю отзывы… (${scanned} с WB)`);
      if (out.length >= MAX_BATCH) break;
      if (chunk.length < take) break;
      skip += take;
      await sleep(400);
    }
    console.log('autoreply fetch unanswered', { matching: out.length, scanned, ms: Date.now() - t0 });
    return { list: out, scanned, ms: Date.now() - t0 };
  }

  function reviewPayload(fb, facts) {
    return {
      id: fb.id,
      rating: fb.rating,
      text: fb.text,
      pros: fb.pros,
      cons: fb.cons,
      bables: fb.bables || [],
      photoLinks: fb.photoLinks || [],
      matchingSize: fb.matchingSize,
      color: fb.color,
      orderStatus: fb.orderStatus,
      userName: fb.userName,
      productName: (facts && facts.article1c) || fb.productName
    };
  }

  function baseFromFb(fb) {
    return {
      id: fb.id,
      nmId: fb.nmId,
      productName: fb.productName,
      rating: fb.rating,
      text: fb.text,
      pros: fb.pros,
      cons: fb.cons,
      userName: fb.userName,
      createdDate: fb.createdDate || new Date().toISOString(),
      bables: fb.bables || [],
      photoLinks: fb.photoLinks || [],
      matchingSize: fb.matchingSize || '',
      color: fb.color || '',
      orderStatus: fb.orderStatus || ''
    };
  }

  async function saveFromModel(fb, out) {
    const extraFields = fieldsFromOut(out);
    const best = (out.variants || [])[out.recommended] || (out.variants || [])[0];
    if (out.decision === 'choose') {
      const row = Object.assign({}, baseFromFb(fb), extraFields, {
        status: 'choose', reply: '', error: '', sentToWb: false
      });
      await upsertFeedback(row);
      return row;
    }
    const reply = best?.reply || '';
    const row = Object.assign({}, baseFromFb(fb), extraFields, {
      status: out.decision === 'auto' ? 'answered' : 'pending',
      reply,
      chosenStrategy: best?.strategy || '',
      sentToWb: out.decision === 'auto',
      answeredAt: out.decision === 'auto' ? new Date().toISOString() : '',
      error: ''
    });
    await upsertFeedback(row);
    if (out.decision === 'auto' && reply) enqueueWbSend(fb.id, reply, { editedByHuman: false, chosenStrategy: best?.strategy });
    return row;
  }

  function setRunProgress(summary, total) {
    const done = summary.answered + summary.choose + summary.errors;
    setProgress('', '', `Готово ${done} из ${total}, на выбор ${summary.choose}, ошибок ${summary.errors}`);
  }

  async function runBatch() {
    if (_busy) return;
    if (!getSecret()) {
      alert('Сначала укажите пароль автоответа во вкладке «Настройки» раздела.');
      return;
    }
    _busy = true;
    _stopPressed = false;
    _runSkip = [];
    const btn = document.getElementById('arRunBtn');
    const stopBtn = document.getElementById('arStopBtn');
    if (btn) btn.disabled = true;
    if (stopBtn) stopBtn.disabled = false;
    const summary = { loaded: 0, answered: 0, choose: 0, errors: 0, skipped: 0, more: false, testMode: _testMode };
    try {
      await loadSettings();
      await refreshRejected();
      readFiltersFromDom();
      const fetched = await fetchUnansweredForRun();
      const list = fetched.list;
      summary.loaded = list.length;
      summary.scanned = fetched.scanned;
      if (list.length >= MAX_BATCH) summary.more = true;

      const toProcess = [];
      for (const fb of list) {
        const stored = await getStored(fb.id);
        if (isComplainedOrUnpublished(fb) || isComplainedOrUnpublished(stored)) {
          summary.skipped += 1;
          try {
            await upsertFeedback({
              id: fb.id,
              status: 'skipped',
              error: 'жалоба / снят с публикации',
              supplierFeedbackValuation: fb.supplierFeedbackValuation || stored?.supplierFeedbackValuation || 0,
              sentToWb: false
            });
          } catch (_) { /* ignore */ }
          continue;
        }
        if (fb.answered || (stored && (stored.status === 'answered' || isSentRow(stored)))) {
          summary.skipped += 1;
          continue;
        }
        if (stored && hasDraft(stored) && stored.status !== 'error' && stored.status !== 'manual') {
          summary.skipped += 1;
          continue;
        }
        if (isBlankReview(fb)) {
          try {
            const result = await processOne(fb);
            if (result.status === 'answered' || result.status === 'pending') summary.answered += 1;
            else if (result.status === 'error') summary.errors += 1;
            else summary.skipped += 1;
            scheduleRenderLists();
          } catch (e) {
            summary.errors += 1;
          }
          continue;
        }
        toProcess.push(fb);
      }
      setRunProgress(summary, list.length);

      const cfg = { testMode: _testMode };
      await runQueue(toProcess, {
        call: async (body) => {
          if (body.review) body.review = reviewPayload(body.review, body.facts);
          if (body.items) {
            body.items = body.items.map((it) => ({
              review: reviewPayload(it.review, it.facts),
              facts: it.facts
            }));
          }
          body.config = cfg;
          return call(body);
        },
        factsOf: (r) => buildFacts(r.nmId),
        shared: {
          knowledge: _knowledge,
          examples: pickExamples(toProcess[0] || {}),
          recentOpenings: recentOpenings(),
          config: cfg
        },
        onDone: async (fb, out) => {
          console.log('autoreply done', { id: fb.id, model: out.model, ms: out.ms, decision: out.decision });
          const row = await saveFromModel(fb, out);
          if (row.status === 'answered' || row.status === 'pending') summary.answered += 1;
          else if (row.status === 'choose') summary.choose += 1;
          setRunProgress(summary, list.length);
          scheduleRenderLists();
        },
        onError: async (fb, e) => {
          summary.errors += 1;
          try {
            await upsertFeedback(Object.assign({}, baseFromFb(fb), {
              status: 'error', error: friendlyError(e), source: 'ai'
            }));
          } catch (_) { /* ignore */ }
          setRunProgress(summary, list.length);
          scheduleRenderLists();
        },
        onStop: (msg) => {
          setProgress('', '', msg || 'Остановлено');
          alert(msg || 'Прогон остановлен.');
        },
        isStopped: () => _stopPressed
      });

      if (typeof recordActivityLogOnly === 'function') {
        recordActivityLogOnly('wb_autoreply_run', '', null, summary.answered, summary);
      }
      try { await refreshUnansweredCount(); } catch (_) { /* ignore */ }
      setCountLabel();
      const extra = summary.more ? ' Нажмите ещё раз — есть следующие 100 подходящих.' : '';
      const starsHint = _filterRating ? ` Фильтр: ${_filterRating}★ (просмотрено ${summary.scanned || list.length} с WB, загрузка ${fetched.ms} мс).` : ` Загрузка списка ${fetched.ms} мс.`;
      const mode = _testMode ? ' Тестовый режим: ответы на вкладке «На проверке», в WB не отправляли.' : '';
      const stopped = _stopPressed ? ' Остановлено.' : '';
      alert(`По фильтру: ${summary.loaded}. Черновиков: ${summary.answered}. На выбор: ${summary.choose}. Ошибок: ${summary.errors}. Пропущено: ${summary.skipped}.${starsHint}${mode}${stopped}${extra}`);
    } catch (e) {
      alert(friendlyError(e));
    } finally {
      _busy = false;
      _stopPressed = false;
      if (btn) btn.disabled = false;
      if (stopBtn) stopBtn.disabled = true;
    }
  }

  async function refreshUnansweredCount() {
    const json = await wbGet('api/v1/feedbacks/count-unanswered');
    const n = json?.data?.countUnanswered ?? json?.countUnanswered ?? json?.data ?? null;
    _unanswered = Number(n);
    if (!Number.isFinite(_unanswered)) _unanswered = null;
    return _unanswered;
  }

  function setProgress(cur, total, extra) {
    const el = document.getElementById('arProgress');
    if (!el) return;
    const bits = [];
    if (total) bits.push(`${cur} / ${total}`);
    if (extra) bits.push(extra);
    el.textContent = bits.join(' · ') || '';
  }

  function setCountLabel() {
    const el = document.getElementById('arUnansweredCount');
    if (!el) return;
    if (_unanswered == null) el.textContent = 'Неотвеченных на WB: —';
    else el.textContent = `Неотвеченных на WB: ${_unanswered}`;
  }

  function applyFilters(rows) {
    readFiltersFromDom();
    return rows.filter((r) => matchesFilters(r, _filterRating, _filterDateFrom, _filterDateTo));
  }

  function stars(n) {
    const x = Math.max(0, Math.min(5, Number(n) || 0));
    return `${x}★`;
  }

  function reviewPreview(r) {
    const t = [r.text, r.pros && `+ ${r.pros}`, r.cons && `− ${r.cons}`].filter(Boolean).join(' / ');
    return t ? highlightStops(t) : '<span class="muted">только оценка</span>';
  }

  function photosHtml(r) {
    const list = r.photoLinks || [];
    if (!list.length) return '';
    return `<div class="ar-photos">${list.slice(0, 3).map((p) => {
      const src = esc(p.miniSize || p.fullSize);
      const href = esc(p.fullSize || p.miniSize);
      return `<a href="${href}" target="_blank" rel="noopener"><img src="${src}" alt="" /></a>`;
    }).join('')}</div>`;
  }

  function renderTable(host, rows, kind) {
    if (!host) return;
    if (!rows.length) {
      host.innerHTML = '<p class="muted">Пока пусто.</p>';
      return;
    }
    const extraHead = kind === 'error' ? '<th>Ошибка</th><th></th>' : '<th>Наш ответ</th>';
    host.innerHTML = `<div class="table-wrap"><table class="stock-analytics-table ar-table"><thead><tr>
      <th>Дата</th><th>★</th><th>Товар</th><th>Отзыв</th>${extraHead}
    </tr></thead><tbody>${rows.map((r) => {
      const date = esc(String(r.createdDate || r.answeredAt || '').replace('T', ' ').slice(0, 16));
      const name = esc(r.productName || r.nmId || '—');
      if (kind === 'error') {
        return `<tr>
          <td>${date}</td><td>${stars(r.rating)}</td><td>${name}</td><td>${reviewPreview(r)}</td>
          <td>${esc(r.error || 'ошибка')}</td>
          <td><button type="button" class="btn-primary" data-ar-retry="${esc(r.id)}">Повторить</button></td>
        </tr>`;
      }
      const badge = r.status === 'rejected' ? ' <span class="ar-badge">WB отклонил</span>' : '';
      return `<tr>
        <td>${date}</td><td>${stars(r.rating)}</td><td>${name}</td><td>${reviewPreview(r)}</td>
        <td>${esc(r.reply || '')}${badge}</td>
      </tr>`;
    }).join('')}</tbody></table></div>`;
  }

  function renderPendingList(host, rows) {
    if (!host) return;
    if (!rows.length) {
      host.innerHTML = '<p class="muted">Пока нет черновиков. Нажмите «Ответить на новые отзывы» в тестовом режиме — они появятся здесь.</p>';
      return;
    }
    host.innerHTML = rows.map((r) => {
      const date = esc(String(r.createdDate || '').replace('T', ' ').slice(0, 16));
      const name = esc(r.productName || r.nmId || '—');
      const user = esc(r.userName || '');
      const review = [r.text, r.pros && `+ ${r.pros}`, r.cons && `− ${r.cons}`].filter(Boolean).join('\n') || 'только оценка';
      return `<article class="ar-review-card" data-ar-card="${esc(r.id)}">
        <div class="ar-review-meta">${stars(r.rating)} · ${date}${user ? ` · ${user}` : ''} · ${name}</div>
        <div class="ar-review-label">Отзыв</div>
        <div class="ar-review-body">${highlightStops(review)}</div>
        ${photosHtml(r)}
        <div class="ar-review-label">Наш ответ</div>
        <div class="ar-reply-view">${esc(r.reply || '')}</div>
        <textarea class="input ar-textarea ar-reply-edit">${esc(r.reply || '')}</textarea>
        <div class="ar-actions" style="margin-top:10px;">
          <button type="button" class="btn-secondary" data-ar-edit="${esc(r.id)}">Изменить</button>
          <button type="button" class="btn-secondary" data-ar-save="${esc(r.id)}">Сохранить</button>
          <button type="button" class="btn-secondary" data-ar-cancel="${esc(r.id)}">Отмена</button>
          <button type="button" class="btn-primary" data-ar-confirm="${esc(r.id)}">Подтвердить</button>
        </div>
      </article>`;
    }).join('');
  }

  function renderChooseList(host, rows) {
    if (!host) return;
    if (!rows.length) {
      host.innerHTML = '<p class="muted">Нет отзывов, где системе нужна ваша оценка.</p>';
      return;
    }
    host.innerHTML = rows.map((r) => {
      const date = esc(String(r.createdDate || '').replace('T', ' ').slice(0, 16));
      const name = esc(r.productName || r.nmId || '—');
      const review = [r.text, r.pros && `+ ${r.pros}`, r.cons && `− ${r.cons}`].filter(Boolean).join('\n') || 'только оценка';
      const reasons = (r.reasons || r.complaintTypes || []).map((x) => `<li>${esc(x)}</li>`).join('');
      const variants = (r.variants || []).map((v, i) => {
        const ok = v.check ? v.check.ok : true;
        const rec = Number(r.recommended) === i ? '<span class="ar-badge">рекомендуем</span>' : '';
        const err = !ok ? `<p class="hint">Не прошло: ${esc((v.check.errors || []).join('; '))}</p>` : '';
        const disabled = ok ? '' : 'disabled';
        return `<div class="ar-variant ${ok ? '' : 'is-bad'}">
          <div class="ar-variant-head"><strong>${esc(STRATEGY_LABEL[v.strategy] || v.strategy)}</strong> ${rec}</div>
          <pre class="ar-reply-view">${esc(v.reply || '')}</pre>
          ${err}
          <button type="button" class="btn-primary" data-ar-pick="${esc(r.id)}" data-ar-pick-i="${i}" ${disabled}>Выбрать</button>
        </div>`;
      }).join('');
      const url = wbCardUrl(r.nmId);
      return `<article class="ar-review-card ar-choose-card" data-ar-card="${esc(r.id)}">
        <div class="ar-review-meta">${stars(r.rating)} · ${date} · ${name}${r.userName ? ' · ' + esc(r.userName) : ''}</div>
        <div class="ar-review-label">Отзыв</div>
        <div class="ar-review-body">${highlightStops(review)}</div>
        ${photosHtml(r)}
        <div class="ar-review-label">Как понял</div>
        <p>${esc(r.summaryRu || '—')}</p>
        <div class="ar-review-label">Почему сомневаюсь</div>
        <ul class="ar-reasons">${reasons || '<li>нужна оценка человека</li>'}</ul>
        <div class="ar-variants">${variants || '<p class="muted">Вариантов нет. Напишите ответ сами.</p>'}</div>
        <div class="field">
          <label>Подсказка</label>
          <textarea class="input ar-textarea ar-hint" rows="2">${esc(r.hint || '')}</textarea>
          <button type="button" class="btn-secondary" data-ar-rewrite="${esc(r.id)}">Переписать</button>
          <button type="button" class="btn-secondary" data-ar-deep="${esc(r.id)}">Сильная модель</button>
        </div>
        <div class="ar-actions" style="margin-top:10px;">
          ${url ? `<a class="btn-secondary" href="${esc(url)}" target="_blank" rel="noopener">Открыть на WB</a>` : ''}
          <button type="button" class="btn-secondary" data-ar-self="${esc(r.id)}">Написать самому</button>
          <button type="button" class="btn-secondary" data-ar-mark="${esc(r.id)}">Отметить как отвеченный</button>
        </div>
        <textarea class="input ar-textarea ar-self-edit hidden" placeholder="Свой ответ"></textarea>
        <button type="button" class="btn-primary hidden" data-ar-self-save="${esc(r.id)}">В проверку</button>
      </article>`;
    }).join('');
  }

  function scheduleRenderLists() {
    if (_holdRender) {
      if (_renderTimer) clearTimeout(_renderTimer);
      _renderTimer = setTimeout(scheduleRenderLists, 250);
      return;
    }
    if (_renderTimer) return;
    _renderTimer = setTimeout(() => {
      _renderTimer = 0;
      if (_holdRender) {
        scheduleRenderLists();
        return;
      }
      renderLists();
    }, 280);
  }

  function renderLists() {
    const pending = _cache.filter(isPendingRow);
    const answered = applyFilters(_cache.filter(isSentRow));
    const choose = _cache.filter(isChooseRow);
    const errors = _cache.filter((r) => r.status === 'error');
    renderPendingList(document.getElementById('arListPending'), pending);
    renderTable(document.getElementById('arListAnswered'), answered, 'answered');
    renderChooseList(document.getElementById('arListManual'), choose);
    renderTable(document.getElementById('arListErrors'), errors, 'error');
    const badgePend = document.getElementById('arBadgePending');
    const badgeMan = document.getElementById('arBadgeManual');
    const badgeErr = document.getElementById('arBadgeError');
    if (badgePend) badgePend.textContent = String(pending.length);
    if (badgeMan) badgeMan.textContent = String(choose.length);
    if (badgeErr) badgeErr.textContent = String(errors.length);
    const allBtn = document.getElementById('arConfirmAllBtn');
    if (allBtn) allBtn.textContent = pending.length ? `Подтвердить все (${pending.length})` : 'Подтвердить все';
  }

  function templatesDiffer() {
    if (!_storedTemplates) return false;
    return [5, 4, 3, 1].some((k) => JSON.stringify(_storedTemplates[k] || []) !== JSON.stringify(DEFAULT_TEMPLATES[k]));
  }

  function fillKnowledgeTable() {
    const host = document.getElementById('arKnowledgeTable');
    if (!host) return;
    host.innerHTML = `<div class="table-wrap"><table class="stock-analytics-table ar-table"><thead><tr>
      <th>id</th><th>Тема</th><th>Когда</th><th>Говорим</th><th>Не говорим</th><th>Утв.</th><th></th>
    </tr></thead><tbody>${_knowledge.map((k, i) => `<tr data-k-i="${i}">
      <td><input class="input" data-k="id" value="${esc(k.id)}" /></td>
      <td><input class="input" data-k="topic" value="${esc(k.topic)}" /></td>
      <td><textarea class="input ar-textarea" rows="2" data-k="when">${esc(k.when || '')}</textarea></td>
      <td><textarea class="input ar-textarea" rows="2" data-k="say">${esc(k.say || '')}</textarea></td>
      <td><textarea class="input ar-textarea" rows="2" data-k="dont">${esc(k.dont || '')}</textarea></td>
      <td><input type="checkbox" data-k="approved" ${k.approved ? 'checked' : ''} /></td>
      <td><button type="button" class="btn-secondary" data-k-del="${i}">Удалить</button></td>
    </tr>`).join('')}</tbody></table></div>`;
  }

  function readKnowledgeFromDom() {
    const rows = [...document.querySelectorAll('#arKnowledgeTable tr[data-k-i]')];
    return rows.map((tr) => {
      const get = (name) => tr.querySelector(`[data-k="${name}"]`);
      return {
        id: String(get('id')?.value || '').trim(),
        topic: String(get('topic')?.value || '').trim(),
        when: String(get('when')?.value || '').trim(),
        say: String(get('say')?.value || '').trim(),
        dont: String(get('dont')?.value || '').trim(),
        approved: !!get('approved')?.checked
      };
    }).filter((k) => k.id);
  }

  function fillSettingsForm() {
    const secret = document.getElementById('arSecretInput');
    if (secret) secret.value = getSecret();
    const testEl = document.getElementById('arTestMode');
    if (testEl) testEl.checked = !!_testMode;
    const sw = document.getElementById('arStopWords');
    if (sw) sw.value = _stopWords.join('\n');
    [5, 4, 3, 1].forEach((key) => {
      (_templates[key] || []).forEach((text, i) => {
        const el = document.getElementById(`arTpl_${key}_${i}`);
        if (el) el.value = text;
      });
    });
    fillKnowledgeTable();
    const box = document.getElementById('arOldTemplates');
    if (box) {
      if (templatesDiffer()) {
        box.classList.remove('hidden');
        box.querySelector('.ar-old-body').textContent = JSON.stringify(_storedTemplates, null, 2);
      } else {
        box.classList.add('hidden');
      }
    }
    const pass = document.getElementById('arPassportCount');
    if (pass) pass.textContent = `Паспортов товаров: ${Object.keys(_passports).length}`;
  }

  async function saveSettingsFromForm() {
    const secret = document.getElementById('arSecretInput')?.value || '';
    setSecret(secret);
    const sync = document.getElementById('arSecretInputSettings');
    if (sync) sync.value = secret;
    const next = { 5: [], 4: [], 3: [], 1: [] };
    [5, 4, 3, 1].forEach((key) => {
      for (let i = 0; i < 3; i += 1) {
        const v = String(document.getElementById(`arTpl_${key}_${i}`)?.value || '').trim();
        if (v) next[key].push(v);
      }
      if (!next[key].length) next[key] = DEFAULT_TEMPLATES[key].slice();
    });
    const words = String(document.getElementById('arStopWords')?.value || '')
      .split(/\n+/)
      .map((w) => w.trim())
      .filter(Boolean);
    await saveTemplates(next);
    await saveStopWords(words.length ? words : DEFAULT_STOP_WORDS.slice());
    await saveTestMode(!!document.getElementById('arTestMode')?.checked);
    await saveKnowledge(readKnowledgeFromDom());
    alert('Настройки автоответа сохранены.');
  }

  function switchTab(name) {
    _tab = name;
    document.querySelectorAll('[data-ar-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-ar-tab') === name);
    });
    document.getElementById('arPanePending')?.classList.toggle('hidden', name !== 'pending');
    document.getElementById('arPaneAnswered')?.classList.toggle('hidden', name !== 'answered');
    document.getElementById('arPaneManual')?.classList.toggle('hidden', name !== 'manual');
    document.getElementById('arPaneErrors')?.classList.toggle('hidden', name !== 'error');
    document.getElementById('arPaneSettings')?.classList.toggle('hidden', name !== 'settings');
    if (name === 'settings') fillSettingsForm();
  }

  function cardById(id) {
    const safe = String(id).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    return document.querySelector(`[data-ar-card="${safe}"]`);
  }

  async function savePendingReply(id) {
    const card = cardById(id);
    const text = String(card?.querySelector('.ar-reply-edit')?.value || '').trim();
    const check = await aiValidate(text);
    if (!check.ok) {
      alert('Проверка: ' + (check.errors || []).join('; '));
      return null;
    }
    await upsertFeedback({ id, reply: text, status: 'pending', sentToWb: false, error: '', editedByHuman: true });
    const row = findCacheRow(id);
    if (row) row.reply = text;
    if (card) {
      const view = card.querySelector('.ar-reply-view');
      if (view) view.textContent = text;
      card.classList.remove('is-editing');
    }
    return text;
  }

  async function confirmOne(id, { silent } = {}) {
    const row = findCacheRow(id);
    if (!row || row.status === 'choose' || row.status === 'manual') {
      if (!silent) throw new Error('Сначала выберите вариант на вкладке «Ручной ответ».');
      return;
    }
    const card = cardById(id);
    const reply = String(card?.querySelector('.ar-reply-edit')?.value || row.reply || '').trim();
    const edited = reply !== String(row.reply || '').trim();
    const sent = await sendToWb(id, reply, { editedByHuman: edited || !!row.editedByHuman, chosenStrategy: row.chosenStrategy });
    if (sent && sent.reason === 'unpublished') return sent;
    await upsertFeedback({
      id,
      reply,
      status: 'answered',
      sentToWb: true,
      error: '',
      editedByHuman: edited || !!row.editedByHuman,
      answeredAt: new Date().toISOString()
    });
    return true;
  }

  async function confirmAllPending() {
    if (_busy) return;
    if (!getSecret()) {
      alert('Сначала укажите пароль автоответа во вкладке «Настройки» раздела.');
      return;
    }
    const list = applyFilters(_cache.filter((r) => isPendingRow(r) && !isComplainedOrUnpublished(r)));
    if (!list.length) {
      alert('Нет черновиков для отправки. «Подтвердить все» не трогает вкладку «Ручной ответ».');
      return;
    }
    if (!window.confirm(`Отправить ${list.length} ответов в Wildberries?`)) return;
    _busy = true;
    const btn = document.getElementById('arConfirmAllBtn');
    if (btn) btn.disabled = true;
    let ok = 0;
    let fail = 0;
    try {
      for (let i = 0; i < list.length; i += 1) {
        setProgress(i + 1, list.length, 'отправка в WB');
        try {
          await confirmOne(list[i].id, { silent: true });
          ok += 1;
        } catch (e) {
          fail += 1;
          await upsertFeedback({ id: list[i].id, status: 'error', error: friendlyError(e), sentToWb: false });
        }
        await sleep(WB_GAP_MS);
      }
      await loadFeedbacksFromDb();
      renderLists();
      try { await refreshUnansweredCount(); setCountLabel(); } catch (_) { /* ignore */ }
      alert(`Отправлено в WB: ${ok}. Ошибок: ${fail}.`);
      if (ok && !fail) switchTab('answered');
    } finally {
      _busy = false;
      if (btn) btn.disabled = false;
      setProgress('', 0, '');
    }
  }

  async function markAnswered(id) {
    await upsertFeedback({
      id,
      status: 'answered',
      sentToWb: true,
      answeredAt: new Date().toISOString(),
      error: ''
    });
    await loadFeedbacksFromDb();
    renderLists();
  }

  async function retryOne(id) {
    const row = findCacheRow(id);
    if (!row) return;
    try {
      await loadSettings();
      const fb = normalizeFeedback(row);
      fb.id = id;
      await processOne(fb, { force: true });
      await loadFeedbacksFromDb();
      renderLists();
    } catch (e) {
      alert(friendlyError(e));
    }
  }

  function releaseRenderHold() {
    if (!_holdRender) return;
    _holdRender = false;
    scheduleRenderLists();
  }

  async function pickVariant(id, index, btn) {
    releaseRenderHold();
    const row = findCacheRow(id);
    let v = row?.variants?.[Number(index)];
    if ((!v || !String(v.reply || '').trim()) && btn?.closest) {
      const box = btn.closest('.ar-variant');
      const text = String(box?.querySelector('.ar-reply-view')?.textContent || '').trim();
      if (text) v = { reply: text, strategy: v?.strategy || '', check: { ok: true } };
    }
    if (!v || !String(v.reply || '').trim()) return;
    if (v.check && v.check.ok === false) return;
    if (row) {
      row.reply = v.reply;
      row.status = 'pending';
      row.chosenStrategy = v.strategy || '';
      row.editedByHuman = false;
      row.sentToWb = false;
      row.error = '';
    }
    cardById(id)?.remove();
    renderLists();
    switchTab(_tab || 'manual');
    try {
      await upsertFeedback({
        id,
        reply: v.reply,
        status: 'pending',
        chosenStrategy: v.strategy || '',
        editedByHuman: false,
        sentToWb: false,
        error: ''
      });
    } catch (e) {
      alert(friendlyError(e));
    }
  }

  async function rewriteWithHint(id) {
    const row = findCacheRow(id);
    if (!row) return;
    const hint = String(cardById(id)?.querySelector('.ar-hint')?.value || '').trim();
    try {
      setProgress(1, 1, 'переписываю варианты');
      const fb = normalizeFeedback(row);
      fb.id = id;
      await processOne(fb, { force: true, hint, deep: true });
      await loadFeedbacksFromDb();
      renderLists();
    } catch (e) {
      alert(friendlyError(e));
    } finally {
      setProgress('', 0, '');
    }
  }

  async function rewriteDeep(id) {
    const row = findCacheRow(id);
    if (!row) return;
    const hint = String(cardById(id)?.querySelector('.ar-hint')?.value || '').trim();
    try {
      setProgress('', '', 'сильная модель…');
      const fb = normalizeFeedback(row);
      fb.id = id;
      await processOne(fb, { force: true, hint, deep: true });
      renderLists();
    } catch (e) {
      alert(friendlyError(e));
    } finally {
      setProgress('', 0, '');
    }
  }

  async function writeSelf(id) {
    const card = cardById(id);
    const ta = card?.querySelector('.ar-self-edit');
    const btn = card?.querySelector('[data-ar-self-save]');
    if (!ta) return;
    ta.classList.remove('hidden');
    btn?.classList.remove('hidden');
    ta.focus();
  }

  async function saveSelf(id) {
    const card = cardById(id);
    const text = withSign(String(card?.querySelector('.ar-self-edit')?.value || '').trim());
    const check = await aiValidate(text);
    if (!check.ok) {
      alert('Проверка: ' + (check.errors || []).join('; '));
      return;
    }
    const row = findCacheRow(id);
    if (row) {
      row.reply = text;
      row.status = 'pending';
      row.editedByHuman = true;
      row.sentToWb = false;
      row.error = '';
    }
    cardById(id)?.remove();
    renderLists();
    switchTab(_tab || 'manual');
    try {
      await upsertFeedback({ id, reply: text, status: 'pending', editedByHuman: true, sentToWb: false, error: '' });
    } catch (e) {
      alert(friendlyError(e));
    }
  }

  async function recheckOldManual() {
    const list = _cache.filter((r) => r.status === 'manual' && !String(r.reply || '').trim());
    if (!list.length) {
      alert('Старых ручных без ответа нет.');
      return;
    }
    if (_busy) return;
    _busy = true;
    _stopPressed = false;
    let done = 0;
    try {
      const fbs = list.map((r) => { const fb = normalizeFeedback(r); fb.id = r.id; return fb; });
      await runQueue(fbs, {
        call: async (body) => {
          if (body.review) body.review = reviewPayload(body.review, body.facts);
          if (body.items) {
            body.items = body.items.map((it) => ({ review: reviewPayload(it.review, it.facts), facts: it.facts }));
          }
          body.config = { testMode: _testMode };
          return call(body);
        },
        factsOf: (r) => buildFacts(r.nmId),
        shared: { knowledge: _knowledge, examples: pickExamples(fbs[0] || {}), recentOpenings: recentOpenings(), config: { testMode: _testMode } },
        onDone: async (fb, out) => {
          await saveFromModel(fb, out);
          done += 1;
          setProgress('', '', `Готово ${done} из ${fbs.length}, перепроверка`);
          renderLists();
        },
        onError: async (fb, e) => {
          done += 1;
          console.warn(e);
          setProgress('', '', `Готово ${done} из ${fbs.length}, перепроверка`);
        },
        onStop: (msg) => alert(msg || 'Остановлено'),
        isStopped: () => _stopPressed
      });
      renderLists();
      switchTab('manual');
    } finally {
      _busy = false;
      setProgress('', 0, '');
    }
  }

  async function refreshPassports() {
    if (!getSecret()) {
      alert('Сначала укажите пароль автоответа.');
      return;
    }
    let cursor = null;
    let total = 0;
    try {
      for (let page = 0; page < 200; page += 1) {
        setProgress(page + 1, '', 'паспорта WB');
        const json = await apiJson('/api/wb-cards', {
          method: 'POST',
          body: JSON.stringify({ cursor, limit: 100 })
        });
        const cards = json.cards || [];
        for (const card of cards) {
          if (!card.nmId) continue;
          const id = String(card.nmId);
          const prev = _passports[id] || {};
          const yo = findProductByNmId(id);
          const payload = sanitizePayload(Object.assign({}, card, {
            article1c: prev.article1c || (yo && (yo.article1c || yo.name)) || null,
            category: card.category || prev.category || (yo && yo.category) || null,
            design: prev.design || (yo && (yo.design || yo.calc?.productDesign)) || null,
            override: prev.override || {},
            conflicts: (card.conflicts || []).concat(prev.override ? [] : [])
          }));
          if (payload.careMaxTempC != null && payload.careMaxTempC !== 40 && !(payload.override && payload.override.careMaxTempC != null)) {
            const msg = `температура в карточке WB ${payload.careMaxTempC}° отличается от правила бренда 40°`;
            if (!payload.conflicts.includes(msg)) payload.conflicts.push(msg);
          }
          _passports[id] = payload;
          await dbRef().collection(COL_PRODUCTS).doc(id).set(payload, { merge: true });
          total += 1;
        }
        cursor = json.cursor;
        if (!cards.length || cards.length < 100) break;
        if (cursor && cursor.total != null && cursor.total < 100) break;
        await sleep(700);
      }
      fillSettingsForm();
      alert(`Обновлено паспортов: ${total}.`);
    } catch (e) {
      alert(friendlyError(e));
    } finally {
      setProgress('', 0, '');
    }
  }

  async function fetchAnsweredWithText(limit) {
    const out = [];
    let skip = 0;
    while (out.length < limit && skip < 500) {
      const json = await wbGet('api/v1/feedbacks', { isAnswered: 'true', take: '100', skip: String(skip), order: 'dateDesc' });
      const rawList = json?.data?.feedbacks || json?.data || json?.feedbacks || [];
      const chunk = (Array.isArray(rawList) ? rawList : []).map(normalizeFeedback);
      if (!chunk.length) break;
      chunk.forEach((fb) => {
        if (out.length >= limit) return;
        if (!isBlankReview(fb)) out.push(fb);
      });
      if (chunk.length < 100) break;
      skip += 100;
      await sleep(400);
    }
    return out;
  }

  function renderArchiveTable(host, rows) {
    if (!host) return;
    host.innerHTML = `<div class="table-wrap"><table class="stock-analytics-table ar-table"><thead><tr>
      <th>★</th><th>Отзыв</th><th>Решение</th><th>Ответ</th><th>Причина</th>
    </tr></thead><tbody>${rows.map((r) => `<tr>
      <td>${stars(r.rating)}</td>
      <td>${reviewPreview(r)}</td>
      <td>${esc(r.decision || r.status)}</td>
      <td>${esc((r.variants && r.variants[r.recommended] && r.variants[r.recommended].reply) || r.reply || '')}</td>
      <td>${esc((r.reasons || []).join('; '))}</td>
    </tr>`).join('')}</tbody></table></div>`;
  }

  async function runArchiveCheck() {
    if (!getSecret()) { alert('Сначала укажите пароль.'); return; }
    if (_busy) return;
    _busy = true;
    try {
      await loadSettings();
      const list = await fetchAnsweredWithText(50);
      const rows = [];
      for (let i = 0; i < list.length; i += 1) {
        setProgress(i + 1, list.length, 'проверка на архиве, в WB не отправляем');
        try {
          const facts = buildFacts(list[i].nmId);
          const out = await aiAnalyze({
            review: Object.assign({}, list[i], { productName: facts.article1c || list[i].productName }),
            facts,
            knowledge: _knowledge,
            examples: pickExamples(list[i]),
            recentOpenings: recentOpenings(),
            config: { testMode: true },
            skip: currentSkip()
          });
          noteLimited(out.limited);
          rows.push(Object.assign({}, list[i], out));
        } catch (e) {
          if (e.status === 429 || e.body?.error === 'QUOTA') {
            alert(`Лимит. Проверено ${i} из ${list.length}.`);
            break;
          }
          rows.push(Object.assign({}, list[i], { decision: 'error', reasons: [friendlyError(e)] }));
        }
        await sleep(ANALYZE_GAP_MS);
      }
      renderArchiveTable(document.getElementById('arArchiveResult'), rows);
      switchTab('settings');
    } catch (e) {
      alert(friendlyError(e));
    } finally {
      _busy = false;
      setProgress('', 0, '');
    }
  }

  async function runCompareModels() {
    if (!getSecret()) { alert('Сначала укажите пароль.'); return; }
    if (_busy) return;
    _busy = true;
    try {
      await loadSettings();
      const models = await apiJson('/api/ai-reply', { method: 'POST', body: JSON.stringify({ action: 'models' }) });
      const list = await fetchAnsweredWithText(40);
      const hard = list.filter((x) => x.rating <= 3 || x.cons).slice(0, 10);
      const good = list.filter((x) => x.rating >= 4 && !x.cons).slice(0, 5);
      const uz = list.filter((x) => /[oʻgʻʻ'’`]|rahmat|yaxshi|juda|[ўқғҳ]/i.test(combinedReviewText(x))).slice(0, 5);
      const sample = [...hard, ...good, ...uz].slice(0, 20);
      const scores = {};
      (models || []).forEach((m) => { scores[m] = { best: 0, errors: 0, ms: [], name: m }; });
      const host = document.getElementById('arArchiveResult');
      if (host) host.innerHTML = '';
      for (let i = 0; i < sample.length; i += 1) {
        const fb = sample[i];
        const facts = buildFacts(fb.nmId);
        const answers = [];
        for (const m of models || []) {
          setProgress(i + 1, sample.length, 'сравнение моделей');
          const t0 = Date.now();
          try {
            const out = await aiAnalyze({
              review: Object.assign({}, fb, { productName: facts.article1c || fb.productName }),
              facts,
              knowledge: _knowledge,
              examples: [],
              recentOpenings: [],
              config: { testMode: true },
              models: [m]
            });
            const best = (out.variants || [])[out.recommended];
            const ok = best?.check?.ok;
            if (!ok) scores[m].errors += 1;
            scores[m].ms.push(Date.now() - t0);
            answers.push({ m, reply: best?.reply || '', decision: out.decision, ok });
          } catch (e) {
            scores[m].errors += 1;
            scores[m].ms.push(Date.now() - t0);
            answers.push({ m, reply: friendlyError(e), decision: 'error', ok: false });
            if (e.status === 429) noteLimited([m]);
          }
          await sleep(ANALYZE_GAP_MS);
        }
        answers.sort(() => Math.random() - 0.5);
        const wrap = document.createElement('article');
        wrap.className = 'ar-review-card';
        wrap.innerHTML = `<div class="ar-review-meta">${stars(fb.rating)} · ${esc(fb.productName || '')}</div>
          <div class="ar-review-body">${highlightStops(combinedReviewText(fb))}</div>
          <div class="ar-variants">${answers.map((a, idx) => `<div class="ar-variant">
            <pre class="ar-reply-view">${esc(a.reply)}</pre>
            <p class="hint">${esc(a.decision)}${a.ok ? '' : ' · ошибка проверки'}</p>
            <button type="button" class="btn-secondary" data-ar-best-m="${esc(a.m)}" data-ar-best-i="${i}">Лучший</button>
          </div>`).join('')}</div>`;
        host?.appendChild(wrap);
      }
      host?.insertAdjacentHTML('afterbegin', '<p class="sub">Отметьте лучший ответ. Имена моделей скрыты, в конце будет сводка.</p>');
      host?.addEventListener('click', (e) => {
        const m = e.target?.getAttribute?.('data-ar-best-m');
        if (!m || !scores[m]) return;
        scores[m].best += 1;
        e.target.disabled = true;
        e.target.textContent = 'Выбран';
        const avg = (arr) => (arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : 0);
        const lines = Object.values(scores).map((s) => `${s.name}: лучших ${s.best}, ошибок ${s.errors}, среднее ${avg(s.ms)} мс`);
        const box = document.getElementById('arCompareSummary');
        if (box) box.textContent = lines.join('\n');
      });
    } catch (e) {
      alert(friendlyError(e));
    } finally {
      _busy = false;
      setProgress('', 0, '');
    }
  }

  function wire() {
    document.getElementById('arRefreshCountBtn')?.addEventListener('click', async () => {
      try {
        await refreshUnansweredCount();
        setCountLabel();
      } catch (e) {
        alert(friendlyError(e));
      }
    });
    document.getElementById('arRunBtn')?.addEventListener('click', () => void runBatch());
    document.getElementById('arStopBtn')?.addEventListener('click', () => {
      _stopPressed = true;
      setProgress('', '', 'Останавливаю новые вызовы…');
    });
    document.getElementById('arConfirmAllBtn')?.addEventListener('click', () => void confirmAllPending());
    document.getElementById('arRecheckManualBtn')?.addEventListener('click', () => void recheckOldManual());
    document.getElementById('arRefreshPassportsBtn')?.addEventListener('click', () => void refreshPassports());
    document.getElementById('arArchiveBtn')?.addEventListener('click', () => void runArchiveCheck());
    document.getElementById('arCompareBtn')?.addEventListener('click', () => void runCompareModels());
    document.getElementById('arAddKnowledgeBtn')?.addEventListener('click', () => {
      _knowledge = readKnowledgeFromDom().concat([{ id: '', topic: 'other', approved: false, when: '', say: '', dont: '' }]);
      fillKnowledgeTable();
    });
    document.getElementById('arKnowledgeTable')?.addEventListener('click', (e) => {
      const i = e.target?.getAttribute?.('data-k-del');
      if (i == null) return;
      _knowledge = readKnowledgeFromDom().filter((_, idx) => idx !== Number(i));
      fillKnowledgeTable();
    });
    document.getElementById('arReplaceTemplatesBtn')?.addEventListener('click', () => {
      _templates = JSON.parse(JSON.stringify(DEFAULT_TEMPLATES));
      fillSettingsForm();
    });
    document.querySelectorAll('[data-ar-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.getAttribute('data-ar-tab')));
    });
    document.getElementById('arFilterRating')?.addEventListener('change', (e) => {
      _filterRating = e.target.value;
      renderLists();
    });
    document.getElementById('arFilterFrom')?.addEventListener('change', (e) => {
      _filterDateFrom = e.target.value;
      renderLists();
    });
    document.getElementById('arFilterTo')?.addEventListener('change', (e) => {
      _filterDateTo = e.target.value;
      renderLists();
    });
    document.getElementById('arSaveSettingsBtn')?.addEventListener('click', () => void saveSettingsFromForm());
    document.getElementById('arSecretSaveSettings')?.addEventListener('click', () => {
      setSecret(document.getElementById('arSecretInputSettings')?.value || '');
      const a = document.getElementById('arSecretInput');
      if (a) a.value = getSecret();
      alert('Пароль автоответа сохранён в этом браузере.');
    });
    ['arListManual', 'arListPending'].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('pointerdown', (ev) => {
        if (ev.target?.closest?.('button, a, textarea, input, select')) return;
        _holdRender = true;
      });
    });
    document.addEventListener('pointerup', releaseRenderHold);
    document.addEventListener('pointercancel', releaseRenderHold);
    document.getElementById('arListManual')?.addEventListener('click', (e) => {
      const t = e.target?.closest?.('[data-ar-mark], [data-ar-pick], [data-ar-rewrite], [data-ar-deep], [data-ar-self], [data-ar-self-save]');
      if (!t) return;
      const mark = t.getAttribute('data-ar-mark');
      const pick = t.getAttribute('data-ar-pick');
      const rewrite = t.getAttribute('data-ar-rewrite');
      const deep = t.getAttribute('data-ar-deep');
      const self = t.getAttribute('data-ar-self');
      const selfSave = t.getAttribute('data-ar-self-save');
      if (mark) void markAnswered(mark);
      if (pick) void pickVariant(pick, t.getAttribute('data-ar-pick-i'), t);
      if (rewrite) void rewriteWithHint(rewrite);
      if (deep) void rewriteDeep(deep);
      if (self) void writeSelf(self);
      if (selfSave) void saveSelf(selfSave);
    });
    document.getElementById('arListErrors')?.addEventListener('click', (e) => {
      const id = e.target?.getAttribute?.('data-ar-retry');
      if (id) void retryOne(id);
    });
    document.getElementById('arListPending')?.addEventListener('click', (e) => {
      const t = e.target;
      if (!t?.getAttribute) return;
      const editId = t.getAttribute('data-ar-edit');
      const saveId = t.getAttribute('data-ar-save');
      const cancelId = t.getAttribute('data-ar-cancel');
      const confirmId = t.getAttribute('data-ar-confirm');
      if (editId) cardById(editId)?.classList.add('is-editing');
      if (cancelId) cardById(cancelId)?.classList.remove('is-editing');
      if (saveId) void savePendingReply(saveId);
      if (confirmId) {
        if (!window.confirm('Отправить этот ответ в Wildberries?')) return;
        void confirmOne(confirmId, { silent: true })
          .then(async () => {
            renderLists();
            try { await refreshUnansweredCount(); setCountLabel(); } catch (_) { /* ignore */ }
          })
          .catch((err) => alert(friendlyError(err)));
      }
    });
  }

  async function onShow() {
    fillSettingsForm();
    try {
      await loadSettings();
      fillSettingsForm();
      await loadFeedbacksFromDb();
      renderLists();
    } catch (e) {
      console.warn('autoreply onShow', e);
    }
    if (getSecret()) {
      try {
        await refreshUnansweredCount();
        setCountLabel();
      } catch (e) {
        setCountLabel();
        const el = document.getElementById('arUnansweredCount');
        if (el) el.title = e.message || String(e);
      }
    } else {
      setCountLabel();
    }
  }

  function init() {
    if (init._done) return;
    init._done = true;
    wire();
    const settingsSecret = document.getElementById('arSecretInputSettings');
    if (settingsSecret) settingsSecret.value = getSecret();
  }

  window.WbAutoreply = {
    init,
    onShow,
    matchStopWords,
    isBlankReview,
    isPendingRow,
    isSentRow,
    isChooseRow,
    isComplainedOrUnpublished,
    matchesFilters,
    pickTemplate,
    DEFAULT_STOP_WORDS,
    DEFAULT_TEMPLATES,
    DEFAULT_KNOWLEDGE
  };
  if (typeof location !== 'undefined' && /localhost|127\.0\.0\.1/.test(location.hostname || '')) {
    window.WbAutoreply._test = {
      seed(rows) { _cache = Array.isArray(rows) ? rows.slice() : []; renderLists(); },
      cache() { return _cache; },
      pickVariant
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
