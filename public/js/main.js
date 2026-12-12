import { adminScreen, designScreen, editScreen } from './admin.js';
import { api } from './api.js';
import { homeScreen, itemScreen } from './shop.js';
import { setBackButton, start, startParam } from './telegram.js';
import { h } from './ui.js';

const root = document.getElementById('app');
const screens = { home: homeScreen, item: itemScreen, admin: adminScreen, edit: editScreen, design: designScreen };

// Shared state. `leave` lets a screen ask before its unsaved changes are lost.
export const app = { shop: null, admin: null, homeFilter: { category: 0, query: '' }, leave: null };

const current = () => history.state ?? { name: 'home', depth: 0 };

export function go(name, params = {}) {
    history.replaceState({ ...current(), scroll: scrollY }, '');
    history.pushState({ name, depth: current().depth + 1, ...params }, '');
    render();
}

export function replace(params) {
    history.replaceState({ ...current(), ...params }, '');
}

export async function back() {
    if (app.leave && !(await app.leave())) return;
    app.leave = null;
    if (current().depth > 0) history.back();
    else {
        history.replaceState({ name: 'home', depth: 0 }, '');
        render();
    }
}

export function render() {
    const view = current();
    const isAdminView = ['admin', 'edit', 'design'].includes(view.name);
    const name = isAdminView && !app.shop.isAdmin ? 'home' : view.name;
    root.replaceChildren(screens[name](view));
    root.dataset.screen = name;
    setBackButton(name !== 'home');
    scrollTo(0, view.scroll ?? 0);
}

export async function refreshShop() {
    app.shop = await api('/shop');
    document.title = app.shop.settings.name;
}

// Links from the bot: ?item=12, ?view=admin, ?view=leads, ?view=edit&item=12, or startapp=item_12.
function firstView() {
    const query = new URLSearchParams(location.search);
    const item = Number(query.get('item') ?? startParam.match(/^item_(\d+)$/)?.[1]) || null;
    const view = query.get('view');
    if (view === 'admin' || view === 'leads') return { name: 'admin', tab: view === 'leads' ? 'leads' : 'items' };
    if (view === 'edit') return { name: 'edit', id: item };
    return item ? { name: 'item', id: item } : null;
}

async function boot() {
    root.replaceChildren(h('div', { class: 'loading', role: 'status', 'aria-label': 'Yuklanmoqda' }, h('i'), h('i'), h('i')));
    try {
        await refreshShop();
    } catch (error) {
        root.replaceChildren(
            h('div', { class: 'message' }, h('h1', {}, 'Do‘kon ochilmadi'), h('p', {}, error.message),
                h('button', { class: 'button primary', onclick: boot }, 'Qayta urinish')));
        return;
    }
    if (!history.state) {
        history.replaceState({ name: 'home', depth: 0 }, '');
        const view = firstView();
        if (view) history.pushState({ ...view, depth: 1 }, '');
    }
    render();
}

addEventListener('popstate', async () => {
    if (app.skipRender) {
        app.skipRender = false;
        return;
    }
    // The browser has already moved; step forward again if the user wants to keep editing.
    if (app.leave) {
        const { leave } = app;
        app.leave = null;
        if (!(await leave())) {
            app.leave = leave;
            app.skipRender = true;
            history.forward();
            return;
        }
    }
    render();
});

start(back);
boot();
