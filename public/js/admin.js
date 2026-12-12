import { api, photoFromVideo, uploadPhoto, uploadVideo } from './api.js';
import { formatPrice, lotNumber } from './format.js';
import { app, back, go, refreshShop, replace } from './main.js';
import { banner } from './shop.js';
import { guardClosing, haptic, openTelegram } from './telegram.js';
import { ask, h, icon, photoOrBay, photoUrl, plate, timeAgo, toast, videoPlayer } from './ui.js';

const MAX_PHOTOS = 6;
const STATUS = { active: 'Sotuvda', sold: 'Sotilgan', hidden: 'Yashirin' };
const EMPTY = {
    active: 'Sotuvda e’lon yo‘q. Birinchisini qo‘shing, u darhol do‘konda ko‘rinadi.',
    sold: 'Sotilgan e’lonlar shu yerda turadi.',
    hidden: 'Yashirilgan e’lonlarni xaridorlar ko‘rmaydi. Ular shu yerda turadi.',
};

async function reload() {
    const [admin] = await Promise.all([api('/admin/state'), refreshShop()]);
    app.admin = admin;
}

async function attempt(work, success) {
    try {
        await work();
        haptic('success');
        if (success) toast(success);
        return true;
    } catch (error) {
        haptic('error');
        toast(error.message);
        return false;
    }
}

function markUnsaved() {
    if (app.leave) return;
    guardClosing(true);
    app.leave = async () => {
        const leaving = await ask('Saqlanmagan o‘zgarishlar bor', 'Chiqsangiz, kiritganlaringiz yo‘qoladi.', 'Saqlamay chiqish');
        if (leaving) guardClosing(false);
        return leaving;
    };
}

async function finish(message) {
    app.leave = null;
    guardClosing(false);
    await reload().catch(() => {});
    haptic('success');
    toast(message);
    back();
}

const field = (label, control, hint) => h('label', { class: 'field' }, h('span', {}, label), control, hint && h('small', {}, hint));

const topbar = (title, ...actions) =>
    h('header', { class: 'topbar' },
        h('button', { class: 'icon-button back', type: 'button', 'aria-label': 'Orqaga', onclick: back }, icon('back', 20)),
        h('h1', { class: 'topbar-title' }, title), ...actions);

const choice = (options, value, onchange, label) => {
    const group = h('div', { class: 'choice', role: 'radiogroup', 'aria-label': label });
    const name = `choice-${label}`;
    group.append(...options.map(([key, text]) => {
        const input = h('input', { type: 'radio', name, value: key, onchange: () => onchange(key) });
        input.checked = key === value;
        return h('label', {}, input, h('span', {}, text));
    }));
    return group;
};

// Panel: listings, buyer requests, categories

