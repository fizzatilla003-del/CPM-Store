import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { createApp } from '../src/app.mjs';
import { FileStorage } from '../src/storage.mjs';
import { signInitData, webhookSecret } from '../src/telegram.mjs';

const env = { BOT_TOKEN: '1:test', ADMIN_ID: '500', ADMIN_USERNAME: 'fallback', BOT_USERNAME: 'shop_bot', APP_URL: 'https://shop.test' };
const ADMIN = { id: 500, first_name: 'Izzatilla' };
const BUYER = { id: 7, first_name: 'Ali <b>', username: 'ali' };
const CAR = { name: 'BMW M5 F90', price: 50000, currency: 'UZS', description: 'Qora', categoryId: 1, status: 'active', photos: [] };

let directory;
let app;
let sent;
let failing;

beforeEach(async () => {
    directory = await mkdtemp(path.join(tmpdir(), 'shop-'));
    sent = [];
    failing = new Set();
    const telegram = async (method, params) => {
        if (failing.has(method)) throw new Error(`Telegram ${method}: failed`);
        if (method === 'getChat') return { username: 'Izzatilla_f', first_name: 'Izzatilla' };
        sent.push({ method, ...params });
        return {};
    };
    app = createApp({ storage: new FileStorage(directory), telegram, env });
});
afterEach(() => rm(directory, { recursive: true, force: true }));

function initData(user, age = 0, token = env.BOT_TOKEN) {
    const fields = { auth_date: String(Math.floor(Date.now() / 1000) - age), user: JSON.stringify(user), signature: 'x' };
    return new URLSearchParams({ ...fields, hash: signInitData(fields, token) }).toString();
}
async function call(method, url, { as, body, headers = {}, raw } = {}) {
    if (as) headers.authorization = `tma ${typeof as === 'string' ? as : initData(as)}`;
    const response = await app(new Request(`https://shop.test/api${url}`, { method, headers, body: raw ?? (body && JSON.stringify(body)) }));
    const type = response.headers.get('content-type');
    return { status: response.status, type, data: type.includes('json') ? await response.json() : await response.arrayBuffer() };
}
const add = async (changes) => (await call('POST', '/admin/items', { as: ADMIN, body: { ...CAR, ...changes } })).data.item;
const bot = (update) => call('POST', '/telegram', { body: update, headers: { 'x-telegram-bot-api-secret-token': webhookSecret(env.BOT_TOKEN) } });
const say = async (user, text) => (await bot({ message: { chat: { id: user.id, type: 'private' }, from: user, text } }), sent.at(-1));
const press = (user, data, message = { text: 'old' }) =>
    bot({ callback_query: { id: 'q', from: user, data, message: { message_id: 9, chat: { id: user.id }, ...message } } });
const buttons = (message) => message.reply_markup.inline_keyboard.flat();

test('every admin route is closed to everyone except the admin', async () => {
    const routes = [['GET', '/admin/state'], ['POST', '/admin/items'], ['PATCH', '/admin/items/1'], ['DELETE', '/admin/items/1'], ['POST', '/admin/photos'],
        ['POST', '/admin/categories'], ['PATCH', '/admin/categories/1'], ['DELETE', '/admin/categories/1'], ['PATCH', '/admin/leads/1'], ['PATCH', '/admin/settings'], ['POST', '/admin/videos']];
    for (const [method, url] of routes) {
        const body = method === 'GET' ? undefined : CAR;
        assert.equal((await call(method, url, { body })).status, 401, `${method} ${url} anonymous`);
        assert.equal((await call(method, url, { as: BUYER, body })).status, 403, `${method} ${url} buyer`);
        assert.equal((await call(method, url, { as: initData(ADMIN, 0, '2:other'), body })).status, 401, `${method} ${url} forged`);
        assert.equal((await call(method, url, { as: initData(ADMIN, 90000), body })).status, 401, `${method} ${url} expired`);
    }
    assert.equal((await call('GET', '/admin/state', { as: ADMIN })).status, 200);
});

test('only the admin is told they are the admin', async () => {
    assert.equal((await call('GET', '/shop')).data.isAdmin, false);
    assert.equal((await call('GET', '/shop', { as: BUYER })).data.isAdmin, false);
    const { data } = await call('GET', '/shop', { as: ADMIN });
    assert.equal(data.isAdmin, true);
    assert.equal(data.admin.username, 'Izzatilla_f');
});

test('listings can be added, edited, hidden, sold and deleted', async () => {
    const first = await add();
    const second = await add({ name: 'Supra', price: 12.5, currency: 'USD' });
    assert.deepEqual([first.id, second.id], [1, 2]);

    await call('PATCH', '/admin/items/1', { as: ADMIN, body: { price: 70000 } });
    await call('PATCH', '/admin/items/2', { as: ADMIN, body: { status: 'sold' } });
    let { items } = (await call('GET', '/shop')).data;
    assert.deepEqual(items.map((item) => [item.id, item.price, item.status]), [[1, 70000, 'active'], [2, 12.5, 'sold']]);

    await call('PATCH', '/admin/items/1', { as: ADMIN, body: { status: 'hidden' } });
    await call('DELETE', '/admin/items/2', { as: ADMIN });
    ({ items } = (await call('GET', '/shop')).data);
    assert.equal(items.length, 0);
    assert.equal((await call('GET', '/admin/state', { as: ADMIN })).data.items.length, 1);
    assert.equal((await call('POST', '/items/1/contact', { as: BUYER })).status, 404);
});

