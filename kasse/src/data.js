// Stammdaten: Artikel und Standard-Einstellungen. Alle Geldbeträge in Cent.
// model: 'gltf:<Asset>:<Mesh>' nutzt einen echten 3D-Scan (Poly Haven, CC0), sonst eine Form aus products.js.
// unitKg: typisches Gewicht eines Stücks bei loser Ware (für die Waage).

export const PRODUCTS = [
  // Obst & Gemüse (Kisten im Eingangsbereich)
  { id: 'aepfel', plu: 4131, ean: '2141310000005', name: 'Äpfel Elstar lose', price: 249, cost: 140, vat: 'B', pfand: 0, model: 'gltf:food_apple_01', perKg: true, unitKg: 0.17, dept: 'obst', box: 20 },
  { id: 'bananen', plu: 4011, ean: '2140110000009', name: 'Bananen', price: 169, cost: 95, vat: 'B', pfand: 0, model: 'gltf:bananas:bananas_bunch', perKg: true, unitKg: 0.95, dept: 'obst', box: 8 },
  { id: 'zitronen', plu: 4053, ean: '2140530000001', name: 'Zitronen', price: 39, cost: 18, vat: 'B', pfand: 0, model: 'gltf:lemon', dept: 'obst', box: 20 },
  { id: 'avocado', plu: 4046, ean: '2140460000004', name: 'Avocado Hass', price: 99, cost: 55, vat: 'B', pfand: 0, model: 'gltf:food_avocado_01', dept: 'obst', box: 16 },
  { id: 'kiwi', plu: 4030, ean: '2140300000005', name: 'Kiwi grün', price: 35, cost: 16, vat: 'B', pfand: 0, model: 'gltf:food_kiwi_01', dept: 'obst', box: 24 },
  { id: 'zwiebeln', plu: 4093, ean: '2140930000006', name: 'Speisezwiebeln lose', price: 149, cost: 70, vat: 'B', pfand: 0, model: 'gltf:yellow_onion', perKg: true, unitKg: 0.12, dept: 'obst', box: 24 },
  { id: 'suesskartoffel', plu: 4816, ean: '2148160000008', name: 'Süßkartoffeln lose', price: 299, cost: 170, vat: 'B', pfand: 0, model: 'gltf:sweet_potato', perKg: true, unitKg: 0.28, dept: 'obst', box: 20 },
  // Backwaren
  { id: 'croissant', plu: 101, ean: '2001010000004', name: 'Buttercroissant', price: 69, cost: 28, vat: 'B', pfand: 0, model: 'gltf:croissant', dept: 'back', box: 24 },
  { id: 'broetchen', plu: 102, ean: '2001020000003', name: 'Burger-Brötchen', price: 39, cost: 14, vat: 'B', pfand: 0, model: 'gltf:hamburger_buns:hamburger_buns_02', dept: 'back', box: 24 },
  // Trockensortiment
  { id: 'nudeln', plu: 1, ean: '4008400101042', name: 'Spaghetti Nr. 5 500 g', price: 99, cost: 52, vat: 'B', pfand: 0, model: 'pasta', color: '#1d4fa0', accent: '#f2c84b', dept: 'trocken', box: 12 },
  { id: 'reis', plu: 2, ean: '4008400101059', name: 'Langkornreis 1 kg', price: 189, cost: 110, vat: 'B', pfand: 0, model: 'pack', color: '#d8402f', accent: '#ffffff', dept: 'trocken', box: 12 },
  { id: 'kaffee', plu: 3, ean: '4008400101080', name: 'Röstkaffee gemahlen 500 g', price: 549, cost: 360, vat: 'B', pfand: 0, model: 'coffee', color: '#2a1a12', accent: '#d9a441', dept: 'trocken', box: 12 },
  { id: 'schoko', plu: 4, ean: '4008400101103', name: 'Alpenmilch-Schokolade 100 g', price: 119, cost: 62, vat: 'B', pfand: 0, model: 'bar', color: '#7b3fa0', accent: '#ffffff', dept: 'trocken', box: 24 },
  { id: 'chips', plu: 5, ean: '4008400101110', name: 'Kartoffelchips Paprika 175 g', price: 169, cost: 88, vat: 'B', pfand: 0, model: 'chips', color: '#e8711c', accent: '#ffe14d', dept: 'trocken', box: 12 },
  { id: 'fisch', plu: 6, ean: '4006040101011', name: 'Makrelen in Öl 240 g', price: 179, cost: 96, vat: 'B', pfand: 0, model: 'gltf:russian_food_cans_01:russian_food_cans_01_can_fish', dept: 'trocken', box: 24 },
  { id: 'kondensmilch', plu: 7, ean: '4006040101028', name: 'Kondensmilch gezuckert 397 g', price: 129, cost: 70, vat: 'B', pfand: 0, model: 'gltf:russian_food_cans_01:russian_food_cans_01_can_cond', dept: 'trocken', box: 24 },
  { id: 'salz', plu: 8, ean: '4006040101035', name: 'Speisesalz 500 g', price: 59, cost: 25, vat: 'B', pfand: 0, model: 'gltf:russian_food_cans_01:russian_food_cans_01_salt_box', dept: 'trocken', box: 24 },
  // Getränke
  { id: 'wasser', plu: 9, ean: '4008400101066', name: 'Mineralwasser still 1,5 l', price: 49, cost: 21, vat: 'A', pfand: 25, model: 'bottle', color: '#9fd3f5', accent: '#1565c0', dept: 'getraenke', box: 12 },
  { id: 'cola', plu: 10, ean: '4008400101073', name: 'Cola 1,0 l', price: 129, cost: 68, vat: 'A', pfand: 25, model: 'bottle', color: '#2a120a', accent: '#d81f26', dept: 'getraenke', box: 12 },
  { id: 'rotwein', plu: 11, ean: '3263280110011', name: 'Bordeaux AOC rot 0,75 l', price: 499, cost: 290, vat: 'A', pfand: 0, model: 'gltf:wine_bottles_01:wine_bottles_01_bordeaux', dept: 'getraenke', box: 6 },
  { id: 'weisswein', plu: 12, ean: '4003301012128', name: 'Riesling trocken 0,75 l', price: 449, cost: 260, vat: 'A', pfand: 0, model: 'gltf:wine_bottles_01:wine_bottles_01_alsace', dept: 'getraenke', box: 6 },
  { id: 'sekt', plu: 13, ean: '4003301013132', name: 'Sekt trocken 0,75 l', price: 599, cost: 340, vat: 'A', pfand: 0, model: 'gltf:wine_bottles_01:wine_bottles_01_champagne', dept: 'getraenke', box: 6 },
  // Kühlung
  { id: 'milch', plu: 14, ean: '4008400101011', name: 'Frische Vollmilch 3,5 % 1 l', price: 119, cost: 74, vat: 'B', pfand: 0, model: 'carton', color: '#f4f6fa', accent: '#2a62c9', dept: 'kuehl', box: 12 },
  { id: 'butter', plu: 15, ean: '4008400101028', name: 'Deutsche Markenbutter 250 g', price: 229, cost: 149, vat: 'B', pfand: 0, model: 'butter', color: '#f6d64a', accent: '#1f7a3a', dept: 'kuehl', box: 20 },
  // Drogerie
  { id: 'wasch', plu: 16, ean: '4008400101127', name: 'Vollwaschmittel Pulver 1,35 kg', price: 499, cost: 290, vat: 'A', pfand: 0, model: 'pack', color: '#18a0a0', accent: '#ff7a00', dept: 'drogerie', box: 8 },
];

