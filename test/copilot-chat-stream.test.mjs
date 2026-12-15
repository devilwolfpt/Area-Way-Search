import assert from 'node:assert/strict';
import searchStream from '../netlify/functions/search-stream.mjs';
import copilotChat from '../lib/copilot-chat.js';
import copilotSearch from '../lib/copilot-search.js';

const { streamCopilotChat, completeCopilotChat } = copilotChat;
const { localeInstruction, buildInitialPrompt } = copilotSearch;

const finalAnswer = {
  blocks: [{ kind: 'paragraph', text: 'Resposta completa', sources: [] }],
  sources: [{ url: 'https://example.com/', domain: 'example.com', label: 'Exemplo' }],
  conversation: {
    conversationId: 'conversation-2',
    impressionId: 'impression-1',
    etag: 'etag-2',
  },
};

{
  const events = [];
  await streamCopilotChat({ message: 'pergunta' }, event => events.push(event), async (payload, onUpdate) => {
    onUpdate({
      blocks: [{ kind: 'paragraph', text: 'Resposta parcial', sources: [] }],
      sources: [],
    });
    onUpdate(finalAnswer);
    return finalAnswer;
  });
  assert.deepEqual(events.map(event => event.type), ['update', 'update', 'done']);
  assert.equal(events[0].blocks[0].text, 'Resposta parcial');
  assert.equal(events.at(-1).conversation.etag, 'etag-2');
  assert.equal(events.at(-1).blocks[0].text, 'Resposta completa');
}

{
  const events = [];
  await streamCopilotChat({}, event => events.push(event), async () => {
    throw new Error('Bing indisponível');
  });
  assert.deepEqual(events, [{ type: 'error', error: 'Bing indisponível' }]);
}

{
  const conversation = {
    conversationId: 'conversation-1',
    impressionId: 'impression-1',
    etag: 'etag-1',
  };
  const events = [];
  await streamCopilotChat({
    message: 'O que é de forma resumida o Opera GX?',
    conversation,
    geo: { cc: 'PT', mkt: 'pt-PT' },
  }, event => events.push(event), async (payload, onUpdate) => {
    assert.equal(payload.message, 'O que é de forma resumida o Opera GX?');
    assert.equal(payload.conversation, conversation);
    onUpdate({
      blocks: [{ kind: 'paragraph', text: 'O Opera GX é um navegador.', sources: [] }],
      sources: [],
    });
    const error = new Error('Bing Copilot não conseguiu gerar uma resposta (HTTP 503)');
    error.statusCode = 503;
    error.provider = 'bing-copilot';
    throw error;
  });
  assert.deepEqual(events.map(event => event.type), ['update', 'error']);
  assert.equal(events[0].blocks[0].text, 'O Opera GX é um navegador.');
  assert.equal(events[1].statusCode, 503);
  assert.equal(events[1].provider, 'bing-copilot');
  assert.match(events[1].error, /HTTP 503/);
}

{
  assert.deepEqual(
    await completeCopilotChat({ message: 'pergunta' }, async () => finalAnswer),
    {
      type: 'done',
      blocks: finalAnswer.blocks,
      sources: finalAnswer.sources,
      conversation: finalAnswer.conversation,
    },
  );
  const providerError = new Error('Bing indisponível');
  providerError.statusCode = 503;
  providerError.provider = 'bing-copilot';
  assert.deepEqual(
    await completeCopilotChat({ message: 'pergunta' }, async () => { throw providerError; }),
    {
      type: 'error',
      error: 'Bing indisponível',
      statusCode: 503,
      provider: 'bing-copilot',
    },
  );
}

{
  const sessionCookies = 'MUID=anonymous123';
  let receivedCookies;
  await completeCopilotChat({ message: 'pergunta' }, async (payload, onUpdate, cookies) => {
    receivedCookies = cookies;
    return finalAnswer;
  }, sessionCookies);
  assert.equal(receivedCookies, sessionCookies);
}

assert.equal(localeInstruction({ cc: 'PT', mkt: 'pt-PT' }), 'Portuguese');
assert.equal(localeInstruction({ cc: 'US', mkt: 'en-US' }), 'English');
assert.match(buildInitialPrompt('Opera GX', { cc: 'PT', mkt: 'pt-PT' }), /UI locale is Portuguese/);
assert.match(buildInitialPrompt('Opera GX', { cc: 'PT', mkt: 'pt-PT' }), /no more than two short paragraphs/);

{
  const response = await searchStream(new Request('http://localhost/.netlify/functions/search-stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: '' }),
  }));
  assert.equal(response.headers.get('content-type'), 'application/x-ndjson; charset=utf-8');
  const events = (await response.text()).trim().split('\n').map(line => JSON.parse(line));
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'error');
  assert.match(events[0].error, /mensagem/i);
}

{
  const response = await searchStream(new Request('http://localhost/.netlify/functions/search-stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{',
  }));
  assert.equal(response.status, 400);
  const event = JSON.parse((await response.text()).trim());
  assert.equal(event.type, 'error');
  assert.equal(event.error, 'Pedido JSON inválido');
}

{
  const response = await searchStream(new Request('http://localhost/.netlify/functions/search-stream', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    },
    body: '{',
  }));
  assert.equal(response.status, 400);
  assert.match(response.headers.get('content-type'), /application\/json/);
  assert.deepEqual(await response.json(), { type: 'error', error: 'Pedido JSON inválido' });
}

{
  const response = await searchStream(new Request('http://localhost/.netlify/functions/search-stream', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    },
    body: JSON.stringify({ message: 'follow-up', conversation: {} }),
  }));
  assert.equal(response.status, 400);
  assert.match(response.headers.get('content-type'), /application\/json/);
  const event = await response.json();
  assert.equal(event.type, 'error');
  assert.match(event.error, /conversa do Bing Copilot é inválida/i);
}

console.log('Copilot chat NDJSON stream tests passed');