export function adminScreen(view) {
    const body = h('div', { class: 'admin-body' }, h('p', { class: 'muted', role: 'status' }, 'Yuklanmoqda…'));
    const tabs = h('div', { class: 'tabs underline', role: 'group', 'aria-label': 'Boshqaruv bo‘limlari' });
    let tab = view.tab ?? 'items';
    let status = view.status ?? 'active';

    const renderers = { items: renderItems, leads: renderLeads, categories: renderCategories };

    function draw() {
        const waiting = app.admin.leads.filter((lead) => !lead.done).length;
        tabs.replaceChildren(...[['items', 'E’lonlar'], ['leads', 'So‘rovlar', waiting], ['categories', 'Bo‘limlar']].map(([key, text, count]) =>
            h('button', {
                class: 'tab', type: 'button', 'aria-pressed': String(tab === key),
                onclick: () => { tab = key; replace({ tab }); draw(); },
            }, text, count ? h('span', { class: 'badge' }, String(count)) : null)));
        body.replaceChildren(...renderers[tab]());
    }

    const run = async (work, success) => {
        body.inert = true; // No second tap while the first one is still saving.
        const done = await attempt(async () => { await work(); await reload(); }, success);
        body.inert = false;
        if (done) draw();
    };

    function renderItems() {
        const { items } = app.admin;
        const shown = items.filter((item) => item.status === status);
        const count = (key) => items.filter((item) => item.status === key).length;
        return [
            h('button', { class: 'button primary wide', type: 'button', onclick: () => go('edit') }, icon('plus'), 'Yangi e’lon'),
            h('button', { class: 'button wide', type: 'button', onclick: () => go('design') }, icon('camera'), 'Do‘kon yuqori qismi'),
            choice(Object.entries(STATUS).map(([key, text]) => [key, `${text} ${count(key)}`]), status, (key) => { status = key; replace({ status }); draw(); }, 'Holat'),
            shown.length
                ? h('ul', { class: 'rows' }, shown.map((item) =>
                    h('li', { class: 'row' },
                        h('button', { class: 'row-main', type: 'button', 'aria-label': `${item.name}, tahrirlash`, onclick: () => go('edit', { id: item.id }) },
                            photoOrBay(item, { alt: '' }),
                            h('span', { class: 'row-text' },
                                h('span', { class: 'row-name' }, item.name),
                                h('span', { class: 'row-meta' }, `${formatPrice(item.price, item.currency)} · №${lotNumber(item.id)}`))),
                        h('button', {
                            class: 'button small', type: 'button',
                            onclick: () => run(
                                () => api(`/admin/items/${item.id}`, { method: 'PATCH', body: { status: item.status === 'active' ? 'sold' : 'active' } }),
                                item.status === 'active' ? 'Sotildi deb belgilandi' : 'Yana sotuvda'),
                        }, item.status === 'active' ? 'Sotildi' : 'Sotuvga'))))
                : h('p', { class: 'empty' }, EMPTY[status]),
        ];
    }

    function renderLeads() {
        const { leads } = app.admin;
        if (!leads.length) return [h('p', { class: 'empty' }, 'Xaridor “Adminga yozish” tugmasini bossa, kim va nima so‘ragani shu yerda ko‘rinadi. Bot ham sizga xabar yuboradi.')];
        const ordered = [...leads].sort((a, b) => a.done - b.done || b.id - a.id);
        return [h('ul', { class: 'rows' }, ordered.map((lead) =>
            h('li', { class: `row lead ${lead.done ? 'done' : ''}` },
                h('div', { class: 'row-text' },
                    h('span', { class: 'row-name' }, lead.userName || 'Xaridor'),
                    h('span', { class: 'row-meta' }, `№${lotNumber(lead.itemId)} ${lead.itemName}, ${formatPrice(lead.price, lead.currency)}`),
                    h('span', { class: 'row-meta' }, [lead.username ? `@${lead.username}` : 'username yo‘q', timeAgo(lead.createdAt)].join(' · '))),
                h('div', { class: 'row-actions' },
                    lead.username && !lead.done && h('button', { class: 'button small', type: 'button', onclick: () => openTelegram(`https://t.me/${lead.username}`) }, 'Yozish'),
                    h('button', {
                        class: 'button small', type: 'button',
                        onclick: () => run(() => api(`/admin/leads/${lead.id}`, { method: 'PATCH', body: { done: !lead.done } }), lead.done ? 'So‘rov qayta ochildi' : 'So‘rov yopildi'),
                    }, lead.done ? 'Qaytarish' : 'Yopish')))))];
    }

    function renderCategories() {
        const { categories, items } = app.admin;
        const name = h('input', { class: 'input', maxlength: 30, placeholder: 'Masalan: Pul va coin', 'aria-label': 'Yangi bo‘lim nomi', autocomplete: 'off' });
        return [
            h('p', { class: 'muted' }, 'Xaridorlar do‘konni shu bo‘limlar bo‘yicha ko‘radi. Bo‘sh bo‘lim ularga ko‘rinmaydi.'),
            h('ul', { class: 'rows' }, categories.map((category) => {
                const count = items.filter((item) => item.categoryId === category.id).length;
                const rename = (event) => {
                    const value = event.target.value.trim();
                    if (value === category.name) return;
                    attempt(async () => {
                        await api(`/admin/categories/${category.id}`, { method: 'PATCH', body: { name: value } });
                        await reload();
                    }, 'Nomi o‘zgartirildi').then(draw);
                };
                return h('li', { class: 'row' },
                    h('input', { class: 'input plain', value: category.name, maxlength: 30, 'aria-label': 'Bo‘lim nomi', onchange: rename }),
                    count
                        ? h('span', { class: 'row-meta' }, `${count} ta e’lon`)
                        : h('button', {
                            class: 'icon-button', type: 'button', 'aria-label': `${category.name} bo‘limini o‘chirish`,
                            onclick: () => run(() => api(`/admin/categories/${category.id}`, { method: 'DELETE' }), 'Bo‘lim o‘chirildi'),
                        }, icon('trash')));
            })),
            h('form', {
                class: 'inline-form',
                onsubmit: (event) => {
                    event.preventDefault();
                    run(() => api('/admin/categories', { method: 'POST', body: { name: name.value } }), 'Bo‘lim qo‘shildi');
                },
            }, name, h('button', { class: 'button primary' }, 'Qo‘shish')),
        ];
    }

    if (app.admin) draw();
    reload().then(draw, (error) => body.replaceChildren(h('p', { class: 'empty' }, error.message)));

    return h('main', { class: 'screen' }, topbar('Boshqaruv'), tabs, body);
}

