// Village drawings. Every string here is fixed, so it is safe to use as markup.

const wrap = (body) => `<svg viewBox="0 0 100 80" aria-hidden="true">${body}</svg>`;
const ground = '<ellipse cx="50" cy="72" rx="46" ry="7" fill="#86b765"/>';

// The shape grows with the streak; its roof takes the colour of the habit's place.
const shapes = {
  Tent: (roof) => `<path d="M50 24 L82 70 H18 Z" fill="${roof}"/><path d="M50 24 L62 70 H38 Z" fill="#000" opacity=".25"/>
    <path d="M50 24 V13" stroke="#5b3a22" stroke-width="2"/><path d="M50 13 L63 17 L50 21 Z" fill="${roof}"/>`,
  Hut: (roof) => `<rect x="28" y="44" width="44" height="28" fill="#c99b62"/><path d="M20 47 L50 20 L80 47 Z" fill="${roof}"/>
    <rect x="44" y="54" width="12" height="18" fill="#5b3a22"/>`,
  House: (roof) => `<rect x="62" y="18" width="9" height="20" fill="#8d8d8d"/><rect x="22" y="38" width="56" height="34" fill="#f2e3c6"/>
    <path d="M14 41 L50 12 L86 41 Z" fill="${roof}"/><rect x="44" y="52" width="13" height="20" fill="#6d4527"/>
    <rect x="28" y="48" width="11" height="11" fill="#6fb3d9"/><rect x="62" y="48" width="11" height="11" fill="#6fb3d9"/>`,
  Landmark: (roof) => `<rect x="26" y="36" width="48" height="36" fill="#c9ccd1"/><rect x="16" y="24" width="18" height="48" fill="#aeb3ba"/>
    <rect x="66" y="24" width="18" height="48" fill="#aeb3ba"/><path d="M13 26 L25 8 L37 26 Z" fill="${roof}"/>
    <path d="M63 26 L75 8 L87 26 Z" fill="${roof}"/><path d="M42 72 V58 a8 8 0 0 1 16 0 V72 Z" fill="#5b3a22"/>
    <path d="M50 36 V20" stroke="#5b3a22" stroke-width="2"/><path d="M50 20 L62 24 L50 28 Z" fill="#e0b01e"/>`,
};

