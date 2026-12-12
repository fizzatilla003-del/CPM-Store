// Local preview. Listings live in .data/, and nothing is ever sent to Telegram.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { createApp } from '../src/app.mjs';
import { FileStorage } from '../src/storage.mjs';
import { signInitData } from '../src/telegram.mjs';

const port = Number(process.env.PORT ?? 4173);
const root = path.resolve('public');
const types = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.woff2': 'font/woff2',
};
const telegram = async (method, params) => {
    if (method === 'getChat') return { username: process.env.ADMIN_USERNAME, first_name: 'Izzatilla' };
    console.log(`[telegram] ${method}`, JSON.stringify(params));
};
const app = createApp({ storage: new FileStorage(process.env.DATA_DIR ?? '.data'), telegram, env: process.env });

// Opens the app the way Telegram does, signed in as the admin or as a test buyer.
function loginUrl(role, query) {
    const user =
        role === 'admin'
            ? { id: Number(process.env.ADMIN_ID), first_name: 'Izzatilla' }
            : { id: 1001, first_name: 'Sardor', username: 'sardor_test' };
    const fields = { auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify(user) };
    const data = new URLSearchParams({ ...fields, hash: signInitData(fields, process.env.BOT_TOKEN) });
    return `/${query}#tgWebAppData=${encodeURIComponent(data)}&tgWebAppVersion=8.0&tgWebAppPlatform=web`;
}

createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`);
    if (url.pathname.startsWith('/api/')) {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const body = ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks);
        const response = await app(new Request(url, { method: req.method, headers: req.headers, body }));
        res.writeHead(response.status, Object.fromEntries(response.headers));
        return res.end(Buffer.from(await response.arrayBuffer()));
    }
    if (url.pathname === '/dev/admin' || url.pathname === '/dev/buyer') {
        res.writeHead(302, { location: loginUrl(url.pathname.slice(5), url.search) });
        return res.end();
    }
    const file = path.join(root, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
    try {
        if (!file.startsWith(root + path.sep)) throw new Error('outside public');
        const body = await readFile(file);
        res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
        res.end(body);
    } catch {
        res.writeHead(404).end('Topilmadi');
    }
}).listen(port, '127.0.0.1', () => {
    console.log(`Xaridor: http://localhost:${port}/dev/buyer\nAdmin:   http://localhost:${port}/dev/admin`);
});
