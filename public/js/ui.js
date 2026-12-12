// Small building blocks shared by the buyer and admin screens.

export function h(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
        if (value === undefined || value === null || value === false) continue;
        if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
        else if (key === 'class') node.className = value;
        else if (key === 'value') node.value = value;
        else node.setAttribute(key, value === true ? '' : value);
    }
    node.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
    return node;
}

// Lucide icons, 1.5 stroke.
const ICONS = {
    back: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
    search: '<path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/>',
    share: '<path d="M12 2v13"/><path d="m16 6-4-4-4 4"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/>',
    send: '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    settings: '<path d="M14 17H5"/><path d="M19 7h-9"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>',
    camera: '<path d="M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z"/><circle cx="12" cy="13" r="3"/>',
    trash: '<path d="M10 11v6"/><path d="M14 11v6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    video: '<path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
};

export function icon(name, size = 18) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const attributes = { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' };
    for (const [key, value] of Object.entries(attributes)) svg.setAttribute(key, value);
    svg.innerHTML = ICONS[name];
    return svg;
}

export const plate = (number) =>
    h('span', { class: 'plate', 'aria-label': `E’lon raqami ${number}` }, h('span', { class: 'plate-region' }, 'CP'), h('span', {}, number));

export const photoUrl = (id) => `/api/photos/${id}`;

export const videoPlayer = (id, props = {}) =>
    h('video', { class: 'photo', src: `/api/videos/${id}`, controls: true, playsinline: true, preload: 'metadata', ...props });

// A listing without a photo shows an empty parking bay.
export const photoOrBay = (item, props = {}) =>
    item.photos[0]
        ? h('img', { class: 'photo', src: photoUrl(item.photos[0]), alt: item.name, loading: 'lazy', decoding: 'async', ...props })
        : h('div', { class: 'photo bay', role: 'img', 'aria-label': 'Rasm qo‘yilmagan' });

let toastTimer;
export function toast(message) {
    const node = document.getElementById('toast');
    node.textContent = message;
    node.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.remove('visible'), 3200);
}

export function ask(title, details, action) {
    return new Promise((resolve) => {
        const dialog = h('dialog', { class: 'dialog', 'aria-label': title },
            h('h2', {}, title),
            h('p', {}, details),
            h('form', { method: 'dialog', class: 'dialog-actions' },
                h('button', { class: 'button', value: 'no' }, 'Bekor qilish'),
                h('button', { class: 'button danger', value: 'yes' }, action)));
        dialog.addEventListener('close', () => {
            dialog.remove();
            resolve(dialog.returnValue === 'yes');
        });
        document.body.append(dialog);
        dialog.showModal();
    });
}

export function timeAgo(iso) {
    const minutes = Math.floor((Date.now() - Date.parse(iso)) / 60000);
    if (minutes < 1) return 'hozirgina';
    if (minutes < 60) return `${minutes} daqiqa oldin`;
    if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} soat oldin`;
    const days = Math.floor(minutes / (24 * 60));
    if (days === 1) return 'kecha';
    if (days < 30) return `${days} kun oldin`;
    const date = new Date(iso);
    return [date.getDate(), date.getMonth() + 1, date.getFullYear()].map((part) => String(part).padStart(2, '0')).join('.');
}
