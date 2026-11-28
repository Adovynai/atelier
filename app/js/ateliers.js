// The two rooms under one roof. Each room has its own name, look and words;
// shared stores are filtered by room in db.js, so nothing leaks between them.
export const ATELIERS = {
  perler: {
    id: 'perler', title: "L'atelier de Bia", subtitle: 'Fleurs de perles', catalogue: 'HERBARIUM · SAMLING I',
    short: 'Herbarium', lang: 'nn',
  },
  strikk: {
    id: 'strikk', title: 'Britas strikkestugu', subtitle: 'Garn, pinnar og minne', catalogue: 'STRIKKEBOKA · BAND I',
    short: 'Strikkestugu', lang: 'nn',
  },
};
export const ATELIER_IDS = Object.keys(ATELIERS);
