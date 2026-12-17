import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserAiHandler } from '../netlify/functions/browser-ai.mjs';
import { createBrowserAiWorker } from '../netlify/functions/browser-ai-worker.mjs';
import { createBrowserAiResultHandler } from '../netlify/functions/browser-ai-result.mjs';

const baseUrl = 'https://area-way-search.netlify.app';
const workerUrl = `${baseUrl}/.netlify/functions/browser-ai-worker`;

function createStore() {
  const records = new Map();
  return {
    records,
    async get(key) {
      return records.get(key) || null;
    },
    async setJSON(key, value) {
      records.set(key, JSON.parse(JSON.stringify(value)));
    },
    async delete(key) {
      records.delete(key);
    },
  };
}

test('Netlify start handler queues a Gemini task and returns its job ID', async () => {
  const store = createStore();
  let dispatch;
  const handler = createBrowserAiHandler({
    storeFactory: () => store,
    dispatch: async (url, job) => {
      dispatch = { url: url.href, job };
      return new Response(null, { status: 202 });
    },
  });
  const response = await handler(new Request(`${baseUrl}/api/browser-ai`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({ provider: 'gemini', query: 'Portugal' }),
  }));
  const result = await response.json();

  assert.equal(response.status, 202);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.match(result.jobId, /^[0-9a-f-]{36}$/i);
  assert.equal(dispatch.url, workerUrl);
  assert.deepEqual(dispatch.job, { jobId: result.jobId });
  const savedJob = store.records.get(result.jobId);
  assert.deepEqual(savedJob, {
    status: 'pending',
    createdAt: savedJob.createdAt,
    query: 'Portugal',
  });
  assert.equal(typeof savedJob.createdAt, 'number');
});

test('Netlify background worker stores the Gemini result and same-origin pack URL', async () => {
  const store = createStore();
  const jobId = 'c0d15bf9-1a17-4cb0-9ac8-a014fe3443f6';
  const createdAt = Date.now();
  await store.setJSON(jobId, { status: 'pending', createdAt, query: 'Portugal' });
  let received;
  const worker = createBrowserAiWorker({
    storeFactory: () => store,
    search: async (query, _onUpdate, options) => {
      received = { query, chromiumPackUrl: options.chromiumPackUrl };
      return { provider: 'gemini-web', status: 'complete', text: 'Lisboa' };
    },
  });

  await worker(new Request(workerUrl, {
    method: 'POST',
    body: JSON.stringify({ jobId }),
  }));

  assert.deepEqual(received, {
    query: 'Portugal',
    chromiumPackUrl: `${baseUrl}/chromium-v158.0.1-pack.x64.tar`,
  });
  assert.deepEqual(store.records.get(jobId), {
    status: 'complete',
    createdAt,
    data: { provider: 'gemini-web', status: 'complete', text: 'Lisboa' },
  });
});

test('Netlify background worker persists scrape errors for the client', async () => {
  const store = createStore();
  const jobId = 'd5910413-61eb-42b8-8dcb-26f4125781cc';
  const createdAt = Date.now();
  await store.setJSON(jobId, { status: 'pending', createdAt, query: 'Portugal' });
  const worker = createBrowserAiWorker({
    storeFactory: () => store,
    search: async (_query, onUpdate) => {
      await onUpdate({ stage: 'waiting-for-answer' });
      throw new Error('Google requires sign-in.');
    },
  });

  await worker(new Request(workerUrl, {
    method: 'POST',
    body: JSON.stringify({ jobId }),
  }));

  assert.deepEqual(store.records.get(jobId), {
    status: 'error',
    createdAt,
    stage: 'waiting-for-answer',
    error: 'Google requires sign-in.',
  });
});

test('Netlify result handler returns processing and consumes completed jobs', async () => {
  const store = createStore();
  const processingId = 'e4e63e4e-4e84-4b79-9af0-16879964e95c';
  const completeId = 'f003e16d-06fd-4f3a-ad78-f71a66b654f0';
  const createdAt = Date.now();
  await store.setJSON(processingId, { status: 'processing', createdAt, stage: 'waiting-for-answer' });
  await store.setJSON(completeId, {
    status: 'complete',
    createdAt,
    data: { provider: 'gemini-web', status: 'complete', text: 'Lisboa' },
  });
  const handler = createBrowserAiResultHandler({ storeFactory: () => store });

  const processingResponse = await handler(new Request(
    `${baseUrl}/api/browser-ai-result?id=${processingId}`,
  ));
  assert.deepEqual(await processingResponse.json(), { status: 'processing', stage: 'waiting-for-answer' });
  assert.equal(store.records.has(processingId), true);

  const completeResponse = await handler(new Request(
    `${baseUrl}/api/browser-ai-result?id=${completeId}`,
  ));
  assert.deepEqual(await completeResponse.json(), {
    status: 'complete',
    createdAt,
    data: { provider: 'gemini-web', status: 'complete', text: 'Lisboa' },
  });
  assert.equal(store.records.has(completeId), false);
});

test('Netlify handlers reject invalid methods, origins and oversized start requests', async () => {
  const handler = createBrowserAiHandler({
    storeFactory: createStore,
    dispatch: async () => new Response(null, { status: 202 }),
  });
  const methodResponse = await handler(new Request(`${baseUrl}/api/browser-ai`));
  assert.equal(methodResponse.status, 405);

  const originResponse = await handler(new Request(`${baseUrl}/api/browser-ai`, {
    method: 'POST',
    headers: { Origin: 'https://other.example' },
    body: JSON.stringify({ provider: 'gemini', query: 'Portugal' }),
  }));
  assert.equal(originResponse.status, 403);

  const sizeResponse = await handler(new Request(`${baseUrl}/api/browser-ai`, {
    method: 'POST',
    headers: { 'Content-Length': '20000' },
    body: '{}',
  }));
  assert.equal(sizeResponse.status, 413);
});
