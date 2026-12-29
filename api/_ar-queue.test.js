'use strict';
const assert = require('assert');

const isEasy = (r) => r.rating >= 4 && !(r.cons || '').trim() && !r.photoLinks?.length && String(r.text || '').length < 600;

assert.equal(isEasy({ rating: 5, text: 'всё отлично', cons: '', photoLinks: [] }), true);
assert.equal(isEasy({ rating: 5, text: 'всё хорошо, но шов разошёлся', cons: '', photoLinks: [] }), true, 'в пачку, потом redo если issues');
assert.equal(isEasy({ rating: 5, text: 'ок', cons: 'шов разошёлся', photoLinks: [] }), false);
assert.equal(isEasy({ rating: 2, text: 'брак', cons: '', photoLinks: [] }), false);
assert.equal(isEasy({ rating: 5, text: 'фото', cons: '', photoLinks: [{ fullSize: 'https://x' }] }), false);

const easy = [
  { rating: 5, text: 'a', cons: '' },
  { rating: 5, text: 'b', cons: '' },
  { rating: 5, text: 'c', cons: '' },
  { rating: 5, text: 'd', cons: '' },
  { rating: 5, text: 'e', cons: '' },
  { rating: 5, text: 'f', cons: '' },
  { rating: 1, text: 'дыра', cons: '' }
];
const hard = easy.filter((r) => !isEasy(r)).map((r) => [r]);
const packs = [];
const onlyEasy = easy.filter(isEasy);
for (let i = 0; i < onlyEasy.length; i += 5) packs.push(onlyEasy.slice(i, i + 5));
const jobs = hard.slice();
jobs.unshift(...packs);
assert.equal(jobs[0].length, 5);
assert.equal(jobs[1].length, 1);
assert.equal(jobs[2][0].rating, 1);

console.log('ok  queue packing / isEasy');
console.log('\nall passed');
