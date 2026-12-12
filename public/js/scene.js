// The parking lot at the top of the shop, seen from above.

const car = (x, { body, shade, stripe = '', spoiler = '' }) => `
  <g transform="translate(${x} 24)">
    <rect x="-2" y="5" width="50" height="106" rx="15" fill="#000" opacity=".28"/>
    <path d="M1 33h-4q-2 0-2 3v3h6zM45 33h4q2 0 2 3v3h-6z" fill="${shade}"/>
    <path d="M9 3Q23-2 37 3Q44 7 45 20V88Q45 100 38 104Q23 108 8 104Q1 100 1 88V20Q2 7 9 3Z" fill="${body}"/>
    <path d="M6 12Q23 4 40 12L38 33Q23 28 8 33Z" fill="#fff" opacity=".1"/>
    ${stripe}
    <path d="M6 36Q23 28 40 36L36 50Q23 46 10 50Z" fill="#14171b"/>
    <path d="M10 53Q23 49 36 53V76Q23 79 10 76Z" fill="${shade}"/>
    <path d="M5 42L8 52V75L5 81ZM41 42L38 52V75L41 81Z" fill="#14171b"/>
    <path d="M10 79Q23 82 36 79L39 90Q23 95 7 90Z" fill="#14171b"/>
    <path d="M12 39Q18 35 24 35L19 47Q14 48 12 49Z" fill="#fff" opacity=".12"/>
    <path d="M5 10Q7 5 13 4L12 8Q8 9 6 14ZM41 10Q39 5 33 4L34 8Q38 9 40 14Z" fill="#f6f1dc"/>
    <path d="M5 99L14 103V100L6 96ZM41 99L32 103V100L40 96Z" fill="#c8372d"/>
    ${spoiler}
  </g>`;

const stripes = '<path d="M17 1h4v34h-4zM25 1h4v34h-4zM17 50h4v28h-4zM25 50h4v28h-4zM17 92h4v13h-4zM25 92h4v13h-4z" fill="#f0efec"/>';
const wing = '<path d="M1 96h44v6H1z" fill="#14171b"/><path d="M10 92h2v5h-2zM34 92h2v5h-2z" fill="#14171b"/>';

const cars = [
    car(27, { body: '#d9dadb', shade: '#bfc1c4' }),
    car(107, { body: '#b5322a', shade: '#98271f', stripe: stripes }),
    car(267, { body: '#2f5d8c', shade: '#264c73', spoiler: wing }),
    car(427, { body: '#3f7352', shade: '#335e43' }),
    car(507, { body: '#e2e2de', shade: '#c9c9c4', spoiler: wing }),
];

const lines = Array.from({ length: 9 }, (_, index) => `<path d="M${10 + index * 80} 10v128" stroke="#e9e6dc" stroke-width="3" opacity=".75"/>`);

export function lot() {
    const box = document.createElement('div');
    box.className = 'lot';
    box.innerHTML = `
      <svg viewBox="0 0 580 170" preserveAspectRatio="xMinYMid slice" aria-hidden="true">
        <rect width="580" height="170" fill="#33363a"/>
        <path d="M0 10h580" stroke="#e9e6dc" stroke-width="3" opacity=".75"/>
        ${lines.join('')}
        <path d="M0 160h580" stroke="#f7c61b" stroke-width="4" stroke-dasharray="30 18"/>
        <g fill="#f7c61b"><path d="M205 48h16q14 0 14 14t-14 14h-7v18h-9zM214 57v11h6q6 0 6-5.500t-6-5.500z"/></g>
        ${cars.join('')}
      </svg>`;
    return box;
}
