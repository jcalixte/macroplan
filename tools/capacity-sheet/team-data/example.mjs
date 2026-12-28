// Fictional data, used when team-data/local.mjs is absent. Same shape as the real file.
const d = (y, m, day) => new Date(Date.UTC(y, m - 1, day))

export default {
  org: "Exemple",
  output: "Macroplans-exemple.xlsx",
  axisStart: d(2026, 11, 23),
  periodStart: d(2027, 1, 4),
  periodEnd: d(2027, 2, 26),
  // Métier, type, lead / direction, product expert, total j-h, Backend, Frontend, iOS, Android
  capacity: [
    ["Paiement", "Sujet priorisé", "Alice Martin", "Paul", 15, 10, 0, 0],
    ["Catalogue", "Sujet priorisé", "Bruno Petit", "Nina", 25, 15, 0, 0],
    ["Boutique en ligne", "Métier", "Chloé Durand", "Nina, Omar", 48, 15, 22, 27],
    ["Merchandising", "Métier", "David Leroy", "Sara, Nina", 80, 26, 0, 0],
    ["Production", "Métier", "Emma Moreau", "Hugo", 120, 0, 0, 0],
    ["Édition", "Métier", "Fanny Simon", "Nina, Omar", 17, 6, 8, 8],
    ["Logistique", "Métier", "Gilles Laurent", "Paul", 28, 0, 0, 0],
    ["Magasins", "Métier", "Hélène Michel", "Nina", 23, 0, 5, 0],
    ["International", "Métier", "Inès Garcia", "Nina", 20, 4, 5, 5],
    ["Service client", "Métier", "Jules Roux", "Paul", 12, 2, 0, 0],
    ["Finance & juridique", "Métier", "Alice Martin", "Paul", 12, 2, 0, 0],
    ["Réseaux sociaux", "Métier", "Karim Fournier", "Léon", 0, 0, 0, 0],
  ],
  duos: [
    {
      tab: "Paiement",
      metier: "Paiement",
      lead: "Alice · Paul",
      rows: [
        {
          per: "Cadrage",
          step: "Brief métier",
          type: "Brief métier",
          start: d(2026, 11, 23),
          delivered: d(2026, 11, 30),
        },
        {
          per: "Cadrage",
          step: "Ateliers métier",
          type: "Ateliers métier",
          reest: "3",
          status: "On track",
        },
        {
          per: "Specs",
          step: "Écriture des specs & tickets",
          type: "Specs & tickets",
          start: d(2026, 12, 14),
          reest: "2",
          status: "On track",
        },
        {
          per: "EPIC 1",
          step: "Dev EPIC 1 : paiement en plusieurs fois",
          type: "Développement EPIC",
          start: d(2026, 12, 28),
          weeks: 2,
          status: "On track",
          load: [8, 5, 0, 0],
        },
        { per: "EPIC 1", step: "Tests EPIC 1", type: "Tests EPIC", status: "On track" },
        {
          per: "EPIC 2",
          step: "Dev EPIC 2 : remboursements",
          type: "Développement EPIC",
          start: d(2027, 1, 18),
          status: "On track",
          load: [7, 5, 0, 0],
        },
        { per: "EPIC 2", step: "Tests EPIC 2", type: "Tests EPIC", status: "On track" },
      ],
    },
  ],
}
