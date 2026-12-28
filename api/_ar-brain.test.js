'use strict';
const assert = require('assert');
const B = require('./_ar-brain');

function variant(text, ctx) {
  const reply = B.finalize(text, 'ru', '');
  return { strategy: 'thanks', reply, check: B.validateReply(reply, ctx) };
}

function analysis(over = {}) {
  return {
    issues: [],
    needs_human: false,
    human_reason: '',
    confidence: 0.95,
    missing_facts: [],
    recommended: 0,
    ...over
  };
}

function go(opts) {
  return B.route({
    critic: { ok: true, problems: [] },
    facts: { careMaxTempC: 40, fabric: 'поплин', composition: 'хлопок 100%' },
    knowledge: B.DEFAULT_KNOWLEDGE,
    photoFailed: false,
    config: { testMode: true },
    ...opts
  });
}

function praiseCtx(review) {
  const ctx = { facts: { fabric: 'поплин' }, knowledge: [], review };
  const v = variant('Рады, что отделка и комплект Вам подошли. Спасибо за внимательность к деталям пошива.', ctx);
  return { review, analysis: analysis(), variants: [v], facts: ctx.facts, knowledge: [] };
}

let failed = 0;
function check(name, fn) {
  try {
    fn();
    console.log('ok  ' + name);
  } catch (e) {
    failed += 1;
    console.error('FAIL ' + name + '\n  ' + e.message);
  }
}

check('шаблоны 1–2★ без просьбы написать в чат', () => {
  B.DEFAULT_TEMPLATES[1].forEach((t) => {
    assert.ok(!/в чат|напишите нам|свяжитесь/i.test(t), t);
    const reply = B.finalize(t, 'ru', '');
    const v = B.validateReply(reply, { strictFacts: false });
    assert.ok(v.ok, JSON.stringify(v.errors) + ' :: ' + reply);
  });
});

check('5★ швы ровные — pending, без проблем', () => {
  const review = { rating: 5, text: 'Швы ровные, нитки не торчат' };
  const r = go(praiseCtx(review));
  assert.equal(r.decision, 'pending');
  assert.deepEqual(r.reasons, []);
});

check('5★ большой комплект — pending', () => {
  const review = { rating: 5, text: 'Большой комплект, размер подошёл' };
  const r = go(praiseCtx(review));
  assert.equal(r.decision, 'pending');
});

check('5★ боялась что сядет но нет — pending', () => {
  const review = { rating: 5, text: 'Боялась, что сядет, но нет' };
  const r = go(praiseCtx(review));
  assert.equal(r.decision, 'pending');
});

check('1★ стирка 90 — не choose из-за ухода в норме', () => {
  const review = { rating: 1, text: 'Постирала при 90 градусах, село' };
  const facts = { careMaxTempC: 40, composition: 'хлопок 100%', fabric: 'поплин' };
  const body = 'При 90 градусах хлопковое волокно сильно сжимается, поэтому изделие село. Для него подходит стирка до 40 градусов. Заявку на возврат можно оформить в личном кабинете Wildberries.';
  const v = variant(body, { facts, knowledge: B.DEFAULT_KNOWLEDGE, review });
  assert.ok(v.check.ok, JSON.stringify(v.check.errors));
  const r = go({
    review,
    analysis: analysis({
      issues: [{ topic: 'shrinkage', cause: 'care_mistake', severity: 'high', evidence: 'Постирала при 90 градусах', knowledge_id: 'shrink_hot' }]
    }),
    variants: [v],
    facts,
    knowledge: B.DEFAULT_KNOWLEDGE
  });
  assert.equal(r.decision, 'pending', JSON.stringify(r.reasons));
  assert.ok(!r.reasons.some((x) => /упрёк|вины покупателя нет/i.test(x)));
});

check('1★ стирка 40 село — choose, вины ухода нет', () => {
  const review = { rating: 1, text: 'Стирала при 40 градусах, село' };
  const facts = { careMaxTempC: 40, composition: 'хлопок 100%' };
  const v = variant('Нам жаль, что комплект сел. При стирке до 40 градусов так быть не должно. Заявку на возврат можно оформить в личном кабинете Wildberries.', { facts, review });
  const r = go({
    review,
    analysis: analysis({
      issues: [{ topic: 'shrinkage', cause: 'care_mistake', severity: 'high', evidence: 'Стирала при 40 градусах', knowledge_id: 'shrink_hot' }]
    }),
    variants: [v],
    facts
  });
  assert.equal(r.decision, 'choose');
  assert.ok(r.reasons.some((x) => /пределах нормы/i.test(x)), JSON.stringify(r.reasons));
});

