// Canonical data for the Freshers' Inferno '26 portal.
// This is the single source of truth used by both the server (validation)
// and the frontend (rendering). Keep pool/sport names exactly as the rulebook.
//
// The event has two divisions — Men's and Women's — each with its own pools
// and sport list. Everything downstream (form, dashboard, exports) is driven
// off this DIVISIONS array, so adding/editing a division happens here only.

const MAX_SPORTS = 4;

const DIVISIONS = [
  {
    id: "mens",
    label: "Men's",
    maxSports: MAX_SPORTS,
    pools: [
      { id: "kshatriyas", name: "Kshatriyas", hall: "Hall-2",  accent: "#e8792b", logo: "kshatriyas.png" },
      { id: "aryans",     name: "Aryans",     hall: "Hall-3",  accent: "#d33a2c", logo: "aryans.png" },
      { id: "nawabs",     name: "Nawabs",     hall: "Hall-5",  accent: "#2b4fe8", logo: "nawabs.png" },
      { id: "marathas",   name: "Marathas",   hall: "Hall-12", accent: "#f0851f", logo: "marathas.png" },
      { id: "bhishmas",   name: "Bhishmas",   hall: "PG",      accent: "#c9a227", logo: null }
    ],
    // 19 selectable sports (boys list from the PCR, minus March Past which is a
    // pool-level parade, not an individual sign-up). Athletics counts as one sport.
    sports: [
      "Athletics",
      "Aquatics",
      "Volleyball",
      "Basketball",
      "Cricket",
      "Football",
      "Hockey",
      "Table Tennis",
      "Lawn Tennis",
      "Badminton",
      "Squash",
      "Powerlifting",
      "Chess",
      "Tug of War",
      "Arm Wrestling",
      "E-Sports",
      "UFC",
      "Taekwondo",
      "Carrom"
    ]
  },
  {
    id: "womens",
    label: "Women's",
    maxSports: MAX_SPORTS,
    pools: [
      { id: "padmavati", name: "Padmavati", hall: "", accent: "#d6336c", logo: null },
      { id: "jodhabai",  name: "Jodhabai",  hall: "", accent: "#7048e8", logo: null },
      { id: "laxmibai",  name: "Laxmibai",  hall: "", accent: "#0ca678", logo: null }
    ],
    // 13 selectable sports for the women's division.
    sports: [
      "Athletics",
      "Aquatics",
      "Badminton",
      "Squash",
      "Table Tennis",
      "Lawn Tennis",
      "Volleyball",
      "Football",
      "Chess",
      "Carrom",
      "UFC",
      "Basketball",
      "Taekwondo"
    ]
  }
];

module.exports = { DIVISIONS, MAX_SPORTS };
