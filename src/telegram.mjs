import { createHmac, timingSafeEqual } from 'node:crypto';

export function createTelegram(token) {
    if (!token) throw new Error('BOT_TOKEN is not set');
    return async function call(method, params = {}) {
        const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(params),
            signal: AbortSignal.timeout(8000),
        });
        const data = await response.json();
        if (!data.ok) throw new Error(`Telegram ${method}: ${data.description}`);
        return data.result;
    };
}

const hmac = (key, text) => createHmac('sha256', key).update(text).digest();

export function signInitData(fields, token) {
    const params = new URLSearchParams(fields);
    params.delete('hash');
    const text = [...params].map(([key, value]) => `${key}=${value}`).sort().join('\n');
    return hmac(hmac('WebAppData', token), text).toString('hex');
}

const MAX_AGE_SECONDS = 24 * 60 * 60;

// Returns the Telegram user only if Telegram itself signed the data for this bot.
export function verifyInitData(initData, token) {
    if (!initData) return null;
    const params = new URLSearchParams(initData);
    const given = Buffer.from(params.get('hash') ?? '', 'hex');
    const expected = Buffer.from(signInitData(params, token), 'hex');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
    const age = Date.now() / 1000 - Number(params.get('auth_date'));
    if (!(age < MAX_AGE_SECONDS)) return null;
    try {
        const user = JSON.parse(params.get('user'));
        return Number.isSafeInteger(user?.id) ? user : null;
    } catch {
        return null;
    }
}

// Telegram sends this back with every webhook call, so nobody else can post fake updates.
export const webhookSecret = (token) => hmac(token, 'webhook').toString('hex');