check('2★ село без температуры — cause unknown → choose', () => {
  const review = { rating: 2, text: 'Село после стирки' };
  const facts = { careMaxTempC: 40 };
  const v = variant('Нам жаль, что изделие село. Рекомендуем стирку до 40 градусов. Возврат можно оформить в личном кабинете Wildberries.', { facts, review });
  const r = go({
    review,
    analysis: analysis({
      issues: [{ topic: 'shrinkage', cause: 'unknown', severity: 'medium', evidence: 'Село после стирки', knowledge_id: 'shrink_unknown' }]
    }),
    variants: [v],
    facts
  });
  assert.equal(r.decision, 'choose');
  assert.ok(r.reasons.some((x) => /причина не ясна/i.test(x)));
});

check('1★ дыра — product_defect не гонит в choose', () => {
  const review = { rating: 1, text: 'Дыра на простыне' };
  const v = variant('Нам жаль, что на простыне оказалась дыра. Это брак. Заявку на возврат можно оформить в личном кабинете Wildberries.', { facts: {}, review });
  const r = go({
    review,
    analysis: analysis({
      issues: [{ topic: 'hole', cause: 'product_defect', severity: 'high', evidence: 'Дыра на простыне', knowledge_id: '' }]
    }),
    variants: [v],
    facts: {}
  });
  assert.equal(r.decision, 'pending', JSON.stringify(r.reasons));
});

check('3★ точки на эко хлопке — неутверждённая запись → choose', () => {
  const review = { rating: 3, text: 'Эко хлопок, какие-то точки' };
  const facts = { fabric: 'хлопок', bleached: false };
  const v = variant('На неотбелённом хлопке встречаются мелкие частицы коробочки. На прочность они не влияют.', { facts, knowledge: B.DEFAULT_KNOWLEDGE, review });
  const r = go({
    review,
    analysis: analysis({
      issues: [{ topic: 'specks', cause: 'natural_property', severity: 'low', evidence: 'какие-то точки', knowledge_id: 'cotton_specks' }]
    }),
    variants: [v],
    facts,
    knowledge: B.DEFAULT_KNOWLEDGE
  });
  assert.equal(r.decision, 'choose');
  assert.ok(r.reasons.some((x) => /не утверждена/i.test(x)));
});

check('3★ точки на эко после утверждения — pending', () => {
  const review = { rating: 3, text: 'Эко хлопок, какие-то точки' };
  const facts = { fabric: 'хлопок', bleached: false };
  const knowledge = B.DEFAULT_KNOWLEDGE.map((k) => (k.id === 'cotton_specks' ? { ...k, approved: true } : k));
  const v = variant('На неотбелённом хлопке встречаются мелкие частицы коробочки. На прочность они не влияют.', { facts, knowledge, review });
  const r = go({
    review,
    analysis: analysis({
      issues: [{ topic: 'specks', cause: 'natural_property', severity: 'low', evidence: 'какие-то точки', knowledge_id: 'cotton_specks' }]
    }),
    variants: [v],
    facts,
    knowledge
  });
  assert.equal(r.decision, 'pending', JSON.stringify(r.reasons));
});

check('4★ шов разошёлся — высокая оценка + high → choose', () => {
  const review = { rating: 4, text: 'Ткань хорошая, но шов разошёлся' };
  const v = variant('Спасибо, что ткань Вам понравилась. Нам жаль, что шов разошёлся. Заявку на возврат можно оформить в личном кабинете Wildberries.', { facts: { fabric: 'поплин' }, review });
  const r = go({
    review,
    analysis: analysis({
      issues: [{ topic: 'seam', cause: 'product_defect', severity: 'high', evidence: 'шов разошёлся', knowledge_id: '' }]
    }),
    variants: [v]
  });
  assert.equal(r.decision, 'choose');
});

check('2★ нет наволочки — pending при дефекте заказа', () => {
  const review = { rating: 2, text: 'Не хватает наволочки' };
  const v = variant('Нам жаль, что в комплекте не хватает наволочки. Заявку на возврат можно оформить в личном кабинете Wildberries.', { facts: {}, review });
  const r = go({
    review,
    analysis: analysis({
      issues: [{ topic: 'missing_item', cause: 'order_mistake', severity: 'medium', evidence: 'Не хватает наволочки', knowledge_id: '' }]
    }),
    variants: [v],
    facts: {}
  });
  assert.equal(r.decision, 'pending', JSON.stringify(r.reasons));
});

check('1★ сыпь у ребёнка — choose safety', () => {
  const review = { rating: 1, text: 'У ребёнка сыпь' };
  const v = variant('Нам жаль, что возникла такая ситуация. Решение по этому отзыву принимает сотрудник бренда.', { facts: {}, review });
  const r = go({
    review,
    analysis: analysis({
      needs_human: true,
      human_reason: 'здоровье ребёнка',
      issues: [{ topic: 'safety', cause: 'unknown', severity: 'high', evidence: 'У ребёнка сыпь', knowledge_id: '' }]
    }),
    variants: [v],
    facts: {}
  });
  assert.equal(r.decision, 'choose');
  assert.ok(r.reasons.some((x) => /safety|здоровье/i.test(x)));
});

