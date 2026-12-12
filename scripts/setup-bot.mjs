// Points the bot at the deployed site. Run once after the first deploy.
import { ADMIN_COMMANDS, COMMANDS } from '../src/bot.mjs';
import { createTelegram, webhookSecret } from '../src/telegram.mjs';

const { BOT_TOKEN, ADMIN_ID, APP_URL } = process.env;
const telegram = createTelegram(BOT_TOKEN);

// Do not take the bot away from its current service until the new one answers.
const health = await fetch(`${APP_URL}/api/shop`).then((response) => response.json()).catch(() => null);
if (!health?.admin) {
    console.error(`${APP_URL} hali yangi versiyada emas. Avval deploy qiling, keyin qayta ishga tushiring.`);
    process.exit(1);
}

await telegram('setWebhook', {
    url: `${APP_URL}/api/telegram`,
    secret_token: webhookSecret(BOT_TOKEN),
    allowed_updates: ['message', 'callback_query'],
});
await telegram('setMyCommands', { commands: COMMANDS });
await telegram('setMyCommands', { commands: ADMIN_COMMANDS, scope: { type: 'chat', chat_id: Number(ADMIN_ID) } });
await telegram('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Ochish', web_app: { url: `${APP_URL}/` } } });
await telegram('setMyDescription', {
    description: 'Car Parking uchun mashina va akkauntlar.\n\nMenyudan tanlang, narxini ko‘ring va to‘g‘ridan-to‘g‘ri adminga yozing.',
});
await telegram('setMyShortDescription', { short_description: 'Car Parking uchun mashina va akkauntlar, narxlari bilan' });
console.log('Bot sozlandi:', (await telegram('getWebhookInfo')).url);
