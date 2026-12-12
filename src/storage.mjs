import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

// Two interchangeable storages: Netlify Blobs in production, plain files locally.
// read(key) -> value|null, update(key, initial, change) -> change's return value.

export class BlobStorage {
    async #store() {
        const { getStore } = await import('@netlify/blobs');
        return getStore({ name: 'shop', consistency: 'strong' });
    }

    async read(key) {
        return (await this.#store()).get(key, { type: 'json' });
    }

    // Optimistic locking: if someone wrote in between, re-read and apply the change again.
    async update(key, initial, change) {
        const store = await this.#store();
        for (let attempt = 0; attempt < 6; attempt++) {
            const current = await store.getWithMetadata(key, { type: 'json' });
            const value = current?.data ?? structuredClone(initial);
            const result = change(value);
            const condition = current ? { onlyIfMatch: current.etag } : { onlyIfNew: true };
            const { modified } = await store.setJSON(key, value, condition);
            if (modified) return result;
            await new Promise((done) => setTimeout(done, 40 * 2 ** attempt));
        }
        throw new Error(`Could not write ${key}: too many concurrent changes`);
    }

    async putFile(key, bytes, type) {
        await (await this.#store()).set(key, bytes, { metadata: { type } });
    }

    async getFile(key) {
        const file = await (await this.#store()).getWithMetadata(key, { type: 'arrayBuffer' });
        return file && { bytes: file.data, type: file.metadata.type };
    }

    async deleteFile(key) {
        await (await this.#store()).delete(key);
    }
}

export class FileStorage {
    #queue = Promise.resolve();

    constructor(directory) {
        this.directory = directory;
    }

    #path(key) {
        return path.join(this.directory, key.replaceAll('/', '_'));
    }

    async read(key) {
        try {
            return JSON.parse(await readFile(`${this.#path(key)}.json`, 'utf8'));
        } catch (error) {
            if (error.code === 'ENOENT') return null;
            throw error;
        }
    }

    update(key, initial, change) {
        const run = async () => {
            const value = (await this.read(key)) ?? structuredClone(initial);
            const result = change(value);
            await mkdir(this.directory, { recursive: true });
            await writeFile(`${this.#path(key)}.json`, JSON.stringify(value, null, 2));
            return result;
        };
        const next = this.#queue.then(run);
        this.#queue = next.catch(() => {});
        return next;
    }

    async putFile(key, bytes, type) {
        await mkdir(this.directory, { recursive: true });
        await writeFile(this.#path(key), Buffer.from(bytes));
        await writeFile(`${this.#path(key)}.type`, type);
    }

    async getFile(key) {
        try {
            return { bytes: await readFile(this.#path(key)), type: await readFile(`${this.#path(key)}.type`, 'utf8') };
        } catch (error) {
            if (error.code === 'ENOENT') return null;
            throw error;
        }
    }

    async deleteFile(key) {
        await rm(this.#path(key), { force: true });
        await rm(`${this.#path(key)}.type`, { force: true });
    }
}