check('1★ спор о составе — choose', () => {
  const review = { rating: 1, text: 'Это не хлопок, обман' };
  const v = variant('Состав указан в карточке товара. Этот отзыв нужно проверить сотруднику бренда внимательно.', { facts: { composition: 'хлопок 100%' }, review });
  const r = go({
    review,
    analysis: analysis({
      needs_human: true,
      human_reason: 'спор о составе',
      issues: [{ topic: 'composition_dispute', cause: 'unknown', severity: 'high', evidence: 'Это не хлопок', knowledge_id: '' }]
    }),
    variants: [v],
    facts: { composition: 'хлопок 100%' }
  });
  assert.equal(r.decision, 'choose');
});

check('1★ всё отлично — низкая оценка без проблем → choose', () => {
  const review = { rating: 1, text: 'Всё отлично, спасибо' };
  const r = go(praiseCtx(review));
  assert.equal(r.decision, 'choose');
  assert.ok(r.reasons.some((x) => /низкая оценка/i.test(x)));
});

check('промпт не отправляет имя покупателя', () => {
  const p = B.buildUserPrompt({
    review: { rating: 5, userName: 'Анна', text: 'ok', pros: '', cons: '', bables: [], matchingSize: '', color: '', orderStatus: '', productName: 'КПБ' },
    facts: {},
    knowledge: [],
    examples: [],
    recentOpenings: []
  });
  assert.ok(p.includes('Имя известно: да'));
  assert.ok(!p.includes('Анна'));
});

check('validate: скидка запрещена', () => {
  const reply = B.finalize('Спасибо за отзыв. Дадим скидку на следующую покупку текстиля бренда.', 'ru', '');
  const v = B.validateReply(reply, { strictFacts: false });
  assert.equal(v.ok, false);
  assert.ok(v.errors.some((e) => /скидк/i.test(e)));
});

check('validate: просьба в чат запрещена', () => {
  const reply = B.finalize('Нам жаль. Напишите нам в чат с продавцом, разберём ситуацию вместе с Вами.', 'ru', '');
  const v = B.validateReply(reply, { strictFacts: false });
  assert.equal(v.ok, false);
  assert.ok(v.errors.some((e) => /связаться|чат/i.test(e)), JSON.stringify(v.errors));
});

check('validate: 100% хлопок ок, если есть в facts', () => {
  const facts = { composition: 'хлопок 100%' };
  const reply = B.finalize('Рады, что Вам подошёл комплект из хлопка 100%. Пусть дома будет уютно каждый день.', 'ru', '');
  const v = B.validateReply(reply, { facts, knowledge: [], review: { text: 'супер' } });
  assert.ok(v.ok, JSON.stringify(v.errors));
});

check('validate: 100% без данных — ошибка цифры', () => {
  const reply = B.finalize('Рады, что Вам подошёл комплект из хлопка 100%. Пусть дома будет уютно каждый день.', 'ru', '');
  const v = B.validateReply(reply, { facts: {}, knowledge: [], review: { text: 'супер' } });
  assert.equal(v.ok, false);
  assert.ok(v.errors.some((e) => /цифра|материал/i.test(e)), JSON.stringify(v.errors));
});

check('validate: ручная правка не режет факты', () => {
  const reply = B.finalize('Это нитка от упаковки, не брак ткани. Шов остаётся прочным, нитку можно аккуратно срезать.', 'ru', '');
  const v = B.validateReply(reply, { strictFacts: false });
  assert.ok(v.ok, JSON.stringify(v.errors));
});

check('finalize подставляет имя и Вы', () => {
  const t = B.finalize('{NAME}, спасибо что выбрали наш текстиль. Рады, что комплект вам подошёл.', 'ru', 'Мария');
  assert.ok(t.startsWith('Мария,'));
  assert.ok(t.includes('Выбрали') || t.includes('вам') === false);
  assert.ok(/Выбрали|что Вы/.test(t) || t.includes('Вам'));
  assert.ok(t.endsWith('Команда BAHMAL HOME'));
});

check('testMode=false и чисто → auto', () => {
  const review = { rating: 5, text: 'Швы ровные' };
  const r = go({ ...praiseCtx(review), config: { testMode: false } });
  assert.equal(r.decision, 'auto');
});

check('choose никогда не auto даже без testMode', () => {
  const review = { rating: 1, text: 'Всё отлично, спасибо' };
  const r = go({ ...praiseCtx(review), config: { testMode: false } });
  assert.equal(r.decision, 'choose');
});

if (failed) {
  console.error('\n' + failed + ' failed');
  process.exit(1);
}
console.log('\nall passed');