test('bad listings are refused with a readable message', async () => {
    for (const wrong of [{ name: ' ' }, { name: 'x'.repeat(81) }, { price: 0 }, { price: 'abc' }, { price: null }, { currency: 'EUR' }, { categoryId: 99 }, { status: 'x' }, { photos: ['../catalog'] }]) {
        const { status, data } = await call('POST', '/admin/items', { as: ADMIN, body: { ...CAR, ...wrong } });
        assert.equal(status, 400, JSON.stringify(wrong));
        assert.ok(data.error);
    }
    assert.equal((await add()).id, 1);
});

test('photos are checked by content and removed with the listing', async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]);
    assert.equal((await call('POST', '/admin/photos', { as: ADMIN, raw: '<svg onload=alert(1)>' })).status, 400);
    const { id } = (await call('POST', '/admin/photos', { as: ADMIN, raw: jpeg })).data;
    await add({ photos: [id] });
    const photo = await call('GET', `/photos/${id}`);
    assert.equal(photo.type, 'image/jpeg');
    assert.equal(photo.data.byteLength, 12);
    await call('DELETE', '/admin/items/1', { as: ADMIN });
    assert.equal((await call('GET', `/photos/${id}`)).status, 404);
});

test('the top of the shop can be changed, and the old picture is removed', async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]);
    const settings = async () => (await call('GET', '/shop')).data.settings;
    const patch = (body) => call('PATCH', '/admin/settings', { as: ADMIN, body });
    assert.equal((await settings()).name, 'Car Parking Bozor');
    const { id } = (await call('POST', '/admin/photos', { as: ADMIN, raw: jpeg })).data;
    assert.equal((await patch({ name: 'CPM <Store>', subtitle: '', banner: id })).status, 200);
    assert.deepEqual(await settings(), { name: 'CPM <Store>', title: 'Car Parking uchun mashina va akkauntlar', subtitle: '', banner: id });
    assert.match((await say(BUYER, '/start')).text, /CPM &lt;Store&gt;/);
    for (const bad of [{ name: ' ' }, { title: '' }, { banner: '../x' }]) assert.equal((await patch(bad)).status, 400);
    await patch({ banner: null });
    assert.equal((await call('GET', `/photos/${id}`)).status, 404);
});

test('video: uploaded in parts, played by range, removed with the listing', async () => {
    const PART = 3 * 1024 * 1024;
    const size = PART + 1000;
    const bytes = new Uint8Array(size).map((_, index) => index % 251);
    bytes.set(Buffer.from('ftyp'), 4);
    const start = (as, total = size) => call('POST', `/admin/videos?size=${total}`, { as, raw: bytes.slice(0, PART) });
    assert.equal((await start(BUYER)).status, 403);
    assert.equal((await start(ADMIN, 60 * 1024 * 1024)).status, 413);
    assert.equal((await call('POST', '/admin/videos?size=6', { as: ADMIN, raw: '<html>' })).status, 400);
    const { id } = (await start(ADMIN)).data;
    assert.equal((await call('POST', `/admin/videos/${id}/1`, { as: BUYER, raw: bytes.slice(PART) })).status, 403);
    assert.equal((await call('POST', `/admin/videos/${id}/1`, { as: ADMIN, raw: bytes.slice(PART, -1) })).status, 400);
    assert.equal((await call('POST', `/admin/videos/${id}/2`, { as: ADMIN, raw: bytes.slice(PART) })).status, 400);
    assert.equal((await call('POST', `/admin/videos/${id}/1`, { as: ADMIN, raw: bytes.slice(PART) })).status, 200);

    const full = await call('GET', `/videos/${id}`);
    assert.equal(full.type, 'video/mp4');
    assert.deepEqual(Buffer.from(full.data), Buffer.from(bytes));
    const range = async (value) => {
        const response = await app(new Request(`https://shop.test/api/videos/${id}`, { headers: { range: `bytes=${value}` } }));
        return { status: response.status, range: response.headers.get('content-range'), data: Buffer.from(await response.arrayBuffer()) };
    };
    for (const [asked, first, last] of [['0-1', 0, 1], ['0-', 0, PART - 1], [`${PART - 5}-${PART + 5}`, PART - 5, PART - 1], [`${PART}-`, PART, size - 1], ['-10', size - 10, size - 1]]) {
        const part = await range(asked);
        assert.equal(part.status, 206);
        assert.equal(part.range, `bytes ${first}-${last}/${size}`);
        assert.deepEqual(part.data, Buffer.from(bytes.slice(first, last + 1)));
    }
    assert.equal((await range(`${size}-`)).status, 416);

    assert.equal((await call('POST', '/admin/items', { as: ADMIN, body: { ...CAR, video: '../x' } })).status, 400);
    await add({ video: id });
    assert.ok(buttons(await say(BUYER, '/start item_1')).some((entry) => entry.text.includes('Video')));
    await call('PATCH', '/admin/items/1', { as: ADMIN, body: { status: 'sold' } });
    assert.equal((await range('0-1')).status, 206);
    await call('PATCH', '/admin/items/1', { as: ADMIN, body: { video: null } });
    assert.equal((await range('0-1')).status, 404);
});

