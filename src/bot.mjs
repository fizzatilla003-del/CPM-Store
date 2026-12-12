import { contactUrl, formatPrice, lotNumber } from '../public/js/format.js';

const PAGE = 8;
const esc = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const button = (text, data) => ({ text, callback_data: data });
const link = (text, url) => ({ text, url });
const main = (entry) => ({ ...entry, style: 'success' }); // Green: the main action of a message.
const short = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

export const COMMANDS = [
    { command: 'start', description: 'Bosh sahifa' },
    { command: 'menu', description: 'Narxlar ro‘yxati' },
    { command: 'yangi', description: 'So‘nggi qo‘shilganlar' },
    { command: 'admin', description: 'Admin bilan bog‘lanish' },
    { command: 'yordam', description: 'Qanday sotib olinadi' },
];
export const ADMIN_COMMANDS = [
    { command: 'panel', description: 'Boshqaruv paneli' },
    { command: 'sorovlar', description: 'Javob kutayotgan xaridorlar' },
    { command: 'hisobot', description: 'E’lonlar va so‘rovlar soni' },
    ...COMMANDS,
];

export function createBot({ telegram, shop, adminId, adminUsername, appUrl }) {
    let contact = null;

    // The admin's username can change, so it is read from Telegram and kept for ten minutes.
    async function adminContact() {
        if (contact && Date.now() < contact.until) return contact.value;
        let value = { username: adminUsername, name: adminUsername };
        try {
            const chat = await telegram('getChat', { chat_id: adminId });
            value = { username: chat.username ?? adminUsername, name: chat.first_name ?? adminUsername };
        } catch (error) {
            console.error(error.message);
        }
        contact = { value, until: Date.now() + 10 * 60 * 1000 };
        return value;
    }

    const app = (text, query = '') => ({ text, web_app: { url: `${appUrl}/${query}` } });
    const homeRow = [button('🏠 Bosh sahifa', 'home')];

    // Every view is { text, rows, photo? }; show() decides how to deliver it.
    async function homeView(user) {
        const [{ username }, { settings }] = await Promise.all([adminContact(), shop.view()]);
        const rows = [
            [main(app('🛒 Do‘konni ochish'))],
            [button('📋 Narxlar ro‘yxati', 'menu'), button('🔥 Yangi kelganlar', 'new')],
            [button('❓ Qanday olinadi?', 'help'), link('💬 Adminga yozish', contactUrl(username))],
        ];
        if (user.id === adminId) rows.unshift([{ ...app('👑 Boshqaruv paneli', '?view=admin'), style: 'primary' }]);
        return {
            text:
                `🏎 <b>${esc(settings.name)}</b>\n\nAssalomu alaykum, <b>${esc(user.first_name)}</b>! 👋\nBu yerda Car Parking uchun mashina va akkauntlar sotiladi.\n\n` +
                '🚗 Menyudan tanlang\n💰 Narxini ko‘ring\n💬 Adminga yozing\n\n' +
                `🌐 <b>Do‘kon:</b> <a href="${appUrl}">${esc(new URL(appUrl).host)}</a>`,
            rows,
        };
    }

    async function menuView() {
        const { categories, items } = await shop.view();
        const count = (id) => items.filter((item) => item.categoryId === id && item.status === 'active').length;
        const filled = categories.filter((category) => count(category.id));
        return {
            text: filled.length
                ? '📋 <b>Narxlar ro‘yxati</b>\n\nBo‘limni tanlang:'
                : '📋 <b>Narxlar ro‘yxati</b>\n\nHozircha sotuvda hech narsa yo‘q. Yangi e’lonlar shu yerda chiqadi.',
            rows: [...filled.map((category) => [button(`${category.name} · ${count(category.id)} ta`, `cat:${category.id}:0`)]), homeRow],
        };
    }

    const itemRow = (item) => [button(`${short(item.name, 30)} — ${formatPrice(item.price, item.currency)}`, `item:${item.id}`)];

    async function categoryView(id, page) {
        const { categories, items } = await shop.view();
        const category = categories.find((entry) => entry.id === id);
        const active = items.filter((item) => item.categoryId === id && item.status === 'active');
        if (!category || !active.length) return menuView();
        const pages = Math.ceil(active.length / PAGE);
        const current = Math.min(Math.max(page, 0), pages - 1);
        const turn = [];
        if (current > 0) turn.push(button('‹ Oldingi', `cat:${id}:${current - 1}`));
        if (current < pages - 1) turn.push(button('Keyingi ›', `cat:${id}:${current + 1}`));
        return {
            text: `<b>${esc(category.name)}</b>\n\nSotuvda ${active.length} ta${pages > 1 ? `, ${current + 1}/${pages}-sahifa` : ''}. Batafsil ko‘rish uchun tanlang:`,
            rows: [
                ...active.slice(current * PAGE, (current + 1) * PAGE).map(itemRow),
                ...(turn.length ? [turn] : []),
                [button('‹ Bo‘limlar', 'menu')],
            ],
        };
    }

    async function newView() {
        const active = (await shop.view()).items.filter((item) => item.status === 'active').slice(0, 5);
        if (!active.length) return menuView();
        return { text: '🔥 <b>Yangi kelganlar</b>\n\nOxirgi qo‘shilgan e’lonlar:', rows: [...active.map(itemRow), homeRow] };
    }

    async function itemView(id, user) {
        const isAdmin = user.id === adminId;
        const item = await shop.item(id, { all: isAdmin });
        if (!item) {
            return {
                text: 'Bu e’lon endi mavjud emas. Boshqalarini ko‘rib chiqing:',
                rows: [[button('📋 Narxlar ro‘yxati', 'menu')], homeRow],
            };
        }
        const { username } = await adminContact();
        const status = { active: '', sold: '\n\n✅ <b>Sotilgan</b>', hidden: '\n\n🙈 <b>Yashirin</b>, faqat sizga ko‘rinadi' }[item.status];
        const rows = [];
        if (isAdmin) {
            rows.push([
                item.status === 'active' ? button('✅ Sotildi deb belgilash', `set:${item.id}:sold`) : button('♻️ Sotuvga qaytarish', `set:${item.id}:active`),
                app('✏️ Tahrirlash', `?view=edit&item=${item.id}`),
            ]);
        } else if (item.status === 'active') {
            rows.push([main(link('💬 Sotib olish: adminga yozish', contactUrl(username, item)))]);
        }
        if (item.status !== 'hidden') rows.push([app(item.video ? '🎬 Videoni ko‘rish' : '📱 Ilovada ko‘rish', `?item=${item.id}`)]);
        rows.push([button('‹ Ro‘yxatga qaytish', `cat:${item.categoryId}:0`)]);
        return {
            text: `🏷 <b>${esc(item.name)}</b>\n💰 <b>${formatPrice(item.price, item.currency)}</b> · №${lotNumber(item.id)}${item.description ? `\n\n${esc(item.description)}` : ''}${status}`,
            photo: item.photos[0] && `${appUrl}/api/photos/${item.photos[0]}`,
            rows,
        };
    }

    async function helpView() {
        const { username } = await adminContact();
        return {
            text:
                '❓ <b>Qanday sotib olinadi</b>\n\n' +
                '1️⃣ Do‘konni yoki narxlar ro‘yxatini oching\n' +
                '2️⃣ Yoqqan e’londa adminga yozish tugmasini bosing\n' +
                '3️⃣ To‘lov va topshirishni admin bilan kelishasiz\n\n' +
                `⚠️ Bot pul qabul qilmaydi. Yagona sotuvchi: @${esc(username)}. Boshqa profilga pul yubormang.\n\n` +
                'Nomini shunchaki yozib yuborsangiz, bot e’lonni topib beradi. Masalan: <i>BMW</i>',
            rows: [[main(app('🛒 Do‘konni ochish'))], [link('💬 Adminga yozish', contactUrl(username))], homeRow],
        };
    }

    async function contactView() {
        const { username, name } = await adminContact();
        return {
            text: `👤 <b>Admin: ${esc(name)}</b>\n@${esc(username)}\n\nE’lon raqamini (masalan, №012) yozsangiz, javob tezroq bo‘ladi.`,
            rows: [[link('💬 Adminga yozish', contactUrl(username))], homeRow],
        };
    }

    async function searchView(query) {
        const words = query.toLowerCase().split(/\s+/).filter(Boolean);
        const number = Number(query.replace(/^[№#]\s*/, ''));
        const found = (await shop.view()).items
            .filter((item) => item.status === 'active')
            .filter((item) => item.id === number || words.every((word) => `${item.name} ${item.description}`.toLowerCase().includes(word)))
            .slice(0, PAGE);
        const title = `“${esc(short(query, 40))}”`;
        if (found.length) return { text: `${title} bo‘yicha ${found.length} ta e’lon:`, rows: [...found.map(itemRow), homeRow] };
        return {
            text: `${title} topilmadi. Boshqacha yozib ko‘ring yoki ro‘yxatdan tanlang.`,
            rows: [[button('📋 Narxlar ro‘yxati', 'menu'), main(app('🛒 Do‘konni ochish'))]],
        };
    }

    const buyer = (lead) =>
        `<a href="tg://user?id=${lead.userId}">${esc(lead.userName || 'Xaridor')}</a>${lead.username ? ` (@${esc(lead.username)})` : ''}`;
    const leadItem = (lead) => `№${lotNumber(lead.itemId)} ${esc(lead.itemName)}, ${formatPrice(lead.price, lead.currency)}`;

    async function leadsView() {
        const waiting = (await shop.leads()).filter((lead) => !lead.done);
        const lines = waiting.slice(0, 10).map((lead) => `${buyer(lead)}\n${leadItem(lead)}`);
        return {
            text: waiting.length ? `📨 <b>Javob kutmoqda: ${waiting.length}</b>\n\n${lines.join('\n\n')}` : 'Javob kutayotgan xaridor yo‘q.',
            rows: [[app('📨 So‘rovlarni ochish', '?view=leads')], homeRow],
        };
    }

    async function reportView() {
        const { items } = await shop.view({ all: true });
        const leads = await shop.leads();
        const count = (status) => items.filter((item) => item.status === status).length;
        const week = leads.filter((lead) => Date.now() - Date.parse(lead.createdAt) < 7 * 864e5).length;
        return {
            text:
                `📊 <b>Hisobot</b>\n\n🟢 Sotuvda: ${count('active')}\n✅ Sotilgan: ${count('sold')}\n🙈 Yashirin: ${count('hidden')}\n\n` +
                `So‘nggi 7 kunda so‘rovlar: ${week}\nJavob kutmoqda: ${leads.filter((lead) => !lead.done).length}`,
            rows: [[{ ...app('👑 Boshqaruv paneli', '?view=admin'), style: 'primary' }], homeRow],
        };
    }

    const panelView = async () => ({
        text: '👑 <b>Boshqaruv paneli</b>\n\nE’lon qo‘shish, narxni o‘zgartirish va so‘rovlarga javob berish shu yerda.',
        rows: [[main(app('👑 Panelni ochish', '?view=admin'))], [app('➕ Yangi e’lon', '?view=edit')]],
    });

    async function show(chatId, view, previous) {
        const markup = { reply_markup: { inline_keyboard: view.rows } };
        const removePrevious = () =>
            previous && telegram('deleteMessage', { chat_id: chatId, message_id: previous.message_id }).catch(() => {});
        if (view.photo) {
            try {
                await telegram('sendPhoto', { chat_id: chatId, photo: view.photo, caption: view.text, parse_mode: 'HTML', ...markup });
                return await removePrevious();
            } catch (error) {
                console.error(error.message); // Fall through and send the same card without the photo.
            }
        }
        const message = { chat_id: chatId, text: view.text, parse_mode: 'HTML', link_preview_options: { is_disabled: true }, ...markup };
        if (previous?.text) {
            try {
                return await telegram('editMessageText', { ...message, message_id: previous.message_id });
            } catch (error) {
                if (error.message.includes('not modified')) return;
            }
        }
        await telegram('sendMessage', message);
        await removePrevious();
    }

    const views = { menu: menuView, yangi: newView, admin: contactView, yordam: helpView, help: helpView };
    const adminViews = { panel: panelView, sorovlar: leadsView, hisobot: reportView };

    async function onMessage({ chat, from, text }) {
        if (chat.type !== 'private') return;
        if (!text) {
            return show(chat.id, {
                text: 'Men faqat matnni tushunaman. E’lon nomini yozing yoki ro‘yxatni oching.',
                rows: [[button('📋 Narxlar ro‘yxati', 'menu')]],
            });
        }
        const [, command, argument = ''] = text.match(/^\/(\w+)(?:@\w+)?(?:\s+(.*))?$/s) ?? [];
        if (!command) return show(chat.id, await searchView(text.trim()));
        if (command === 'start') {
            const id = argument.match(/^(?:item_)?(\d+)$/)?.[1];
            return show(chat.id, id ? await itemView(Number(id), from) : await homeView(from));
        }
        if (from.id === adminId && Object.hasOwn(adminViews, command)) return show(chat.id, await adminViews[command]());
        if (Object.hasOwn(views, command)) return show(chat.id, await views[command]());
        return show(chat.id, { text: 'Bunday buyruq yo‘q. Mana kerakli bo‘limlar:', rows: (await homeView(from)).rows });
    }

    async function onCallback({ id, from, message, data = '' }) {
        const answer = (text) => telegram('answerCallbackQuery', { callback_query_id: id, text }).catch(() => {});
        const [action, first, second] = data.split(':');
        const target = Number(first);

        if (action === 'set' || action === 'lead') {
            if (from.id !== adminId) return answer('Bu tugma faqat admin uchun');
            try {
                if (action === 'set') await shop.updateItem(target, { status: second });
                else await shop.setLeadDone(target, true);
            } catch (error) {
                return answer(error.message);
            }
            await answer(action === 'lead' ? 'So‘rov yopildi' : second === 'sold' ? 'Sotildi deb belgilandi' : 'Yana sotuvda');
            if (action === 'set') return show(message.chat.id, await itemView(target, from), message);
            return telegram('editMessageReplyMarkup', { chat_id: message.chat.id, message_id: message.message_id, reply_markup: { inline_keyboard: [] } });
        }

        await answer();
        if (!message) return;
        const view = {
            cat: () => categoryView(target, Number(second) || 0),
            item: () => itemView(target, from),
            menu: menuView,
            new: newView,
            help: helpView,
        }[action];
        await show(message.chat.id, await (view ? view() : homeView(from)), message);
    }

    return {
        adminContact,
        async handle(update) {
            if (update.message) await onMessage(update.message);
            else if (update.callback_query) await onCallback(update.callback_query);
        },
        notifyLead: (lead) =>
            telegram('sendMessage', {
                chat_id: adminId,
                parse_mode: 'HTML',
                text: `🔔 <b>Yangi so‘rov</b>\n\n${buyer(lead)} sizga yozmoqchi\n${leadItem(lead)}`,
                reply_markup: {
                    inline_keyboard: [
                        ...(lead.username ? [[link('💬 Xaridorga yozish', `https://t.me/${lead.username}`)]] : []),
                        [button('✅ So‘rovni yopish', `lead:${lead.id}`), app('📨 Barcha so‘rovlar', '?view=leads')],
                    ],
                },
            }),
    };
}
