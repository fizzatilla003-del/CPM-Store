import { createBot } from './bot.mjs';
import { createShop, UserError } from './shop.mjs';
import { verifyInitData, webhookSecret } from './telegram.mjs';

const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });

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
        appUrl: env.APP_URL ?? env.URL,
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
        ['POST', /^\/telegram$/, async ({ request }) => {
            if (request.headers.get('x-telegram-bot-api-secret-token') !== webhookSecret(token)) throw new UserError('Ruxsat yo‘q', 403);
            // Always answer 200, otherwise Telegram keeps resending the same update.
            await bot.handle(await request.json()).catch((error) => console.error(error.message));
            return { ok: true };
        }],

        ['GET', /^\/admin\/state$/, async () => ({ ...(await shop.view({ all: true })), leads: await shop.leads() })],
        ['POST', /^\/admin\/items$/, async ({ request }) => ({ item: await shop.createItem(await request.json()) })],
        ['PATCH', /^\/admin\/items\/(\d+)$/, async ({ request, id }) => ({ item: await shop.updateItem(id, await request.json()) })],
        ['DELETE', /^\/admin\/items\/(\d+)$/, async ({ id }) => (await shop.deleteItem(id), { ok: true })],
        ['POST', /^\/admin\/photos$/, async ({ request }) => ({ id: await shop.savePhoto(await request.arrayBuffer()) })],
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