export const DEFAULT_SETTINGS = {
  storeName: 'Nachbarschaftsmarkt Kähler',
  storeAddress: 'Hauptstraße 12 · 24103 Kiel',
  receiptFooter: 'Vielen Dank für Ihren Einkauf!',
  registerNo: 1,
  cashier: 'Niklas',
  vatA: 19, // regulärer Steuersatz
  vatB: 7, // ermäßigter Steuersatz
  scannerBeep: true,
  cardDeclineRate: 5, // Prozent
  customerInterval: 16, // Sekunden zwischen neuen Kunden
  maxCustomers: 8,
  storeOpen: true,
  allowDiscount: true,
  maxDiscount: 20,
  quality: 'mittel', // hoch | mittel | niedrig
  traffic: true,
};

export function productById(id) {
  return PRODUCTS.find((p) => p.id === id);
}

// Lizenzen schalten Sortimente frei (wie in gängigen Supermarkt-Simulatoren): Ladenlevel + Preis in Cent
export const LICENSES = [
  { id: 'basis', name: 'Grundsortiment', level: 1, price: 0, products: ['aepfel', 'bananen', 'nudeln', 'reis', 'schoko', 'chips', 'wasser', 'cola', 'milch', 'broetchen', 'croissant'] },
  { id: 'vorrat', name: 'Kaffee & Konserven', level: 2, price: 40000, products: ['kaffee', 'fisch', 'kondensmilch', 'salz'] },
  { id: 'frische', name: 'Obst & Gemüse Plus', level: 2, price: 55000, products: ['zitronen', 'avocado', 'kiwi', 'zwiebeln', 'suesskartoffel'] },
  { id: 'molkerei', name: 'Molkerei', level: 3, price: 70000, products: ['butter'] },
  { id: 'drogerie', name: 'Drogerie', level: 4, price: 90000, products: ['wasch'] },
  { id: 'wein', name: 'Wein & Sekt', level: 5, price: 150000, products: ['rotwein', 'weisswein', 'sekt'] },
];
// Möbel, die im Baumodus gekauft und frei platziert werden können
export const FIXTURES = [
  { type: 'wand', name: 'Wandregal (einseitig)', level: 1, price: 25000 },
  { type: 'gondel', name: 'Gondelregal (doppelseitig)', level: 1, price: 40000 },
  { type: 'obst', name: 'Obsttisch (4 Kisten)', level: 2, price: 35000 },
  { type: 'kuehl', name: 'Kühlregal', level: 3, price: 90000 },
];
// Erfahrungspunkte bis zum nächsten Ladenlevel
export const LEVEL_XP = [0, 40, 120, 250, 450, 700, 1000, 1400, 1900, 2500];