// The top of the shop page: name, picture and texts

export function designScreen() {
    const draft = { ...app.shop.settings };
    const set = (key, value) => { draft[key] = value; markUnsaved(); };
    const preview = h('div', { class: 'banner-preview' });
    const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
    const save = h('button', { class: 'button primary', form: 'design-form' }, 'Saqlash');
    const picker = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: pick });
    const choose = h('button', { class: 'button', type: 'button', onclick: () => picker.click() }, icon('camera'), 'Rasm tanlash');

    function draw() {
        preview.replaceChildren(banner(draft), h('div', { class: 'banner-actions' }, choose,
            draft.banner && h('button', { class: 'button', type: 'button', onclick: () => { set('banner', null); draw(); } }, 'Chizilgan parkovka') || ''));
    }
    async function pick() {
        const [file] = picker.files;
        picker.value = '';
        if (!file) return;
        choose.disabled = save.disabled = true;
        try {
            set('banner', await uploadPhoto(file));
            draw();
        } catch (problem) {
            toast(problem.message);
        }
        choose.disabled = save.disabled = false;
    }
    async function submit(event) {
        event.preventDefault();
        error.hidden = true;
        save.disabled = true;
        try {
            await api('/admin/settings', { method: 'PATCH', body: draft });
            await finish('Do‘kon ko‘rinishi yangilandi');
        } catch (problem) {
            haptic('error');
            error.textContent = problem.message;
            error.hidden = false;
            save.disabled = false;
        }
    }
    const input = (key, maxlength) => h('input', { class: 'input', value: draft[key], maxlength, autocomplete: 'off', oninput: (event) => set(key, event.target.value) });

    draw();
    return h('main', { class: 'screen with-bar' }, topbar('Do‘kon yuqori qismi'),
        h('form', { id: 'design-form', class: 'form', novalidate: true, onsubmit: submit },
            h('div', { class: 'field' }, h('span', {}, 'Rasm'), preview, picker, h('small', {}, 'Keng rasm yaxshi ko‘rinadi. Chetlari biroz kesilishi mumkin')),
            field('Do‘kon nomi', input('name', 40), 'Bot salomlashuvida ham shu nom chiqadi'),
            field('Sarlavha', input('title', 80)),
            field('Qo‘shimcha matn', input('subtitle', 120), 'Majburiy emas'),
            error),
        h('footer', { class: 'bar' }, save));
}

// Add or edit one listing

