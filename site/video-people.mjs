// الشخصان في صورة مكالمة الفيديو: رسم متجهي عام لا يمثّل أحدًا بعينه. تستعمله render-shots.mjs.
const eye = (x, iris, id, lash = 0) => `<g transform="translate(${x} 8)">
  <clipPath id="${id}"><path d="M-12 1 C-8 -8 7 -9 12 0 C7 7 -7 8 -12 1z"/></clipPath>
  <g clip-path="url(#${id})"><rect x="-13" y="-10" width="26" height="20" fill="#FBF7F3"/><circle cy="-.5" r="7" fill="${iris}"/><circle cy="-.5" r="3.4" fill="#17100D"/><circle cx="2.4" cy="-3" r="1.9" fill="#fff"/><path d="M-13 -9 H13 V-5 Q0 -9 -13 -4z" fill="#5a3324" opacity=".28"/></g>
  <path d="M-12.500 1 C-8 -8.500 7 -9.500 12.500 0" fill="none" stroke="#2A1A14" stroke-width="${lash ? 3.2 : 2.2}" stroke-linecap="round"/>
  ${lash ? `<path d="M${lash * 12} 0 l${lash * 4.5} -4" stroke="#2A1A14" stroke-width="2.4" stroke-linecap="round"/>` : ""}
  <path d="M-10 -10 C-5 -14 6 -14 11 -9" fill="none" stroke="#8A4F36" stroke-width="1.3" opacity=".45" stroke-linecap="round"/></g>`;
const smile = (w, lip) => `<path d="M${-w} 46 Q0 54 ${w} 46 Q${w * 0.62} 61 0 61.500 Q${-w * 0.62} 61 ${-w} 46z" fill="#fff"/>
  <path d="M${-w * 0.7} 56.500 Q0 63 ${w * 0.7} 56.500 Q${w * 0.4} 61.500 0 62 Q${-w * 0.4} 61.500 ${-w * 0.7} 56.500z" fill="#8E3F3C"/>
  <path d="M${-w - 1} 45.500 Q${-w * 0.4} 48 0 50 Q${w * 0.4} 48 ${w + 1} 45.500" fill="none" stroke="${lip}" stroke-width="2.400" stroke-linecap="round"/>
  <path d="M${-w * 0.78} 57 Q0 68.500 ${w * 0.78} 57" fill="none" stroke="${lip}" stroke-width="3" stroke-linecap="round" opacity=".85"/>`;

