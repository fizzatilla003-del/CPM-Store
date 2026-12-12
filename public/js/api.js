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
    return savePhoto(canvas);
}

async function savePhoto(canvas) {
    const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.84));
    return (await api('/admin/photos', { method: 'POST', body: blob })).id;
}

const VIDEO_PART = 3 * 1024 * 1024; // The same as in src/shop.mjs.

// Sends the video in parts. A part that fails on a weak connection is tried three times.
export async function uploadVideo(file, onprogress) {
    if (file.size > 50 * 1024 * 1024) throw new Error('Video 50 MB dan katta. Qisqaroq video tanlang');
    const send = async (path, part) => {
        for (let attempt = 1; ; attempt++) {
            try {
                return await api(path, { method: 'POST', body: file.slice(part * VIDEO_PART, (part + 1) * VIDEO_PART) });
            } catch (error) {
                if (attempt === 3) throw error;
                await new Promise((done) => setTimeout(done, attempt * 1000));
            }
        }
    };
    const parts = Math.ceil(file.size / VIDEO_PART);
    const { id } = await send(`/admin/videos?size=${file.size}`, 0);
    for (let part = 1; part < parts; part++) {
        onprogress(Math.round((part / parts) * 100));
        await send(`/admin/videos/${id}/${part}`, part);
    }
    return id;
}

// A frame of the video as the main photo, for listings that have no photo. Returns null if the phone cannot do it.
export async function photoFromVideo(file) {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = URL.createObjectURL(file);
    try {
        const ready = (name) => new Promise((done, fail) => {
            video.addEventListener(name, done, { once: true });
            video.addEventListener('error', fail, { once: true });
            setTimeout(fail, 8000);
        });
        await ready('loadeddata');
        const seeked = ready('seeked');
        video.currentTime = Math.min(1, (video.duration || 0) / 2);
        await seeked;
        const scale = Math.min(1, 1600 / Math.max(video.videoWidth, video.videoHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
        return await savePhoto(canvas);
    } catch {
        return null;
    } finally {
        URL.revokeObjectURL(video.src);
    }
}
