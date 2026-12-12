import { createApp } from '../../src/app.mjs';
import { BlobStorage } from '../../src/storage.mjs';
import { createTelegram } from '../../src/telegram.mjs';

let app;

export default (request) => {
    app ??= createApp({
        storage: new BlobStorage(),
        telegram: createTelegram(process.env.BOT_TOKEN),
        env: process.env,
    });
    return app(request);
};

export const config = { path: '/api/*' };
