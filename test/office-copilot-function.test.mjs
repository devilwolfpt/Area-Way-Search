import test from 'node:test';
import assert from 'node:assert/strict';
import { createOfficeCopilotHandler } from '../netlify/functions/office-copilot.mjs';

const baseUrl = 'https://area-way-search.netlify.app/api/office-copilot';
const sessionId = 'c0d15bf9-1a17-4cb0-9ac8-a014fe3443f6';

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

function copilotResult(text, sessionCookies = 'MUID=test') {
  const conversation = {
    conversationId: 'bing-conversation',
    impressionId: 'impression',
    etag: 'etag-1',
  };
  Object.defineProperty(conversation, 'sessionCookies', { value: sessionCookies });
  return {
    type: 'done',
    blocks: [{ kind: 'paragraph', text }],
    sources: [],
    conversation,
  };
}

test('Office Copilot starts a conversation and stores the private Bing session', async () => {
  const store = createStore();
  const handler = createOfficeCopilotHandler({
    storeFactory: () => store,
    startChat: async message => {
      assert.equal(message, 'Resume o documento');
      return copilotResult('Resumo concluído');
    },
    now: () => 1000,
    createId: () => sessionId,
  });

  const response = await handler(new Request(baseUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: ' Resume o documento ' }),
  }));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), '*');
  assert.deepEqual(result, {
    type: 'done',
    text: 'Resumo concluído',
    conversationId: sessionId,
    sources: [],
  });
  assert.deepEqual(store.records.get(sessionId), {
    conversation: {
      conversationId: 'bing-conversation',
      impressionId: 'impression',
      etag: 'etag-1',
    },
    sessionCookies: 'MUID=test',
    expiresAt: 1801000,
  });
});

test('Office Copilot continues a conversation with server-held cookies and refreshes expiry', async () => {
  const store = createStore();
  await store.setJSON(sessionId, {
    conversation: {
      conversationId: 'bing-conversation',
      impressionId: 'impression',
      etag: 'etag-1',
    },
    sessionCookies: 'MUID=private',
    expiresAt: 5000,
  });
  let received;
  const handler = createOfficeCopilotHandler({
    storeFactory: () => store,
    continueChat: async (payload, _unused, cookies) => {
      received = { payload, cookies };
      return copilotResult('Resposta seguinte', 'MUID=refreshed');
    },
    now: () => 2000,
  });

  const response = await handler(new Request(baseUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'Continua', conversationId: sessionId }),
  }));

  assert.equal(response.status, 200);
  assert.deepEqual(received, {
    payload: {
      message: 'Continua',
      conversation: {
        conversationId: 'bing-conversation',
        impressionId: 'impression',
        etag: 'etag-1',
      },
    },
    cookies: 'MUID=private',
  });
  assert.equal((await response.json()).text, 'Resposta seguinte');
  assert.equal(store.records.get(sessionId).sessionCookies, 'MUID=refreshed');
  assert.equal(store.records.get(sessionId).expiresAt, 1802000);
});

test('Office Copilot rejects malformed, oversized and expired requests clearly', async () => {
  const store = createStore();
  const handler = createOfficeCopilotHandler({ storeFactory: () => store, now: () => 10000 });

  const options = await handler(new Request(baseUrl, { method: 'OPTIONS' }));
  assert.equal(options.status, 204);
  assert.equal(options.headers.get('access-control-allow-methods'), 'POST, OPTIONS');

  const invalid = await handler(new Request(baseUrl, {
    method: 'POST',
    body: JSON.stringify({ message: ' ' }),
  }));
  assert.equal(invalid.status, 400);

  const oversized = await handler(new Request(baseUrl, {
    method: 'POST',
    headers: { 'Content-Length': '20000' },
    body: '{}',
  }));
  assert.equal(oversized.status, 413);

  await store.setJSON(sessionId, { expiresAt: 9999 });
  const expired = await handler(new Request(baseUrl, {
    method: 'POST',
    body: JSON.stringify({ message: 'Olá', conversationId: sessionId }),
  }));
  assert.equal(expired.status, 410);
  assert.equal(store.records.has(sessionId), false);
});
