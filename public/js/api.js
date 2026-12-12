import { initData } from './telegram.js';

export async function api(path, { method = 'GET', body } = {}) {
    const headers = initData ? { authorization: `tma ${initData}` } : {};
    const isFile = body instanceof Blob;
    if (body && !isFile) headers['content-type'] = 'application/json';
    let response;
    try {
        response = await fetch(`/api${path}`, { method, headers, body: body && !isFile ? JSON.stringify(body) : body });
    } catch {
        throw new Error('Internet aloqasi yo‘q. Qayta urinib ko‘ring');
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error ?? 'Xatolik yuz berdi. Qayta urinib ko‘ring');
    return data;
}

// Phone photos are 5 to 10 MB; 1600px JPEG is enough for the app and for Telegram.
export async function uploadPhoto(file) {
    let bitmap;
    try {
        bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
        throw new Error('Bu rasmni ochib bo‘lmadi. JPG yoki PNG tanlang');
    }
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.84));
    return (await api('/admin/photos', { method: 'POST', body: blob })).id;
}
