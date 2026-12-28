// Stress-test data for `TEST=1 node build.mjs out.xlsx`: a « Test » tab on the 8th métier whose steps break every rule, plus renforts, pauses and milestones.
// Only input cells are written, so the same fixture can be replayed on two versions of the generator to compare them.
const d = (y, m, day) => new Date(Date.UTC(y, m - 1, day))

const RETAIL_ROWS = [
  {
    per: "App",
    step: "Dev iOS",
    type: "Développement",
    start: d(2027, 1, 4),
    load: [0, 0, 30, 0],
  },
  { per: "App", step: "Recette", type: "Tests", with: "Dev iOS", load: [2, 0, 0, 0] },
  { per: "App", step: "Store", type: "Tests", weeks: 2, status: "Risque (avec mesure)" },
  {
    per: "Ajout X",
    step: "Dev X",
    type: "Développement",
    start: d(2027, 1, 18),
    scope: "Ajout - à valider",
    load: [0, 0, 4, 0],
  },
  {
    per: "Refus Y",
    step: "Dev Y",
    type: "Développement",
    start: d(2027, 1, 18),
    scope: "Ajout - refusé",
    reest: "3",
    load: [0, 0, 50, 0],
  },
  { per: "App", step: "Retour", type: "Tests" },
  {
    per: "Livré tôt",
    step: "A",
    type: "Brief métier",
    start: d(2026, 11, 23),
    weeks: 3,
    delivered: d(2026, 12, 2),
  },
  { per: "Livré tôt", step: "B", type: "Maquettes", weeks: 1, delivered: d(2026, 12, 23) },
  { per: "Livré tôt", step: "C", type: "Maquettes", reest: "2, 4" },
  {
    per: "Glisse",
    step: "G1",
    type: "Ateliers métier",
    start: d(2026, 12, 7),
    weeks: 2,
    load: [4, 0, 0, 0],
  },
  {
    per: "Glisse",
    step: "G2",
    type: "Specs & tickets",
    status: "Risque (sans mesure)",
    problem: "API pas prête",
    counter: "Bouchon",
  },
  {
    per: "Glisse",
    step: "G3",
    type: "Développement",
    start: d(2027, 3, 1),
    weeks: 2,
    reest: "3;5",
    status: "On track",
    problem: "Rien",
  },
  { per: "Glisse", step: "G4", type: "Tests", start: d(2027, 3, 15), with: "G1" },
  { per: "Glisse", step: "G5", type: "Tests", with: "Inexistante" },
  { per: "Glisse", step: "G6", type: "Tests", with: "G3", load: [0, 6, 0, 0] },
  { per: "Dup", step: "S", type: "Maquettes", start: d(2027, 2, 1) },
  { per: "Dup", step: "S", type: "Maquettes" },
  { per: "Sans début", step: "N1", type: "Maquettes", load: [1, 0, 0, 0] },
  { per: "Avec en premier", step: "F1", type: "Maquettes", start: d(2027, 2, 8), with: "S" },
  {
    per: "Ajout validé",
    step: "V1",
    type: "Type inconnu",
    start: d(2027, 2, 8),
    scope: "Ajout - validé",
    load: [3, 3, 0, 0],
  },
  { per: "Mix", step: "M1", type: "Développement", start: d(2027, 2, 15) },
  {
    per: "Mix",
    step: "M2",
    type: "Développement",
    scope: "Ajout - à valider",
    load: [0, 4, 0, 0],
  },
  {
    per: "Avant",
    step: "L1",
    type: "Tests",
    start: d(2027, 2, 1),
    delivered: d(2027, 1, 20),
    learning: "Livrer plus tôt",
  },
  {
    per: "Court",
    step: "K1",
    type: "Développement",
    start: d(2027, 1, 25),
    weeks: 3,
    reest: "2",
    load: [10, 0, 0, 5],
  },
  {
    per: "Fini",
    step: "Z1",
    type: "Brief métier",
    start: d(2026, 11, 23),
    weeks: 1,
    delivered: d(2026, 11, 25),
  },
  { per: "Incomplet" },
  {
    per: "Risque",
    step: "R1",
    type: "Maquettes",
    start: d(2027, 1, 11),
    weeks: 4,
    status: "Risque (avec mesure)",
    problem: "Charge",
    counter: "Renfort",
    load: [0, 0, 0, 12],
  },
  { per: "Orphelin", step: "O1", type: "Maquettes" },
  { per: "Orphelin", step: "O2", type: "Tests", load: [1, 0, 0, 0] },
  { per: "Orphelin", step: "O3", type: "Tests", with: "O1" },
  { per: "Suite", step: "T1", type: "Maquettes", with: "Dev iOS", load: [0, 2, 0, 0] },
  { per: "Suite", step: "T2", type: "Tests" },
]

