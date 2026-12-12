import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { BlobsServer } from '@netlify/blobs/server';
import { BlobStorage } from '../src/storage.mjs';

let directory;
let server;
before(async () => {
    directory = await mkdtemp(path.join(tmpdir(), 'blobs-'));
    server = new BlobsServer({ directory, token: 'test' });
    const { port } = await server.start();
    const url = `http://localhost:${port}`;
    const context = { edgeURL: url, uncachedEdgeURL: url, siteID: 'site', token: 'test' };
    process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify(context)).toString('base64');
});
after(async () => {
    await server.stop();
    await rm(directory, { recursive: true, force: true });
});

test('Netlify storage: missing key, first write, later write', async () => {
    const storage = new BlobStorage();
    assert.equal(await storage.read('catalog'), null);
    for (const expected of [1, 2, 3]) {
        assert.equal(await storage.update('catalog', { count: 0 }, (data) => ++data.count), expected);
    }
    assert.deepEqual(await storage.read('catalog'), { count: 3 });
});

test('Netlify storage: photos keep their bytes and type, and can be deleted', async () => {
    const storage = new BlobStorage();
    await storage.putFile('photo/a', new Uint8Array([1, 2, 3]).buffer, 'image/jpeg');
    const file = await storage.getFile('photo/a');
    assert.deepEqual([...new Uint8Array(file.bytes)], [1, 2, 3]);
    assert.equal(file.type, 'image/jpeg');
    await storage.deleteFile('photo/a');
    assert.equal(await storage.getFile('photo/a'), null);
});