// One place per habit icon. The prop stands in the yard to the left of the building.
const places = {
  '💪': { name: 'Training yard', roof: '#c0392b', prop: `<rect x="5" y="62" width="22" height="3" fill="#555"/>
    <rect x="3" y="56" width="5" height="15" rx="1.5" fill="#333"/><rect x="24" y="56" width="5" height="15" rx="1.5" fill="#333"/>` },
  '📚': { name: 'Library', roof: '#2f6f8f', prop: `<rect x="5" y="66" width="22" height="6" fill="#2f6f8f"/>
    <rect x="7" y="60" width="20" height="6" fill="#b8453a"/><rect x="5" y="54" width="19" height="6" fill="#4f8a3d"/>
    <path d="M9 54 v18" stroke="#f2e3c6" stroke-width="2"/>` },
  '🏃': { name: 'Running track', roof: '#e07b39', prop: `<path d="M7 72 V42" stroke="#5b3a22" stroke-width="2.5"/>
    <rect x="8" y="43" width="18" height="12" fill="#fff"/>
    <path d="M8 43h6v4h-6z M20 43h6v4h-6z M14 47h6v4h-6z M8 51h6v4h-6z M20 51h6v4h-6z" fill="#222"/>` },
  '💧': { name: 'Well', roof: '#3a86c8', prop: `<rect x="7" y="60" width="18" height="12" fill="#9aa0a8"/>
    <ellipse cx="16" cy="60" rx="9" ry="3" fill="#4aa3df"/><path d="M8 60 V46 M24 60 V46" stroke="#5b3a22" stroke-width="2"/>
    <path d="M3 49 L16 39 L29 49 Z" fill="#8a5a2b"/>` },
  '🧘': { name: 'Shrine', roof: '#8e5fa8', prop: `<rect x="11" y="68" width="12" height="4" fill="#8f949c"/>
    <rect x="14" y="56" width="6" height="12" fill="#aeb3ba"/><rect x="9" y="46" width="16" height="11" fill="#c9ccd1"/>
    <rect x="14" y="49" width="6" height="6" fill="#f5c04a"/><path d="M5 47 L17 37 L29 47 Z" fill="#8f949c"/>` },
  '😴': { name: 'Inn', roof: '#3d4f86', prop: `<path d="M7 72 V42 M7 45 H27" fill="none" stroke="#5b3a22" stroke-width="2.5"/>
    <rect x="10" y="48" width="17" height="15" rx="2" fill="#2c3e66"/>
    <path d="M20 51 a5 5 0 1 0 4 8 a6 6 0 0 1 -4 -8 Z" fill="#f5d76e"/>` },
  '💻': { name: 'Workshop', roof: '#5f6b78', prop: `<path d="M16 47v25M4 60h24M7 51l18 18M25 51l-18 18" stroke="#7f8c9a" stroke-width="4"/>
    <circle cx="16" cy="60" r="9" fill="#7f8c9a"/><circle cx="16" cy="60" r="4" fill="#f4f0e6"/>` },
  '🥗': { name: 'Farm', roof: '#4f8a3d', prop: `<rect x="3" y="64" width="27" height="8" rx="2" fill="#7a4e2d"/>
    <circle cx="9" cy="62" r="4" fill="#5aa845"/><circle cx="17" cy="60" r="5" fill="#4f9a3d"/>
    <circle cx="25" cy="62" r="4" fill="#5aa845"/><circle cx="17" cy="59" r="2" fill="#e0503a"/>` },
  '🚭': { name: 'Garden', roof: '#c75b86', prop: `<rect x="14" y="56" width="4" height="16" fill="#7a4e2d"/>
    <circle cx="16" cy="49" r="12" fill="#4f9a3d"/><circle cx="11" cy="46" r="2" fill="#f7c6d9"/>
    <circle cx="20" cy="52" r="2" fill="#f7c6d9"/><circle cx="19" cy="43" r="2" fill="#f7c6d9"/>` },
  '📵': { name: 'Quiet grove', roof: '#2f6b4f', prop: `<rect x="10" y="66" width="4" height="6" fill="#7a4e2d"/>
    <rect x="21" y="67" width="4" height="5" fill="#7a4e2d"/><path d="M12 40 L22 66 H2 Z" fill="#2f6b4f"/>
    <path d="M23 50 L31 68 H15 Z" fill="#3f8463"/>` },
};

const home = { name: 'Home', roof: '#b8453a', prop: '' };
const placeFor = (icon) => (Object.hasOwn(places, icon) ? places[icon] : home);

export const buildingName = (icon) => placeFor(icon).name;
export const buildingLabel = (icon, tier) => `${buildingName(icon)} · ${tier}`;

const crack = '<path d="M52 34 L45 46 L55 53 L46 70" fill="none" stroke="#2b2b2b" stroke-width="3"/>';

const ruins = `<path d="M22 72 V46 L30 52 L36 40 L42 58 V72 Z" fill="#8f877c"/><path d="M62 72 V54 L70 48 L78 60 V72 Z" fill="#7c756b"/>
  <circle cx="48" cy="69" r="5" fill="#9b948a"/><circle cx="57" cy="71" r="4" fill="#857e74"/><path d="M36 70 L60 56" stroke="#5b3a22" stroke-width="4"/>`;

export function building(tier, state, icon) {
  const { roof, prop } = placeFor(icon);
  const body = state === 'ruined' ? ruins : shapes[tier](roof) + (state === 'cracked' ? crack : '');
  // Shrunk towards the right to leave room for the prop.
  return wrap(`${ground}<g transform="translate(20 10.1) scale(.86)">${body}</g>${prop}`);
}

export const monument = wrap(`${ground}<rect x="36" y="58" width="28" height="14" fill="#aeb3ba"/>
  <path d="M34 20 H66 V30 a16 16 0 0 1 -32 0 Z" fill="#e0b01e"/><rect x="46" y="44" width="8" height="14" fill="#c99410"/>
  <path d="M34 24 H26 a10 10 0 0 0 12 12 M66 24 H74 a10 10 0 0 1 -12 12" fill="none" stroke="#e0b01e" stroke-width="4"/>`);
