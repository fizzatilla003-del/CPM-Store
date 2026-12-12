// Shared by the web app and the bot.
export function formatPrice(price, currency) {
    const [whole, cents] = String(price).split('.');
    const amount = whole.replace(/\B(?=(\d{3})+$)/g, ' ') + (cents ? `.${cents.padEnd(2, '0')}` : '');
    return currency === 'USD' ? `$${amount}` : `${amount} so‘m`;
}

export const lotNumber = (id) => String(id).padStart(3, '0');

export function contactUrl(username, item) {
    const base = `https://t.me/${username}`;
    if (!item) return base;
    const text = `Salom! №${lotNumber(item.id)} “${item.name}” (${formatPrice(item.price, item.currency)}) hali sotuvdami?`;
    return `${base}?text=${encodeURIComponent(text.replaceAll(' ', ' '))}`;
}
