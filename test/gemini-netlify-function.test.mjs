import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserAiHandler } from '../netlify/functions/browser-ai.mjs';

const url = 'https://area-way-search.netlify.app/api/browser-ai';

async function readEvents(response) {
  return (await response.text()).trim().split('\n').map(line => JSON.parse(line));
}

test('Netlify Gemini handler streams initial answers and updates', async () => {
  let receivedQuery = '';
  let receivedPackUrl = '';
  const handler = createBrowserAiHandler({
    search: async (query, onUpdate, options) => {
      receivedQuery = query;
      receivedPackUrl = options.chromiumPackUrl;
      onUpdate({ text: 'partial' });
      return { provider: 'gemini-web', status: 'complete', text: 'answer' };
    },
  });
  const response = await handler(new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: new URL(url).origin },
    body: JSON.stringify({ provider: 'gemini', query: 'Portugal' }),
  }));

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(receivedQuery, 'Portugal');
  assert.equal(receivedPackUrl, 'https://area-way-search.netlify.app/chromium-v158.0.1-pack.x64.tar');
  assert.deepEqual(await readEvents(response), [
    { type: 'update', data: { provider: 'gemini-web', status: 'streaming', text: '', sources: [] } },
    { type: 'update', data: { text: 'partial' } },
    { type: 'done', data: { provider: 'gemini-web', status: 'complete', text: 'answer' } },
  ]);
});

test('Netlify Gemini handler sends progress before the browser work completes', async () => {
  let finishSearch;
  const handler = createBrowserAiHandler({
    search: () => new Promise(resolve => { finishSearch = resolve; }),
  });
  const response = await handler(new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: 'gemini', query: 'Portugal' }),
  }));
  const reader = response.body.getReader();
  const first = await reader.read();
  const initialEvent = JSON.parse(new TextDecoder().decode(first.value).trim());

  assert.deepEqual(initialEvent, {
    type: 'update',
    data: {
      provider: 'gemini-web',
      status: 'streaming',
      text: '',
      sources: [],
    },
  });
  assert.equal(typeof finishSearch, 'function');

  finishSearch({ provider: 'gemini-web', status: 'complete', text: 'Lisboa' });
  const finalEvent = await reader.read();
  assert.equal(JSON.parse(new TextDecoder().decode(finalEvent.value).trim()).type, 'done');
  await reader.cancel();
});

test('Netlify Gemini handler routes follow-ups to the live conversation', async () => {
  let received;
  const handler = createBrowserAiHandler({
    followUp: async (conversationId, message, onUpdate) => {
      received = { conversationId, message };
      onUpdate({ text: 'follow-up' });
      return { provider: 'gemini-web', status: 'complete', text: 'continued' };
    },
  });
  const response = await handler(new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: new URL(url).origin },
    body: JSON.stringify({
      provider: 'gemini',
      conversationId: 'conversation-id',
      message: 'Tell me more',
    }),
  }));

  assert.equal(response.status, 200);
  assert.deepEqual(received, {
    conversationId: 'conversation-id',
    message: 'Tell me more',
  });
  assert.deepEqual((await readEvents(response)).map(event => event.type), ['update', 'update', 'done']);
});

test('Netlify Gemini handler rejects invalid methods, origins and oversized inputs', async () => {
  const handler = createBrowserAiHandler();
  const methodResponse = await handler(new Request(url));
  assert.equal(methodResponse.status, 405);

  const originResponse = await handler(new Request(url, {
    method: 'POST',
    headers: { Origin: 'https://other.example' },
    body: JSON.stringify({ provider: 'gemini', query: 'Portugal' }),
  }));
  assert.equal(originResponse.status, 403);

  const sizeResponse = await handler(new Request(url, {
    method: 'POST',
    headers: { 'Content-Length': '20000' },
    body: '{}',
  }));
  assert.equal(sizeResponse.status, 413);
});