export const personA = `<svg viewBox="0 0 320 680" width="320" height="680" style="display:block">
  <defs>
    <linearGradient id="va-wall" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#DCE4DF"/><stop offset=".6" stop-color="#B4C2BB"/><stop offset="1" stop-color="#82958D"/></linearGradient>
    <linearGradient id="va-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#BFE0F5"/><stop offset="1" stop-color="#FFF6E2"/></linearGradient>
    <radialGradient id="va-lamp"><stop offset="0" stop-color="#FFE9BE" stop-opacity=".95"/><stop offset="1" stop-color="#FFE9BE" stop-opacity="0"/></radialGradient>
    <linearGradient id="va-skin" x1="0" y1="0" x2="1" y2=".25"><stop offset="0" stop-color="#F6CDAE"/><stop offset=".6" stop-color="#EBB591"/><stop offset="1" stop-color="#D2936E"/></linearGradient>
    <linearGradient id="va-hair" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7A5038"/><stop offset=".5" stop-color="#543424"/><stop offset="1" stop-color="#362016"/></linearGradient>
    <linearGradient id="va-knit" x1="0" y1="0" x2="1" y2=".5"><stop offset="0" stop-color="#3F6E93"/><stop offset="1" stop-color="#1F3F5B"/></linearGradient>
    <radialGradient id="va-blush"><stop offset="0" stop-color="#E9805F" stop-opacity=".22"/><stop offset="1" stop-color="#E9805F" stop-opacity="0"/></radialGradient>
    <filter id="va-far" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="5"/></filter><filter id="va-soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter>
    <clipPath id="va-face"><path d="M-55 -20 C-57 30 -46 60 -20 77 Q0 88 20 77 C46 60 57 30 55 -20 C54 -66 -54 -66 -55 -20z"/></clipPath>
    <clipPath id="va-neck"><path d="M-29 50 H29 V100 Q0 134 -29 100z"/></clipPath>
  </defs>
  <rect width="320" height="680" fill="url(#va-wall)"/>
  <g filter="url(#va-far)">
    <rect x="-20" y="60" width="104" height="250" fill="#F4F2EC"/><rect x="-10" y="70" width="84" height="230" fill="url(#va-sky)"/><rect x="28" y="70" width="6" height="230" fill="#F4F2EC"/><rect x="-10" y="180" width="84" height="6" fill="#F4F2EC"/>
    <rect x="214" y="214" width="120" height="9" fill="#8C6446"/><rect x="226" y="164" width="13" height="50" fill="#C9654B"/><rect x="241" y="156" width="11" height="58" fill="#E3B65A"/><rect x="254" y="168" width="14" height="46" fill="#3F7F73"/><rect x="270" y="160" width="10" height="54" fill="#EDE6DA"/>
    <circle cx="300" cy="300" r="100" fill="url(#va-lamp)"/>
    <path d="M-4 420 C-20 360 0 330 14 312 C16 350 20 380 14 420z M10 420 C14 370 36 346 56 338 C52 374 36 402 18 424z" fill="#4C8A66"/><rect x="-14" y="414" width="52" height="60" rx="8" fill="#D98F68"/>
    <path d="M-10 500 Q160 440 330 500 V690 H-10z" fill="#5C7A70"/>
  </g>
  <g transform="translate(122 284)">
    <path d="M-30 92 C-58 110 -112 114 -132 158 C-148 200 -152 300 -152 420 H152 C152 300 148 200 132 158 C112 114 58 110 30 92z" fill="url(#va-knit)"/>
    
    <path d="M-29 50 H29 V100 Q0 134 -29 100z" fill="#DDA07B"/><g clip-path="url(#va-neck)"><ellipse cy="66" rx="46" ry="26" fill="#A9684A" opacity=".6" filter="url(#va-soft)"/></g>
    <path d="M-29 86 Q-29 124 0 125 Q29 124 29 86 Q38 88 41 95 Q36 139 0 140 Q-36 139 -41 95 Q-38 88 -29 86z" fill="#4C7DA4"/><path d="M-40 99 Q-34 140 0 141 Q34 140 40 99" fill="none" stroke="#1B3A54" stroke-width="1.500" opacity=".5"/>
    <ellipse cx="-56" cy="12" rx="10" ry="16" fill="#EDB995"/><ellipse cx="56" cy="12" rx="10" ry="16" fill="#CC8D68"/><path d="M-60 6 q7 4 3 15 M60 6 q-7 4 -3 15" fill="none" stroke="#A9684A" stroke-width="2" opacity=".6" stroke-linecap="round"/>
    <path d="M-55 -20 C-57 30 -46 60 -20 77 Q0 88 20 77 C46 60 57 30 55 -20 C54 -66 -54 -66 -55 -20z" fill="url(#va-skin)"/>
    <g clip-path="url(#va-face)"><path d="M-60 -34 Q-20 -30 0 -36 Q34 -28 60 -26 V-60 H-60z" fill="#8F5136" opacity=".5" filter="url(#va-soft)"/>
      <path d="M-56 24 C-46 52 -28 42 0 42 C28 42 46 52 56 24 V90 H-56z" fill="#6B412E" opacity=".17" filter="url(#va-soft)"/>
      <circle cx="-34" cy="32" r="18" fill="url(#va-blush)"/><circle cx="34" cy="32" r="18" fill="url(#va-blush)"/></g>
    ${eye(-23, "#5E7F6B", "va-e1")}${eye(23, "#5E7F6B", "va-e2")}
    <path d="M-38 -11 C-32 -19 -20 -20 -10 -14 C-20 -15 -30 -14 -38 -11z M38 -11 C32 -19 20 -20 10 -14 C20 -15 30 -14 38 -11z" fill="#452A1D" stroke="#452A1D" stroke-width="2.500" stroke-linejoin="round"/>
    <path d="M4 6 C5 18 11 26 10 32 Q6 38 0 37" fill="none" stroke="#B87350" stroke-width="2.400" stroke-linecap="round" opacity=".8"/><path d="M-9 33 q3 4 7 3" fill="none" stroke="#B87350" stroke-width="2.200" stroke-linecap="round" opacity=".7"/><path d="M-1 8 Q-2 20 -1 28" fill="none" stroke="#fff" stroke-width="4" opacity=".22" stroke-linecap="round"/>
    ${smile(20, "#BF6E5C")}<path d="M-26 41 q-4 5 -2 10 M26 41 q4 5 2 10" fill="none" stroke="#B87350" stroke-width="1.800" stroke-linecap="round" opacity=".6"/>
    <path d="M-59 4 C-70 -46 -56 -88 -12 -96 C34 -106 72 -78 59 4 Q55 8 51 5 C52 -10 51 -22 46 -34 C30 -30 0 -36 -18 -54 C-26 -40 -44 -34 -48 -18 C-50 -10 -51 -4 -51 5 Q-55 8 -59 4z" fill="url(#va-hair)"/>
    <path d="M-18 -54 C0 -74 26 -80 46 -66 M-24 -62 C-10 -82 14 -90 34 -82 M-50 -38 C-50 -60 -40 -74 -26 -80 M4 -44 C20 -54 38 -54 52 -44" fill="none" stroke="#A2735A" stroke-width="2" opacity=".45" stroke-linecap="round"/>
  </g>
</svg>`;

