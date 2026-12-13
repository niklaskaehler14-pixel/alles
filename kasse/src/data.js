// Stammdaten: Artikel und Standard-Einstellungen. Alle Geldbeträge in Cent.

export const PRODUCTS = [
  { id: 'milch', plu: 1, ean: '4008400101011', name: 'Vollmilch 3,5% 1 l', price: 119, cost: 74, vat: 'B', pfand: 0, shape: 'carton', color: '#f4f6fa', accent: '#2a62c9', box: 12 },
  { id: 'butter', plu: 2, ean: '4008400101028', name: 'Deutsche Markenbutter 250 g', price: 229, cost: 149, vat: 'B', pfand: 0, shape: 'brick', color: '#f6d64a', accent: '#1f7a3a', box: 12 },
  { id: 'toast', plu: 3, ean: '4008400101035', name: 'Buttertoast 500 g', price: 149, cost: 85, vat: 'B', pfand: 0, shape: 'loaf', color: '#e9c58a', accent: '#c0392b', box: 12 },
  { id: 'nudeln', plu: 4, ean: '4008400101042', name: 'Spaghetti 500 g', price: 99, cost: 52, vat: 'B', pfand: 0, shape: 'tall', color: '#1d4fa0', accent: '#f2c84b', box: 12 },
  { id: 'reis', plu: 5, ean: '4008400101059', name: 'Langkornreis 1 kg', price: 189, cost: 110, vat: 'B', pfand: 0, shape: 'pack', color: '#d8402f', accent: '#ffffff', box: 12 },
  { id: 'wasser', plu: 6, ean: '4008400101066', name: 'Mineralwasser 1,5 l', price: 49, cost: 21, vat: 'A', pfand: 25, shape: 'bottle', color: '#9fd3f5', accent: '#1565c0', box: 12 },
  { id: 'cola', plu: 7, ean: '4008400101073', name: 'Cola 1 l', price: 129, cost: 68, vat: 'A', pfand: 25, shape: 'bottle', color: '#3a1a10', accent: '#d81f26', box: 12 },
  { id: 'kaffee', plu: 8, ean: '4008400101080', name: 'Röstkaffee gemahlen 500 g', price: 549, cost: 360, vat: 'B', pfand: 0, shape: 'brick', color: '#5a3a22', accent: '#e8b14a', box: 12 },
  { id: 'aepfel', plu: 9, ean: '2100090000000', name: 'Äpfel Elstar lose', price: 249, cost: 140, vat: 'B', pfand: 0, shape: 'fruit', color: '#c8312a', accent: '#7fb33a', box: 12, perKg: true },
  { id: 'schoko', plu: 10, ean: '4008400101103', name: 'Vollmilchschokolade 100 g', price: 119, cost: 62, vat: 'B', pfand: 0, shape: 'bar', color: '#7b3fa0', accent: '#ffffff', box: 12 },
  { id: 'chips', plu: 11, ean: '4008400101110', name: 'Kartoffelchips Paprika 175 g', price: 169, cost: 88, vat: 'B', pfand: 0, shape: 'chips', color: '#e8711c', accent: '#ffe14d', box: 12 },
  { id: 'wasch', plu: 12, ean: '4008400101127', name: 'Vollwaschmittel 1,35 kg', price: 499, cost: 290, vat: 'A', pfand: 0, shape: 'pack', color: '#18a0a0', accent: '#ff7a00', box: 12 },
];

export const DEFAULT_SETTINGS = {
  storeName: 'Nachbarschaftsmarkt Kähler',
  storeAddress: 'Hauptstraße 12 · 24103 Kiel',
  receiptFooter: 'Vielen Dank für Ihren Einkauf!',
  registerNo: 1,
  cashier: 'Kasse 1 – Niklas',
  vatA: 19, // regulärer Steuersatz
  vatB: 7, // ermäßigter Steuersatz
  scannerBeep: true,
  cardDeclineRate: 5, // Prozent
  customerInterval: 18, // Sekunden zwischen neuen Kunden
  maxCustomers: 6,
  storeOpen: true,
  allowDiscount: true,
  maxDiscount: 20,
};

// Belegung der Regalseiten: Regal-Index * 2 + Seite (0 = vorne/+z, 1 = hinten/-z)
export const DEFAULT_FACES = [
  'wasch', 'chips', // Regal 0
  'nudeln', 'reis', // Regal 1
  'kaffee', 'schoko', // Regal 2
  'wasser', 'cola', // Regal 3
  'toast', 'aepfel', // Regal 4
  'milch', 'butter', // Kühlregal
];

export function productById(id) {
  return PRODUCTS.find((p) => p.id === id);
}