export function editScreen({ id }) {
    const screen = h('main', { class: 'screen with-bar' }, topbar(id ? 'E’lonni tahrirlash' : 'Yangi e’lon'));
    if (app.admin) fill();
    else reload().then(fill, (error) => screen.append(h('p', { class: 'empty' }, error.message)));
    return screen;

    function fill() {
        const { items, categories } = app.admin;
        const saved = items.find((item) => item.id === id);
        if (id && !saved) return screen.append(h('p', { class: 'empty' }, 'Bu e’lon o‘chirilgan.'));
        const draft = saved
            ? structuredClone(saved)
            : { name: '', price: '', currency: 'UZS', description: '', categoryId: categories[0].id, status: 'active', photos: [], video: null };
        let uploading = 0;

        const touch = markUnsaved;
        const set = (key, value) => { draft[key] = value; touch(); };

        const photos = h('div', { class: 'photos' });
        const picker = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: addPhotos });
        async function addPhotos() {
            const files = [...picker.files].slice(0, MAX_PHOTOS - draft.photos.length - uploading);
            picker.value = '';
            if (!files.length) return;
            touch();
            uploading += files.length;
            drawPhotos();
            for (const file of files) {
                try {
                    draft.photos.push(await uploadPhoto(file));
                } catch (error) {
                    toast(error.message);
                }
                uploading--;
                drawPhotos();
            }
        }
        function drawPhotos() {
            photos.replaceChildren(
                ...draft.photos.map((photo, index) =>
                    h('div', { class: 'photo-tile' },
                        h('button', {
                            type: 'button', class: 'photo-pick', 'aria-label': index ? `${index + 1}-rasmni asosiy qilish` : 'Asosiy rasm',
                            onclick: () => { if (index) { draft.photos.unshift(...draft.photos.splice(index, 1)); touch(); drawPhotos(); } },
                        }, h('img', { src: photoUrl(photo), alt: '' }), index === 0 && h('span', {}, 'Asosiy')),
                        h('button', {
                            type: 'button', class: 'photo-remove', 'aria-label': `${index + 1}-rasmni olib tashlash`,
                            onclick: () => { draft.photos.splice(index, 1); touch(); drawPhotos(); },
                        }, icon('close', 16)))),
                ...Array.from({ length: uploading }, () => h('div', { class: 'photo-tile waiting', role: 'status' }, 'Yuklanmoqda')),
                draft.photos.length + uploading < MAX_PHOTOS
                    ? h('button', { type: 'button', class: 'photo-add', onclick: () => picker.click() }, icon('camera', 20), 'Rasm qo‘shish')
                    : '');
            save.disabled = uploading > 0;
        }

        const video = h('div', { class: 'photos' });
        const videoPicker = h('input', { type: 'file', accept: 'video/*', hidden: true, onchange: addVideo });
        async function addVideo() {
            const [file] = videoPicker.files;
            videoPicker.value = '';
            if (!file) return;
            touch();
            uploading++;
            const status = h('div', { class: 'photo-tile waiting', role: 'status' }, 'Yuklanmoqda');
            video.replaceChildren(status);
            drawPhotos();
            try {
                draft.video = await uploadVideo(file, (percent) => { status.textContent = `Yuklanmoqda ${percent}%`; });
                if (!draft.photos.length) {
                    const photo = await photoFromVideo(file);
                    if (photo) draft.photos.push(photo);
                }
            } catch (error) {
                haptic('error');
                toast(error.message);
            }
            uploading--;
            drawVideo();
            drawPhotos();
        }
        function drawVideo() {
            video.replaceChildren(draft.video
                ? h('div', { class: 'photo-tile video-tile' },
                    videoPlayer(draft.video),
                    h('button', {
                        type: 'button', class: 'photo-remove', 'aria-label': 'Videoni olib tashlash',
                        onclick: () => { draft.video = null; touch(); drawVideo(); },
                    }, icon('close', 16)))
                : h('button', { type: 'button', class: 'photo-add', onclick: () => videoPicker.click() }, icon('video', 20), 'Video qo‘shish'));
        }

        const priceText = (value) => {
            const [whole, ...rest] = value.replaceAll(',', '.').replace(/[^\d.]/g, '').split('.');
            return whole.replace(/\B(?=(\d{3})+$)/g, ' ') + (rest.length ? `.${rest.join('').slice(0, 2)}` : '');
        };
        const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
        const save = h('button', { class: 'button primary', form: 'item-form' }, saved ? 'Saqlash' : 'E’lonni joylash');

        async function submit(event) {
            event.preventDefault();
            error.hidden = true;
            save.disabled = true;
            try {
                await api(saved ? `/admin/items/${saved.id}` : '/admin/items', {
                    method: saved ? 'PATCH' : 'POST',
                    body: { ...draft, price: Number(String(draft.price).replaceAll(' ', '')) },
                });
                await finish(saved ? 'O‘zgarishlar saqlandi' : 'E’lon do‘konga qo‘yildi');
            } catch (problem) {
                haptic('error');
                error.textContent = problem.message;
                error.hidden = false;
                error.scrollIntoView({ block: 'center' });
                save.disabled = uploading > 0;
            }
        }
        async function remove() {
            if (!(await ask(`“${saved.name}” o‘chirilsinmi?`, 'E’lon, rasmlari va videosi butunlay o‘chadi. Vaqtincha olib turish uchun “Yashirin” holatini tanlang.', 'O‘chirish'))) return;
            await attempt(async () => {
                await api(`/admin/items/${saved.id}`, { method: 'DELETE' });
                await finish('E’lon o‘chirildi');
            });
        }

        const category = h('select', { class: 'input', onchange: (event) => set('categoryId', Number(event.target.value)) },
            categories.map((entry) => h('option', { value: entry.id }, entry.name)));
        category.value = draft.categoryId;

        drawPhotos();
        drawVideo();
        screen.append(
            h('form', { id: 'item-form', class: 'form', novalidate: true, onsubmit: submit },
                saved && h('div', { class: 'form-lot' }, plate(lotNumber(saved.id)), h('span', { class: 'muted' }, 'Xaridorlar shu raqam bilan yozadi')),
                h('div', { class: 'field' }, h('span', {}, 'Rasmlar'), photos, picker, h('small', {}, `${MAX_PHOTOS} tagacha. Asosiy qilish uchun rasmni bosing`)),
                h('div', { class: 'field' }, h('span', {}, 'Video'), video, videoPicker, h('small', {}, 'Bitta video, 50 MB gacha. Majburiy emas')),
                field('Nomi', h('input', { class: 'input', value: draft.name, maxlength: 80, placeholder: 'BMW M5 F90', autocomplete: 'off', oninput: (event) => set('name', event.target.value) })),
                h('div', { class: 'price-fields' },
                    field('Narxi', h('input', {
                        class: 'input', inputmode: 'decimal', value: priceText(String(draft.price)), placeholder: '50 000', autocomplete: 'off',
                        oninput: (event) => { event.target.value = priceText(event.target.value); set('price', event.target.value); },
                    })),
                    choice([['UZS', 'so‘m'], ['USD', '$']], draft.currency, (key) => set('currency', key), 'Valyuta')),
                field('Bo‘lim', category),
                field('Tavsif', h('textarea', { class: 'input', rows: 4, maxlength: 700, placeholder: 'Ot kuchi, tuning, rangi, akkauntdagi pul', value: draft.description, oninput: (event) => set('description', event.target.value) }), 'Majburiy emas'),
                h('div', { class: 'field' }, h('span', {}, 'Holati'), choice(Object.entries(STATUS), draft.status, (key) => set('status', key), 'Holati')),
                error,
                saved && h('button', { class: 'button danger-text', type: 'button', onclick: remove }, icon('trash'), 'E’lonni o‘chirish')),
            h('footer', { class: 'bar' }, save));
    }
}
