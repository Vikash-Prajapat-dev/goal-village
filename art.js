// Village drawings. Every string here is fixed, so it is safe to use as markup.

const wrap = (body) => `<svg viewBox="0 0 100 80" aria-hidden="true">${body}</svg>`;
const ground = '<ellipse cx="50" cy="72" rx="46" ry="7" fill="#86b765"/>';

const shapes = {
  Tent: `<path d="M50 24 L82 70 H18 Z" fill="#e07b39"/><path d="M50 24 L62 70 H38 Z" fill="#a9521f"/>
    <path d="M50 24 V13" stroke="#5b3a22" stroke-width="2"/><path d="M50 13 L63 17 L50 21 Z" fill="#c0392b"/>`,
  Hut: `<rect x="28" y="44" width="44" height="28" fill="#c99b62"/><path d="M20 47 L50 20 L80 47 Z" fill="#8a5a2b"/>
    <rect x="44" y="54" width="12" height="18" fill="#5b3a22"/>`,
  House: `<rect x="62" y="18" width="9" height="20" fill="#8d8d8d"/><rect x="22" y="38" width="56" height="34" fill="#f2e3c6"/>
    <path d="M14 41 L50 12 L86 41 Z" fill="#b8453a"/><rect x="44" y="52" width="13" height="20" fill="#6d4527"/>
    <rect x="28" y="48" width="11" height="11" fill="#6fb3d9"/><rect x="62" y="48" width="11" height="11" fill="#6fb3d9"/>`,
  Landmark: `<rect x="26" y="36" width="48" height="36" fill="#c9ccd1"/><rect x="16" y="24" width="18" height="48" fill="#aeb3ba"/>
    <rect x="66" y="24" width="18" height="48" fill="#aeb3ba"/><path d="M13 26 L25 8 L37 26 Z" fill="#4a6fa5"/>
    <path d="M63 26 L75 8 L87 26 Z" fill="#4a6fa5"/><path d="M42 72 V58 a8 8 0 0 1 16 0 V72 Z" fill="#5b3a22"/>
    <path d="M50 36 V20" stroke="#5b3a22" stroke-width="2"/><path d="M50 20 L62 24 L50 28 Z" fill="#e0b01e"/>`,
};

const crack = '<path d="M52 34 L45 46 L55 53 L46 70" fill="none" stroke="#2b2b2b" stroke-width="3"/>';

const ruins = `<path d="M22 72 V46 L30 52 L36 40 L42 58 V72 Z" fill="#8f877c"/><path d="M62 72 V54 L70 48 L78 60 V72 Z" fill="#7c756b"/>
  <circle cx="48" cy="69" r="5" fill="#9b948a"/><circle cx="57" cy="71" r="4" fill="#857e74"/><path d="M36 70 L60 56" stroke="#5b3a22" stroke-width="4"/>`;

export const building = (tier, state) =>
  wrap(ground + (state === 'ruined' ? ruins : shapes[tier] + (state === 'cracked' ? crack : '')));

export const monument = wrap(`${ground}<rect x="36" y="58" width="28" height="14" fill="#aeb3ba"/>
  <path d="M34 20 H66 V30 a16 16 0 0 1 -32 0 Z" fill="#e0b01e"/><rect x="46" y="44" width="8" height="14" fill="#c99410"/>
  <path d="M34 24 H26 a10 10 0 0 0 12 12 M66 24 H74 a10 10 0 0 1 -12 12" fill="none" stroke="#e0b01e" stroke-width="4"/>`);