const RETAIL_MILESTONES = [
  ["Go-live app", d(2027, 1, 27), "App, Ajout X"],
  ["Trop tôt", d(2026, 12, 23), "Livré tôt"],
  ["Inconnu", d(2027, 2, 10), "Nimporte"],
  ["Tenu", d(2026, 12, 2), "Fini"],
  ["Futur OK", d(2027, 4, 5), "Court ,Mix, Fini"],
  ["Futur KO", d(2027, 1, 18), "Glisse"],
  ["", d(2027, 2, 17), "App"],
  ["Sans date", null, "App"],
]

const PAUSES = [
  ["Gel de Noël", d(2026, 12, 21), d(2027, 1, 1)],
  ["Séminaire", d(2027, 2, 3), null],
  ["", d(2027, 1, 20), null],
  ["Sans date", null, null],
]

// m(i) = the i-th métier of the Capacité table, so the fixture works with any data file.
const renforts = (m) => [
  [
    d(2027, 1, 4),
    d(2027, 1, 11),
    "iOS",
    4,
    m(2),
    m(7),
    "Refonte panier décalée d'une semaine",
    "Directions des deux équipes",
    "Accepté",
  ],
  [d(2027, 1, 18), null, "iOS", 2, m(5), m(7), "", "", "À discuter"],
  [
    d(2027, 1, 25),
    d(2027, 2, 8),
    "Backend",
    6,
    m(6),
    m(0),
    "Étiquettes transporteur",
    "Direction logistique",
    "Accepté",
  ],
  [d(2027, 2, 1), d(2027, 1, 25), "Frontend", 3, m(7), m(7), "", "", "Refusé"],
  [null, null, "Android", 2, m(9), "", "", "", ""],
  [
    d(2027, 1, 12),
    d(2027, 1, 14),
    "Backend",
    2.5,
    m(0),
    m(7),
    "Tests de charge",
    "Lead",
    "Accepté",
  ],
  [d(2027, 2, 8), d(2027, 2, 15), "Frontend", 2, m(3), m(0), "", "", "Accepté"],
  [d(2027, 2, 15), d(2027, 3, 12), "Android", 8, "Équipe inconnue", m(7), "Rien", "", "Accepté"],
  [d(2027, 3, 8), d(2027, 3, 15), "Backend", 2, m(6), m(7), "Après la période", "Lead", "Accepté"],
]

export default function applyFixture({
  wb,
  buildBinome,
  params,
  arb,
  conso,
  metiers,
  firstFreeTab,
}) {
  const m = (i) => metiers[i]
  const tab = wb.addWorksheet("Test")
  buildBinome(tab, { title: "Test", metier: m(7), lead: "", rows: RETAIL_ROWS })
  RETAIL_ROWS.forEach((row, i) => {
    const r = 9 + i
    if (row.problem) tab.getCell(`AU${r}`).value = row.problem
    if (row.counter) tab.getCell(`AV${r}`).value = row.counter
    if (row.learning) tab.getCell(`AW${r}`).value = row.learning
  })
  RETAIL_MILESTONES.forEach((m, i) =>
    m.forEach((v, j) => v !== null && v !== "" && (tab.getCell(53 + i, j + 1).value = v)),
  )

  params.getCell("B4").value = d(2027, 1, 13)
  params.getCell("B6").value = process.env.AJOUTS ?? "Non"
  // A bridge day inside the capacity period: its week gets 4/5 of a week's capacity.
  params.getCell("A70").value = "Pont de test"
  params.getCell("B70").value = d(2027, 1, 15)
  PAUSES.forEach((p, i) =>
    p.forEach((v, j) => v !== null && v !== "" && (params.getCell(24 + i, j + 1).value = v)),
  )
  renforts(m).forEach((row, i) =>
    row.forEach((v, j) => v !== null && v !== "" && (arb.getCell(6 + i, j + 1).value = v)),
  )
  ;["Test", "Inexistant", "_Modèle"].forEach(
    (name, i) => (conso.getCell(`A${firstFreeTab + i}`).value = name),
  )
}
