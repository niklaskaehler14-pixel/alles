// Kassenlogik ohne 3D: Positionen, Summen, MwSt., Zahlung, Bon und Z-Bericht.
// Alle Beträge sind ganze Cent, damit keine Rundungsfehler entstehen.

export function euro(cents) {
  const neg = cents < 0;
  const v = Math.abs(Math.round(cents));
  const s = `${Math.floor(v / 100).toLocaleString('de-DE')},${String(v % 100).padStart(2, '0')}`;
  return `${neg ? '-' : ''}${s} €`;
}

const pad = (s, n) => (s.length > n ? s.slice(0, n) : s + ' '.repeat(n - s.length));
const padL = (s, n) => (s.length > n ? s.slice(0, n) : ' '.repeat(n - s.length) + s);

export class Register {
  constructor(settings) {
    this.settings = settings;
    this.lines = [];
    this.discountPct = 0;
    this.receiptNo = 1;
    this.zNo = 1;
    this.tseCounter = 1000;
    this.resetDay();
  }

  rate(group) {
    return group === 'A' ? this.settings.vatA : this.settings.vatB;
  }

  resetDay() {
    this.day = { receipts: 0, cash: 0, card: 0, voids: 0, voidAmount: 0, discounts: 0, groups: {}, cashDiff: 0, aborted: 0 };
  }

  // Fügt einen Artikel hinzu. weight in kg (nur bei Gewichtsware).
  add(product, { qty = 1, weight = null, ref = null } = {}) {
    let amount;
    let unit = product.price;
    if (product.perKg) {
      const w = weight ?? 1;
      amount = Math.round(product.price * w);
      qty = 1;
      const line = { product, name: product.name, qty, weight: w, unit, amount, vat: product.vat, pfand: 0, ref };
      this.lines.push(line);
      return line;
    }
    amount = unit * qty;
    const line = { product, name: product.name, qty, weight: null, unit, amount, vat: product.vat, pfand: product.pfand * qty, ref };
    // Gleicher Artikel direkt hintereinander: Menge zusammenfassen wie an echten Kassen
    const last = this.lines[this.lines.length - 1];
    if (last && last.product === product && !product.perKg && !ref && !last.ref) {
      last.qty += qty;
      last.amount = last.unit * last.qty;
      last.pfand = product.pfand * last.qty;
      return last;
    }
    this.lines.push(line);
    return line;
  }

  voidLine(i) {
    const [line] = this.lines.splice(i, 1);
    if (line) {
      this.day.voids++;
      this.day.voidAmount += line.amount + line.pfand;
    }
    return line;
  }

  voidAll() {
    const old = this.lines;
    this.lines = [];
    this.discountPct = 0;
    if (old.length) this.day.aborted++;
    return old;
  }

  totals() {
    const groups = {};
    let goods = 0;
    let pfand = 0;
    for (const l of this.lines) {
      const g = (groups[l.vat] ??= { group: l.vat, rate: this.rate(l.vat), goods: 0, pfand: 0, discount: 0 });
      g.goods += l.amount;
      g.pfand += l.pfand;
      goods += l.amount;
      pfand += l.pfand;
    }
    let discount = 0;
    for (const g of Object.values(groups)) {
      g.discount = Math.round((g.goods * this.discountPct) / 100);
      discount += g.discount;
      g.gross = g.goods + g.pfand - g.discount;
      // Preise sind Bruttopreise: enthaltene Steuer herausrechnen
      g.tax = Math.round((g.gross * g.rate) / (100 + g.rate));
      g.net = g.gross - g.tax;
    }
    const total = goods + pfand - discount;
    return { groups: Object.values(groups).sort((a, b) => a.group.localeCompare(b.group)), goods, pfand, discount, total };
  }

  // Schließt den Bon ab. method: 'bar' | 'karte'. given in Cent (nur bar).
  // trueGiven: was der Kunde wirklich gegeben hat (für Kassendifferenz).
  pay(method, given = 0, trueGiven = given) {
    const t = this.totals();
    if (!this.lines.length) throw new Error('Keine Artikel auf dem Bon');
    if (method === 'bar' && given < t.total) throw new Error('Gegebener Betrag reicht nicht');
    const change = method === 'bar' ? given - t.total : 0;
    const now = this.now ? this.now() : new Date();
    const no = this.receiptNo++;
    const tse = this.tseCounter++;
    const text = this.receiptText(t, method, given, change, now, no, tse);
    this.day.receipts++;
    if (method === 'bar') {
      this.day.cash += t.total;
      // Differenz: Kunde gab trueGiven, Kassierer tippte given → Wechselgeld falsch
      this.day.cashDiff += trueGiven - given;
    } else this.day.card += t.total;
    this.day.discounts += t.discount;
    for (const g of t.groups) {
      const d = (this.day.groups[g.group] ??= { rate: g.rate, gross: 0, net: 0, tax: 0 });
      d.gross += g.gross; d.net += g.net; d.tax += g.tax;
    }
    const sold = this.lines;
    this.lines = [];
    this.discountPct = 0;
    return { totals: t, change, text, no, sold };
  }