export const personB = `<svg viewBox="0 0 104 150" width="104" height="150" style="display:block">
  <defs>
    <linearGradient id="vb-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F3DFC9"/><stop offset="1" stop-color="#C79A78"/></linearGradient>
    <linearGradient id="vb-skin" x1="0" y1="0" x2="1" y2=".25"><stop offset="0" stop-color="#FAD6BC"/><stop offset=".65" stop-color="#F0BE9E"/><stop offset="1" stop-color="#DB9F7D"/></linearGradient>
    <linearGradient id="vb-hair" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#C98A4E"/><stop offset=".55" stop-color="#9A5F33"/><stop offset="1" stop-color="#6E4022"/></linearGradient>
    <linearGradient id="vb-top" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2FA083"/><stop offset="1" stop-color="#14634F"/></linearGradient>
    <radialGradient id="vb-blush"><stop offset="0" stop-color="#EF7F74" stop-opacity=".3"/><stop offset="1" stop-color="#EF7F74" stop-opacity="0"/></radialGradient>
    <filter id="vb-far" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2"/></filter>
  </defs>
  <rect width="104" height="150" fill="url(#vb-bg)"/>
  <g filter="url(#vb-far)"><rect x="72" y="12" width="26" height="34" fill="#FFF8EC"/><rect x="76" y="16" width="18" height="26" fill="#8FB7A8"/><path d="M4 74 C-4 46 6 34 12 26 C16 44 16 60 10 76z" fill="#5E9572"/></g>
  <g transform="translate(51 66) scale(.47)">
    <path d="M-58 -30 C-70 20 -84 60 -72 112 C-50 130 50 130 72 112 C84 60 70 20 58 -30z" fill="#7A4826"/>
    <path d="M-24 86 C-54 104 -92 108 -104 146 L-112 200 H112 L104 146 C92 108 54 104 24 86z" fill="url(#vb-top)"/>
    <path d="M-23 50 H23 V96 H-23z" fill="#DFA583"/><path d="M-23 66 Q0 98 23 66 V56 H-23z" fill="#B77654" opacity=".5"/>
    <path d="M-28 86 Q0 100 28 86 L31 106 Q0 122 -31 106z" fill="#39B392"/>
    <path d="M-51 -20 C-53 28 -40 56 -17 74 Q0 84 17 74 C40 56 53 28 51 -20 C50 -66 -50 -66 -51 -20z" fill="url(#vb-skin)"/>
    <circle cx="-31" cy="32" r="17" fill="url(#vb-blush)"/><circle cx="31" cy="32" r="17" fill="url(#vb-blush)"/>
    ${eye(-22, "#6B4A2E", "vb-e1", -1)}${eye(22, "#6B4A2E", "vb-e2", 1)}
    <path d="M-36 -11 Q-24 -19 -11 -13 M36 -11 Q24 -19 11 -13" fill="none" stroke="#7A4826" stroke-width="3.400" stroke-linecap="round"/>
    <path d="M-6 32 Q0 38 6 32" fill="none" stroke="#C07C5B" stroke-width="2.600" stroke-linecap="round"/>
    ${smile(18, "#CF5F62")}
    <path d="M6 -62 C-22 -50 -42 -28 -50 4 C-54 44 -48 74 -58 116 C-92 112 -86 66 -74 30 C-78 -46 -52 -98 4 -98 C58 -98 80 -46 74 30 C86 66 92 112 58 116 C48 74 54 44 50 4 C46 -24 30 -48 6 -62z" fill="url(#vb-hair)"/>
    <path d="M2 -66 C-34 -58 -56 -24 -62 26 C-66 56 -72 78 -68 100 M12 -66 C42 -56 58 -24 62 26 C66 56 72 78 68 100 M-4 -82 C-36 -76 -58 -46 -64 -8" fill="none" stroke="#EBB67C" stroke-width="2.500" opacity=".5" stroke-linecap="round"/>
  </g>
</svg>`;
