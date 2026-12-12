import { createBot } from './bot.mjs';
import { createShop, UserError, VIDEO_PART } from './shop.mjs';
import { verifyInitData, webhookSecret } from './telegram.mjs';

const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });

// Players ask for a video piece by piece (iPhones refuse to play it otherwise).
// Each answer stays inside one stored part, and the player asks again for the rest.
async function videoResponse(shop, id, range) {
    const { size, type, parts } = shop.videoInfo(id);
    const headers = {
        'content-type': type,
        'accept-ranges': 'bytes',
        'cache-control': 'private, max-age=31536000, immutable', // private: a shared cache could mix up the pieces
        'x-content-type-options': 'nosniff',
    };
    const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(range ?? '') ?? [];
    if (from || to) {
        const start = from ? Number(from) : Math.max(size - Number(to), 0);
        const last = from && to ? Math.min(Number(to), size - 1) : size - 1;
        if (start >= size || last < start) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
        const part = Math.floor(start / VIDEO_PART);
        const offset = part * VIDEO_PART;
        const bytes = (await shop.videoPart(id, part)).slice(start - offset, last - offset + 1);
        return new Response(bytes, {
            status: 206,
            headers: { ...headers, 'content-length': String(bytes.length), 'content-range': `bytes ${start}-${start + bytes.length - 1}/${size}` },
        });
    }
    let next = 1;
    const first = await shop.videoPart(id, 0);
    const body = new ReadableStream({
        start: (controller) => controller.enqueue(first),
        async pull(controller) {
            if (next >= parts) return controller.close();
            controller.enqueue(await shop.videoPart(id, next++));
        },
    });
    return new Response(body, { headers: { ...headers, 'content-length': String(size) } });
}

export function createApp({ storage, telegram, env }) {
    const token = env.BOT_TOKEN;
    const adminId = Number(env.ADMIN_ID);
    if (!token || !adminId) throw new Error('BOT_TOKEN and ADMIN_ID must be set');

    const shop = createShop(storage);
    const bot = createBot({
        telegram,
        shop,
        adminId,
        adminUsername: env.ADMIN_USERNAME,
        // On Netlify, URL is the site's real address, so an outdated APP_URL cannot lead to an old site.
        appUrl: env.URL ?? env.APP_URL,
    });

    const routes = [
        ['GET', /^\/shop$/, async ({ user }) => {
            const [view, admin] = await Promise.all([shop.view(), bot.adminContact()]);
            return { ...view, admin, isAdmin: user?.id === adminId, botUsername: env.BOT_USERNAME };
        }],
        ['POST', /^\/items\/(\d+)\/contact$/, async ({ user, id }) => {
            const item = await shop.item(id);
            if (!item) throw new UserError('E’lon topilmadi', 404);
            if (user && user.id !== adminId && item.status === 'active') {
                const lead = await shop.addLead(user, item);
                if (lead) await bot.notifyLead(lead).catch((error) => console.error(error.message));
            }
            return { ok: true };
        }],
        ['GET', /^\/photos\/([0-9a-f-]{36})$/, async ({ match }) => {
            const photo = await shop.photo(match[1]);
            if (!photo) throw new UserError('Rasm topilmadi', 404);
            return new Response(photo.bytes, {
                headers: {
                    'content-type': photo.type,
                    'cache-control': 'public, max-age=31536000, immutable',
                    'x-content-type-options': 'nosniff',
                },
            });
        }],
        ['GET', /^\/videos\/([0-9a-z.-]+)$/, ({ request, match }) => videoResponse(shop, match[1], request.headers.get('range'))],
        ['POST', /^\/telegram$/, async ({ request }) => {
            if (request.headers.get('x-telegram-bot-api-secret-token') !== webhookSecret(token)) throw new UserError('Ruxsat yo‘q', 403);
            // Always answer 200, otherwise Telegram keeps resending the same update.
            await bot.handle(await request.json()).catch((error) => console.error(error.message));
            return { ok: true };
        }],

        ['GET', /^\/admin\/state$/, async () => ({ ...(await shop.view({ all: true })), leads: await shop.leads() })],
        ['PATCH', /^\/admin\/settings$/, async ({ request }) => ({ settings: await shop.updateSettings(await request.json()) })],
        ['POST', /^\/admin\/items$/, async ({ request }) => ({ item: await shop.createItem(await request.json()) })],
        ['PATCH', /^\/admin\/items\/(\d+)$/, async ({ request, id }) => ({ item: await shop.updateItem(id, await request.json()) })],
        ['DELETE', /^\/admin\/items\/(\d+)$/, async ({ id }) => (await shop.deleteItem(id), { ok: true })],
        ['POST', /^\/admin\/photos$/, async ({ request }) => ({ id: await shop.savePhoto(await request.arrayBuffer()) })],
        ['POST', /^\/admin\/videos$/, async ({ request }) => ({
            id: await shop.startVideo(Number(new URL(request.url).searchParams.get('size')), await request.arrayBuffer()),
        })],
        ['POST', /^\/admin\/videos\/([0-9a-z.-]+)\/(\d+)$/, async ({ request, match }) => {
            await shop.saveVideoPart(match[1], Number(match[2]), await request.arrayBuffer());
            return { ok: true };
        }],
        ['POST', /^\/admin\/categories$/, async ({ request }) => ({ category: await shop.createCategory(await request.json()) })],
        ['PATCH', /^\/admin\/categories\/(\d+)$/, async ({ request, id }) => ({ category: await shop.renameCategory(id, await request.json()) })],
        ['DELETE', /^\/admin\/categories\/(\d+)$/, async ({ id }) => (await shop.deleteCategory(id), { ok: true })],
        ['PATCH', /^\/admin\/leads\/(\d+)$/, async ({ request, id }) => ({ lead: await shop.setLeadDone(id, (await request.json()).done) })],
    ];

    return async function handle(request) {
        try {
            const path = new URL(request.url).pathname.replace(/^\/api/, '');
            const initData = request.headers.get('authorization')?.replace(/^tma /, '');
            const user = verifyInitData(initData, token);

            // The single gate for everything the admin can do.
            if (path.startsWith('/admin/') && user?.id !== adminId) {
                throw user ? new UserError('Bu bo‘lim faqat admin uchun', 403) : new UserError('Ilovani Telegram’dan qayta oching', 401);
            }
            for (const [method, pattern, run] of routes) {
                const match = method === request.method && path.match(pattern);
                if (!match) continue;
                const result = await run({ request, user, match, id: Number(match[1]) });
                return result instanceof Response ? result : json(result);
            }
            return json({ error: 'Topilmadi' }, 404);
        } catch (error) {
            if (error instanceof UserError) return json({ error: error.message }, error.status);
            if (error instanceof SyntaxError) return json({ error: 'So‘rov noto‘g‘ri' }, 400);
            console.error(error);
            return json({ error: 'Serverda xatolik. Birozdan keyin urinib ko‘ring' }, 500);
        }
    };
}