  receiptText(t, method, given, change, now, no, tse) {
    const W = 40;
    const s = this.settings;
    const center = (x) => padL(x, Math.floor((W + x.length) / 2));
    const out = [];
    out.push(center(s.storeName), center(s.storeAddress), '-'.repeat(W));
    for (const l of this.lines) {
      out.push(`${pad(l.name, W - 13)} ${padL(euro(l.amount).replace(' €', ''), 9)} ${l.vat}`);
      if (l.weight != null) out.push(`  ${l.weight.toFixed(3).replace('.', ',')} kg x ${euro(l.unit)}/kg`);
      else if (l.qty > 1) out.push(`  ${l.qty} x ${euro(l.unit)}`);
      if (l.pfand) out.push(`${pad(`  Pfand ${l.qty} x ${euro(l.product.pfand)}`, W - 13)} ${padL(euro(l.pfand).replace(' €', ''), 9)} ${l.vat}`);
    }
    if (t.discount) out.push(`${pad(`Rabatt ${this.discountPct} %`, W - 13)} ${padL(euro(-t.discount).replace(' €', ''), 9)}`);
    out.push('-'.repeat(W));
    out.push(`${pad('SUMME EUR', W - 12)}${padL(euro(t.total).replace(' €', ''), 12)}`);
    out.push('='.repeat(W));
    if (method === 'bar') {
      out.push(`${pad('Gegeben BAR', W - 12)}${padL(euro(given).replace(' €', ''), 12)}`);
      out.push(`${pad('Rückgeld BAR', W - 12)}${padL(euro(change).replace(' €', ''), 12)}`);
    } else {
      out.push(`${pad('girocard', W - 12)}${padL(euro(t.total).replace(' €', ''), 12)}`);
      out.push('  Zahlung erfolgt · Beleg-Nr. ' + String(no).padStart(4, '0'));
    }
    out.push('');
    out.push(`${pad('MwSt', 8)}${padL('Netto', 10)}${padL('MwSt', 10)}${padL('Brutto', 12)}`);
    for (const g of t.groups) {
      const f = (c) => euro(c).replace(' €', '');
      out.push(`${pad(`${g.group} ${g.rate}%`, 8)}${padL(f(g.net), 10)}${padL(f(g.tax), 10)}${padL(f(g.gross), 12)}`);
    }
    out.push('');
    const d = now.toLocaleDateString('de-DE');
    const tm = now.toLocaleTimeString('de-DE');
    out.push(`${d} ${tm}  Bon ${String(no).padStart(4, '0')}`);
    out.push(`Kasse ${s.registerNo} · ${s.cashier}`);
    out.push(`TSE-Trans. ${tse} (Simulation)`);
    out.push('-'.repeat(W));
    out.push(center(s.receiptFooter));
    return out.join('\n');
  }

  zReport() {
    const d = this.day;
    const W = 40;
    const f = (c) => padL(euro(c), 14);
    const out = [`Z-BERICHT Nr. ${this.zNo}`, `Kasse ${this.settings.registerNo} · ${(this.now ? this.now() : new Date()).toLocaleString('de-DE')}`, '-'.repeat(W)];
    out.push(`${pad('Bons', 26)}${padL(String(d.receipts), 14)}`);
    for (const [k, g] of Object.entries(d.groups).sort()) {
      out.push(`${pad(`Umsatz ${k} ${g.rate}% brutto`, 26)}${f(g.gross)}`);
      out.push(`${pad(`  davon MwSt`, 26)}${f(g.tax)}`);
    }
    out.push(`${pad('Bar', 26)}${f(d.cash)}`, `${pad('Karte', 26)}${f(d.card)}`);
    out.push(`${pad('Gesamt', 26)}${f(d.cash + d.card)}`);
    out.push(`${pad('Rabatte', 26)}${f(d.discounts)}`);
    out.push(`${pad(`Stornos (${d.voids})`, 26)}${f(d.voidAmount)}`);
    out.push(`${pad('Abgebrochene Bons', 26)}${padL(String(d.aborted), 14)}`);
    out.push(`${pad('Kassendifferenz', 26)}${f(d.cashDiff)}`);
    this.zNo++;
    this.resetDay();
    return out.join('\n');
  }
}

// Welche Scheine/Münzen ein Kunde realistischerweise hinlegt
export function customerCash(total, rnd = Math.random) {
  const r = rnd();
  if (r < 0.2) return total; // passend
  const steps = [100, 200, 500, 1000, 2000, 5000, 10000];
  if (r < 0.45) { // auf nächsten Euro aufrunden
    return Math.ceil(total / 100) * 100 + (total % 100 === 0 ? 100 : 0);
  }
  for (const s of steps) if (s > total && (s >= 500 || r < 0.6)) return s;
  return Math.ceil(total / 5000) * 5000;
}
