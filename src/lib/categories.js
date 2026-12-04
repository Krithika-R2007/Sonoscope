import LABELS from '../data/yamnet-labels.json';

export { LABELS };

// Families used across the canvas, notebook, filters and report.
export const CATS = {
  bird: { name: 'Birds', one: 'Bird', color: [52, 128, 122], range: [1000, 10000], thr: 0.15 },
  insect: { name: 'Insects', one: 'Insect', color: [196, 152, 32], range: [2000, 16000], thr: 0.15 },
  amphibian: { name: 'Amphibians', one: 'Amphibian', color: [88, 132, 52], range: [200, 5000], thr: 0.15 },
  human: { name: 'Human', one: 'Human', color: [170, 88, 66], range: [80, 4000], thr: 0.15 },
  water: { name: 'Water', one: 'Water', color: [48, 146, 176], range: [200, 8000], thr: 0.15 },
  weather: { name: 'Weather', one: 'Weather', color: [70, 82, 112], range: [30, 2000], thr: 0.15 },
  machinery: { name: 'Machinery', one: 'Machinery', color: [96, 96, 96], range: [30, 3000], thr: 0.15 },
  vehicle: { name: 'Vehicles', one: 'Vehicle', color: [86, 72, 60], range: [30, 3000], thr: 0.15 },
  other: { name: 'Other', one: 'Other sound', color: [130, 104, 78], range: [60, 8000], thr: 0.25 },
};
export const CAT_ORDER = ['bird', 'insect', 'amphibian', 'human', 'water', 'weather', 'machinery', 'vehicle', 'other'];

// Category of each of the 521 YAMNet (AudioSet) classes, by index in the class map.
// null = ignored (silence, room acoustics, test tones, generic noise).
const R = (a, b, c, m) => { for (let i = a; i <= b; i++) m[i] = c; };
export const CLASS_CAT = (() => {
  const m = new Array(LABELS.length).fill('other');
  R(0, 66, 'human', m);
  R(67, 92, 'other', m); // domestic, farm and wild mammals
  R(93, 102, 'bird', m); // fowl: chickens, ducks, geese
  R(103, 105, 'other', m);
  R(106, 116, 'bird', m);
  R(117, 120, 'other', m);
  R(121, 126, 'insect', m);
  R(127, 128, 'amphibian', m);
  R(129, 131, 'other', m);
  R(132, 276, 'human', m); // music is human-made sound
  R(277, 281, 'weather', m);
  m[282] = 'water';
  R(283, 285, 'weather', m);
  R(286, 291, 'water', m);
  R(292, 293, 'other', m); // fire
  R(294, 336, 'vehicle', m);
  R(337, 347, 'machinery', m);
  R(348, 361, 'human', m); // doors, dishes, cooking
  m[362] = 'machinery'; m[363] = 'machinery';
  R(364, 366, 'water', m);
  m[367] = 'machinery';
  R(368, 369, 'human', m);
  m[370] = 'machinery'; m[371] = 'machinery';
  R(372, 375, 'human', m);
  m[376] = 'machinery';
  R(377, 397, 'human', m); // typing, telephones, alarms, sirens, whistles
  R(398, 419, 'machinery', m); // mechanisms, fans, tools
  R(420, 430, 'human', m); // explosions, gunshots, fireworks
  R(438, 450, 'water', m); // liquids
  m[482] = 'machinery'; m[490] = 'machinery'; m[510] = 'machinery'; m[517] = 'machinery';
  for (const i of [494, 495, 496, 498, 499, 500, 501, 502, 503, 504, 505, 506, 507, 508, 509, 511, 512, 513, 514, 515, 516, 520]) m[i] = null;
  m[518] = 'human'; m[519] = 'human';
  return m;
})();

// Broad parent labels. A more specific label is preferred when it scores nearly as well.
export const GENERIC = new Set([0, 67, 68, 81, 93, 103, 106, 121, 132, 133, 277, 282, 294, 300, 337, 398, 412, 438, 497]);

export const ENV_CLASSES = { indoor: [500, 501, 502], urban: [503], rural: [504] };
export const ENVIRONMENTS = [
  'Forest', 'Woodland edge', 'Wetland', 'Grassland', 'Coastal', 'Garden', 'Park',
  'Suburban', 'Urban', 'Rural', 'Indoor', 'Other',
];

export const rgba = ([r, g, b], a) => `rgba(${r},${g},${b},${a})`;
