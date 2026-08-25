// Canonical data for the Men's Freshers' Inferno '26 portal.
// This is the single source of truth used by both the server (validation)
// and the frontend (rendering). Keep pool/sport names exactly as the rulebook.

const POOLS = [
  { id: "kshatriyas", name: "Kshatriyas", hall: "Hall-2",  accent: "#e8792b", logo: "kshatriyas.png" },
  { id: "aryans",     name: "Aryans",     hall: "Hall-3",  accent: "#d33a2c", logo: "aryans.png" },
  { id: "nawabs",     name: "Nawabs",     hall: "Hall-5",  accent: "#2b4fe8", logo: "nawabs.png" },
  { id: "marathas",   name: "Marathas",   hall: "Hall-12", accent: "#f0851f", logo: "marathas.png" },
  { id: "bhishmas",   name: "Bhishmas",   hall: "PG",      accent: "#c9a227", logo: null }
];

// 19 selectable sports (boys list from the PCR, minus March Past which is a
// pool-level parade, not an individual sign-up). Athletics counts as one sport.
const SPORTS = [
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
];

const MAX_SPORTS = 4;

module.exports = { POOLS, SPORTS, MAX_SPORTS };
