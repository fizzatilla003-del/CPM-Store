import { api } from './api.js';
import { contactUrl, formatPrice, lotNumber } from './format.js';
import { app, back, go } from './main.js';
import { lot } from './scene.js';
import { haptic, openTelegram } from './telegram.js';
import { h, icon, photoOrBay, photoUrl, plate, videoPlayer } from './ui.js';

const SEARCH_FROM = 6;

function card(item) {
    return h('button', { class: `card ${item.status}`, type: 'button', onclick: () => { haptic('tap'); go('item', { id: item.id }); } },
        h('span', { class: 'card-photo' }, photoOrBay(item), plate(lotNumber(item.id)),
            item.video && h('span', { class: 'video-mark', role: 'img', 'aria-label': 'Videosi bor' }, icon('video', 16))),
        h('span', { class: 'card-name' }, item.name),
        item.status === 'sold'
            ? h('span', { class: 'card-price sold-label' }, 'Sotilgan')
            : h('span', { class: 'card-price' }, formatPrice(item.price, item.currency)));
}

export const banner = (settings) =>
    settings.banner ? h('img', { class: 'lot banner', src: photoUrl(settings.banner), alt: '' }) : lot();

export function homeScreen() {
    const { categories, items, admin, isAdmin, settings } = app.shop;
    const filter = app.homeFilter;
    const used = categories.filter((category) => items.some((item) => item.categoryId === category.id));
    if (!used.some((category) => category.id === filter.category)) filter.category = 0;

    const results = h('div', { 'aria-live': 'polite' });
    const tabs = h('div', { class: 'tabs', role: 'group', 'aria-label': 'Bo‘limlar' });

    function update() {
        const query = filter.query.trim().toLowerCase();
        const found = items.filter((item) =>
            (!filter.category || item.categoryId === filter.category) &&
            (!query || `${item.name} ${item.description} ${lotNumber(item.id)}`.toLowerCase().includes(query)));

        tabs.replaceChildren(...[{ id: 0, name: 'Hammasi' }, ...used].map((category) =>
            h('button', {
                type: 'button', class: 'tab', 'aria-pressed': String(category.id === filter.category),
                onclick: () => { filter.category = category.id; haptic('tap'); update(); },
            }, category.name)));

        if (found.length) results.replaceChildren(h('div', { class: `grid ${found.length < 3 ? 'few' : ''}` }, found.map(card)));
        else if (query) results.replaceChildren(h('div', { class: 'message' }, h('h2', {}, 'Hech narsa topilmadi'), h('p', {}, 'Boshqacha yozib ko‘ring yoki boshqa bo‘limni tanlang')));
        else results.replaceChildren(h('div', { class: 'message' },
            h('h2', {}, 'Parkovka hozircha bo‘sh'),
            h('p', {}, 'Yangi e’lonlar shu yerda chiqadi. Kerakli mashina yoki akkauntni admindan so‘rashingiz mumkin.'),
            h('button', { class: 'button primary', type: 'button', onclick: () => openTelegram(contactUrl(admin.username)) }, icon('send'), 'Adminga yozish')));
    }
    update();

    return h('main', { class: 'screen' },
        h('header', { class: 'topbar' },
            h('span', { class: 'wordmark' }, settings.name),
            isAdmin && h('button', { class: 'button small', type: 'button', onclick: () => go('admin', { tab: 'items' }) }, icon('settings', 16), 'Boshqaruv')),
        h('section', { class: 'hero' }, banner(settings),
            h('h1', {}, settings.title),
            settings.subtitle && h('p', {}, settings.subtitle)),
        items.length >= SEARCH_FROM && h('label', { class: 'search' }, icon('search'),
            h('input', { type: 'search', placeholder: 'Nomi yoki raqami', 'aria-label': 'Qidirish', value: filter.query, oninput: (event) => { filter.query = event.target.value; update(); } })),
        used.length > 1 && tabs,
        results);
}

function gallery(item) {
    const slides = item.photos.map((id, index) => h('img', { class: 'photo', src: photoUrl(id), alt: `${item.name}, ${index + 1}-rasm`, loading: index ? 'lazy' : 'eager' }));
    if (item.video) slides.unshift(videoPlayer(item.video, { poster: item.photos[0] && photoUrl(item.photos[0]), 'aria-label': `${item.name}, video` }));
    if (slides.length < 2) return h('div', { class: 'gallery single' }, slides[0] ?? photoOrBay(item));
    const counter = h('span', { class: 'counter', 'aria-hidden': 'true' }, `1/${slides.length}`);
    const track = h('div', {
        class: 'gallery', tabindex: 0, role: 'group', 'aria-label': item.video ? 'Video va rasmlar' : `${slides.length} ta rasm`,
        onscroll: () => { counter.textContent = `${Math.round(track.scrollLeft / track.clientWidth) + 1}/${slides.length}`; },
    }, slides);
    return h('div', { class: `gallery-box ${item.video ? 'has-video' : ''}` }, track, counter);
}

const backButton = () => h('button', { class: 'icon-button back', type: 'button', 'aria-label': 'Orqaga', onclick: back }, icon('back', 20));

export function itemScreen({ id }) {
    const { items, categories, admin, botUsername } = app.shop;
    const item = items.find((entry) => entry.id === id);
    if (!item) {
        return h('main', { class: 'screen' }, h('header', { class: 'topbar' }, backButton()),
            h('div', { class: 'message' }, h('h1', {}, 'E’lon topilmadi'), h('p', {}, 'U o‘chirilgan bo‘lishi mumkin'),
                h('button', { class: 'button primary', type: 'button', onclick: back }, 'Boshqa e’lonlar')));
    }
    const category = categories.find((entry) => entry.id === item.categoryId);
    const price = formatPrice(item.price, item.currency);

    function contact() {
        haptic('tap');
        // Telegram must open on the tap itself, so the admin is told in the background.
        api(`/items/${item.id}/contact`, { method: 'POST' }).catch(() => {});
        openTelegram(contactUrl(admin.username, item));
    }
    function share() {
        const link = `https://t.me/${botUsername}?startapp=item_${item.id}`;
        openTelegram(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(`${item.name}, ${price.replaceAll(' ', ' ')}`)}`);
    }

    return h('main', { class: 'screen with-bar' },
        h('header', { class: 'topbar' }, backButton(), h('span', { class: 'topbar-title' }, category?.name),
            h('button', { class: 'icon-button', type: 'button', 'aria-label': 'Ulashish', onclick: share }, icon('share', 20))),
        gallery(item),
        h('section', { class: 'details' },
            plate(lotNumber(item.id)),
            h('h1', {}, item.name),
            item.description && h('p', { class: 'description' }, item.description)),
        item.status === 'active' && h('section', { class: 'steps' },
            h('h2', {}, 'Qanday olinadi'),
            h('ol', {},
                h('li', {}, 'Pastdagi tugmani bosing, adminga tayyor xabar ochiladi'),
                h('li', {}, `To‘lov va topshirishni @${admin.username} bilan kelishasiz`),
                h('li', {}, 'Boshqa profillarga pul yubormang, sotuvchi faqat shu'))),
        h('footer', { class: 'bar' },
            h('div', { class: 'bar-price' }, h('span', {}, item.status === 'sold' ? 'Sotilgan' : 'Narxi'), h('strong', {}, price)),
            item.status === 'sold'
                ? h('button', { class: 'button', type: 'button', onclick: back }, 'Boshqalarini ko‘rish')
                : h('button', { class: 'button primary', type: 'button', onclick: contact }, icon('send'), 'Adminga yozish')));
}
