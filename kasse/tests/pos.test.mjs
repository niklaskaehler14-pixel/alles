import assert from 'node:assert/strict';
import { Register, euro, customerCash } from '../src/pos.js';
import { PRODUCTS, DEFAULT_SETTINGS, productById } from '../src/data.js';

const r = new Register({ ...DEFAULT_SETTINGS });
r.add(productById('milch'));
r.add(productById('milch'));
assert.equal(r.lines.length, 1, 'gleiche Artikel zusammengefasst');
assert.equal(r.lines[0].qty, 2);
r.add(productById('wasser'), { qty: 3 });
r.add(productById('aepfel'), { weight: 1.234 });
let t = r.totals();
// Milch 2*119=238 B, Wasser 3*49=147 + Pfand 75 A, Äpfel round(249*1.234)=307 B
assert.equal(t.goods, 238 + 147 + 307);
assert.equal(t.pfand, 75);
assert.equal(t.total, 238 + 147 + 307 + 75);
const A = t.groups.find((g) => g.group === 'A');
assert.equal(A.gross, 222);
assert.equal(A.tax, Math.round(222 * 19 / 119));
assert.equal(A.net + A.tax, A.gross);
r.discountPct = 10;
t = r.totals();
assert.equal(t.discount, Math.round(147 * 0.1) + Math.round((238 + 307) * 0.1));
assert.throws(() => r.pay('bar', 100));
const res = r.pay('bar', 1000);
assert.equal(res.change, 1000 - t.total);
assert.match(res.text, /SUMME EUR/);
assert.match(res.text, /Rückgeld/);
assert.equal(r.lines.length, 0);
r.add(productById('kaffee'));
r.voidLine(0);
assert.equal(r.day.voids, 1);
r.add(productById('kaffee'));
r.pay('karte');
const z = r.zReport();
assert.match(z, /Bons\s+2/);
assert.equal(r.day.receipts, 0);
assert.equal(euro(123456), '1.234,56 €');
for (let i = 0; i < 200; i++) {
  const tot = 1 + Math.floor(Math.random() * 9000);
  assert.ok(customerCash(tot) >= tot);
}
assert.equal(PRODUCTS.length, 25);
assert.equal(new Set(PRODUCTS.map((p) => p.id)).size, 25, "IDs eindeutig");
assert.equal(new Set(PRODUCTS.map((p) => p.plu)).size, 25, "PLUs eindeutig");
console.log('pos tests ok');