test('categories: no duplicates, and one with listings cannot be deleted', async () => {
    await add();
    assert.equal((await call('DELETE', '/admin/categories/1', { as: ADMIN })).status, 400);
    assert.equal((await call('POST', '/admin/categories', { as: ADMIN, body: { name: 'mashinalar' } })).status, 400);
    assert.equal((await call('POST', '/admin/categories', { as: ADMIN, body: { name: 'Coin' } })).data.category.id, 3);
    assert.equal((await call('DELETE', '/admin/categories/2', { as: ADMIN })).status, 200);
});

test('a buyer request reaches the admin once', async () => {
    await add();
    for (let i = 0; i < 3; i++) await call('POST', '/items/1/contact', { as: BUYER });
    await call('POST', '/items/1/contact');
    await call('POST', '/items/1/contact', { as: ADMIN });
    assert.equal(sent.length, 1);
    assert.equal(sent[0].chat_id, 500);
    assert.match(sent[0].text, /Ali &lt;b&gt;.*@ali/);
    await press(ADMIN, 'lead:1');
    assert.equal((await call('GET', '/admin/state', { as: ADMIN })).data.leads[0].done, true);
});

test('the webhook only accepts Telegram', async () => {
    assert.equal((await call('POST', '/telegram', { body: {} })).status, 403);
});

test('bot: start, menu, item and search', async () => {
    await add();
    await add({ name: 'Yashirin Supra', status: 'hidden' });
    assert.ok(!buttons(await say(BUYER, '/start')).some((entry) => entry.text.includes('Boshqaruv paneli')));
    const home = await say(ADMIN, '/start');
    assert.match(buttons(home)[0].text, /Boshqaruv paneli/);
    assert.ok(home.text.includes(`<a href="${env.APP_URL}">`));
    assert.deepEqual(buttons(await say(BUYER, '/menu')).map((entry) => entry.callback_data), ['cat:1:0', 'home']);

    await press(BUYER, 'cat:1:0');
    assert.equal(sent.at(-1).method, 'editMessageText');
    assert.match(buttons(sent.at(-1))[0].text, /BMW M5 F90 — 50 000/);

    const card = await say(BUYER, '/start item_1');
    assert.match(card.text, /BMW M5 F90/);
    assert.match(buttons(card)[0].url, /^https:\/\/t\.me\/Izzatilla_f\?text=/);
    assert.equal(buttons(await say(BUYER, 'bmw'))[0].callback_data, 'item:1');
    assert.equal(buttons(await say(BUYER, '№001'))[0].callback_data, 'item:1');
    assert.match((await say(BUYER, 'supra')).text, /topilmadi/);
    assert.match((await say(BUYER, '/start item_2')).text, /mavjud emas/);
});

test('bot: admin commands and buttons do nothing for buyers', async () => {
    await add();
    for (const command of ['/panel', '/sorovlar', '/hisobot', '/constructor']) assert.match((await say(BUYER, command)).text, /Bunday buyruq yo‘q/);
    await press(BUYER, 'set:1:sold');
    assert.equal((await call('GET', '/shop')).data.items[0].status, 'active');
    await press(ADMIN, 'set:1:sold');
    assert.equal((await call('GET', '/shop')).data.items[0].status, 'sold');
    assert.match((await say(ADMIN, '/hisobot')).text, /Sotilgan: 1/);
});

test('bot: long lists are split into pages', async () => {
    for (let i = 0; i < 10; i++) await add({ name: `Car ${i}` });
    await press(BUYER, 'cat:1:1');
    assert.deepEqual(buttons(sent.at(-1)).map((entry) => entry.callback_data), ['item:2', 'item:1', 'cat:1:0', 'menu']);
});

test('bot: a photo card replaces the list, and survives a failed photo', async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]);
    const { id } = (await call('POST', '/admin/photos', { as: ADMIN, raw: jpeg })).data;
    await add({ photos: [id] });
    await press(BUYER, 'item:1');
    assert.deepEqual(sent.slice(-2).map((entry) => entry.method), ['sendPhoto', 'deleteMessage']);
    await press(BUYER, 'cat:1:0', { photo: [{}] });
    assert.deepEqual(sent.slice(-2).map((entry) => entry.method), ['sendMessage', 'deleteMessage']);
    failing.add('sendPhoto');
    await press(BUYER, 'item:1');
    assert.equal(sent.at(-1).method, 'editMessageText');
});
