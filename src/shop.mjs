// Shop rules: what a listing is, who sees it, what happens to it.

export class UserError extends Error {
    constructor(message, status = 400) {
        super(message);
        this.status = status;
    }
}

const CATALOG = {
    nextId: 1,
    nextCategoryId: 3,
    categories: [
        { id: 1, name: 'Mashinalar' },
        { id: 2, name: 'Akkauntlar' },
    ],
    items: [],
};
const LEADS = { nextId: 1, leads: [] };
const STATUSES = ['active', 'sold', 'hidden'];
const MAX_PHOTOS = 6;
const MAX_LEADS = 300;
const HOUR = 60 * 60 * 1000;

const text = (value) => (typeof value === 'string' ? value.trim() : '');

function parseItem(input, catalog) {
    const name = text(input.name);
    if (!name || name.length > 80) throw new UserError('Nomini kiriting (80 belgigacha)');
    const price = Math.round(Number(input.price) * 100) / 100;
    if (!(price > 0 && price < 1e12)) throw new UserError('Narxni raqamda kiriting');
    if (!['UZS', 'USD'].includes(input.currency)) throw new UserError('Valyutani tanlang');
    const description = text(input.description);
    if (description.length > 700) throw new UserError('Tavsif 700 belgidan oshmasin');
    if (!catalog.categories.some((category) => category.id === input.categoryId)) throw new UserError('Bo‘limni tanlang');
    if (!STATUSES.includes(input.status)) throw new UserError('Holatni tanlang');
    const photos = Array.isArray(input.photos) ? input.photos : [];
    if (photos.length > MAX_PHOTOS) throw new UserError(`Ko‘pi bilan ${MAX_PHOTOS} ta rasm`);
    if (!photos.every((id) => /^[0-9a-f-]{36}$/.test(id))) throw new UserError('Rasm noto‘g‘ri');
    return { name, price, currency: input.currency, description, categoryId: input.categoryId, status: input.status, photos };
}

function imageType(bytes) {
    const head = Buffer.from(bytes.slice(0, 12));
    if (head[0] === 0xff && head[1] === 0xd8) return 'image/jpeg';
    if (head.toString('latin1', 1, 4) === 'PNG') return 'image/png';
    if (head.toString('latin1', 0, 4) === 'RIFF' && head.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
    return null;
}

const byNewest = (a, b) => (a.status === 'sold') - (b.status === 'sold') || b.id - a.id;

export function createShop(storage) {
    const catalog = async () => (await storage.read('catalog')) ?? structuredClone(CATALOG);
    const change = (fn) => storage.update('catalog', CATALOG, fn);
    const changeLeads = (fn) => storage.update('leads', LEADS, fn);

    const findItem = (data, id) => {
        const item = data.items.find((entry) => entry.id === id);
        if (!item) throw new UserError('E’lon topilmadi', 404);
        return item;
    };
    const findCategory = (data, id) => {
        const category = data.categories.find((entry) => entry.id === id);
        if (!category) throw new UserError('Bo‘lim topilmadi', 404);
        return category;
    };
    const categoryName = (data, value, ownId) => {
        const name = text(value);
        if (!name || name.length > 30) throw new UserError('Bo‘lim nomini kiriting (30 belgigacha)');
        const taken = data.categories.some((entry) => entry.id !== ownId && entry.name.toLowerCase() === name.toLowerCase());
        if (taken) throw new UserError('Bunday bo‘lim bor');
        return name;
    };
    const deletePhotos = (ids) => Promise.allSettled(ids.map((id) => storage.deleteFile(`photo/${id}`)));

    return {
        async view({ all = false } = {}) {
            const data = await catalog();
            const items = data.items.filter((item) => all || item.status !== 'hidden').sort(byNewest);
            return { categories: data.categories, items };
        },

        async item(id, { all = false } = {}) {
            const item = (await catalog()).items.find((entry) => entry.id === id);
            return item && (all || item.status !== 'hidden') ? item : null;
        },

        createItem: (input) =>
            change((data) => {
                const item = { id: data.nextId, ...parseItem(input, data), createdAt: new Date().toISOString() };
                data.nextId++;
                data.items.push(item);
                return item;
            }),

        async updateItem(id, input) {
            const { item, removed } = await change((data) => {
                const found = findItem(data, id);
                const before = found.photos;
                Object.assign(found, parseItem({ ...found, ...input }, data));
                return { item: found, removed: before.filter((photo) => !found.photos.includes(photo)) };
            });
            await deletePhotos(removed);
            return item;
        },

        async deleteItem(id) {
            const item = await change((data) => {
                const found = findItem(data, id);
                data.items.splice(data.items.indexOf(found), 1);
                return found;
            });
            await deletePhotos(item.photos);
        },

        createCategory: (input) =>
            change((data) => {
                const category = { id: data.nextCategoryId, name: categoryName(data, input.name) };
                data.nextCategoryId++;
                data.categories.push(category);
                return category;
            }),

        renameCategory: (id, input) =>
            change((data) => {
                const category = findCategory(data, id);
                category.name = categoryName(data, input.name, id);
                return category;
            }),

        deleteCategory: (id) =>
            change((data) => {
                const category = findCategory(data, id);
                if (data.items.some((item) => item.categoryId === id)) throw new UserError('Avval bo‘limdagi e’lonlarni ko‘chiring yoki o‘chiring');
                if (data.categories.length === 1) throw new UserError('Kamida bitta bo‘lim qolishi kerak');
                data.categories.splice(data.categories.indexOf(category), 1);
            }),

        async savePhoto(bytes) {
            if (bytes.byteLength > 4 * 1024 * 1024) throw new UserError('Rasm 4 MB dan katta bo‘lmasin', 413);
            const type = imageType(bytes);
            if (!type) throw new UserError('Faqat JPG, PNG yoki WEBP rasm');
            const id = crypto.randomUUID();
            await storage.putFile(`photo/${id}`, bytes, type);
            return id;
        },

        photo: (id) => storage.getFile(`photo/${id}`),

        // A lead is a buyer who pressed "write to admin". Repeats within an hour are the same lead.
        addLead: (user, item) =>
            changeLeads((data) => {
                const now = Date.now();
                const recent = data.leads.filter((lead) => lead.userId === user.id && now - Date.parse(lead.createdAt) < HOUR);
                if (recent.length >= 10 || recent.some((lead) => lead.itemId === item.id)) return null;
                const lead = {
                    id: data.nextId,
                    userId: user.id,
                    userName: [user.first_name, user.last_name].filter(Boolean).join(' '),
                    username: user.username ?? null,
                    itemId: item.id,
                    itemName: item.name,
                    price: item.price,
                    currency: item.currency,
                    done: false,
                    createdAt: new Date(now).toISOString(),
                };
                data.nextId++;
                data.leads.unshift(lead);
                data.leads.length = Math.min(data.leads.length, MAX_LEADS);
                return lead;
            }),

        leads: async () => (await storage.read('leads'))?.leads ?? [],

        setLeadDone: (id, done) =>
            changeLeads((data) => {
                const lead = data.leads.find((entry) => entry.id === id);
                if (!lead) throw new UserError('So‘rov topilmadi', 404);
                lead.done = Boolean(done);
                return lead;
            }),
    };
}
