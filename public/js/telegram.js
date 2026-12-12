const tg = window.Telegram?.WebApp;

export const initData = tg?.initData ?? '';
export const startParam = tg?.initDataUnsafe?.start_param ?? '';

const supports = (version) => Boolean(initData && tg.isVersionAtLeast(version));
// The local preview signs in like Telegram, but there is no Telegram around it to open links.
const isPreview = ['localhost', '127.0.0.1'].includes(location.hostname);

export function applyTheme() {
    const dark = initData ? tg.colorScheme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    if (supports('6.1')) {
        const background = getComputedStyle(document.documentElement).getPropertyValue('--background').trim();
        tg.setHeaderColor(background);
        tg.setBackgroundColor(background);
    }
}

export function start(onBack) {
    applyTheme();
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
    if (!initData) return;
    tg.ready();
    tg.expand();
    tg.onEvent('themeChanged', applyTheme);
    if (supports('6.1')) tg.BackButton.onClick(onBack);
}

export function setBackButton(visible) {
    document.documentElement.classList.toggle('has-native-back', supports('6.1') && !isPreview);
    if (supports('6.1')) tg.BackButton[visible ? 'show' : 'hide']();
}

export function openTelegram(url) {
    if (initData && !isPreview) tg.openTelegramLink(url);
    else window.open(url, '_blank', 'noopener');
}

export function haptic(kind) {
    if (!supports('6.1')) return;
    if (kind === 'tap') tg.HapticFeedback.impactOccurred('light');
    else tg.HapticFeedback.notificationOccurred(kind);
}

export function guardClosing(on) {
    if (supports('6.2')) tg[on ? 'enableClosingConfirmation' : 'disableClosingConfirmation']();
}
