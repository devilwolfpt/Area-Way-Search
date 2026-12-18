import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { generateCopilotSummary } = require('../lib/copilot-search.js');
const delimiter = '::csbreak::';

function streamResponse(events, status = 200) {
  return new Response(
    events.map((event) => `${JSON.stringify(event)}\n${delimiter}\n`).join(''),
    {
      status,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    },
  );
}

test('retries a generation rejected by Copilot once with a fresh conversation', async () => {
  const originalFetch = globalThis.fetch;
  let homepageRequests = 0;
  let createRequests = 0;
  let generationRequests = 0;

  globalThis.fetch = async (input) => {
    const url = new URL(String(input));

    if (url.pathname === '/') {
      homepageRequests += 1;
      return new Response('', {
        headers: { 'Set-Cookie': `MUID=session-${homepageRequests}; Path=/` },
      });
    }

    if (url.pathname.endsWith('/conversations')) {
      createRequests += 1;
      return new Response(
        JSON.stringify({ conversation_id: `conversation-${createRequests}` }),
        {
          status: 201,
          headers: { ETag: `etag-${createRequests}` },
        },
      );
    }

    if (url.pathname.endsWith('/generate')) {
      generationRequests += 1;

      if (generationRequests === 1) {
        return streamResponse([
          {
            type: 'clientEndpointError',
            value: { message: 'Generation could not be completed.' },
          },
        ]);
      }

      return streamResponse([
        {
          type: 'htmlFragment',
          value: {
            insertionId: '.cht_text',
            operation: 0,
            levelFragments: [[0, '<p>Resposta do Copilot</p>']],
          },
        },
        { type: 'responseEnd', value: {} },
      ]);
    }

    throw new Error(`Unexpected request: ${url.pathname}`);
  };

  try {
    const result = await generateCopilotSummary('Pergunta de teste');

    assert.equal(result.status, 'complete');
    assert.equal(result.blocks[0].text, 'Resposta do Copilot');
    assert.equal(result.conversation.conversationId, 'conversation-2');
    assert.equal(homepageRequests, 2);
    assert.equal(createRequests, 2);
    assert.equal(generationRequests, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('does not retry non-stream Copilot HTTP errors', async () => {
  const originalFetch = globalThis.fetch;
  let generationRequests = 0;

  globalThis.fetch = async (input) => {
    const url = new URL(String(input));

    if (url.pathname === '/') {
      return new Response('', {
        headers: { 'Set-Cookie': 'MUID=session; Path=/' },
      });
    }

    if (url.pathname.endsWith('/conversations')) {
      return new Response(
        JSON.stringify({ conversation_id: 'conversation-1' }),
        {
          status: 201,
          headers: { ETag: 'etag-1' },
        },
      );
    }

    if (url.pathname.endsWith('/generate')) {
      generationRequests += 1;
      return new Response('Unavailable', { status: 503 });
    }

    throw new Error(`Unexpected request: ${url.pathname}`);
  };

  try {
    await assert.rejects(
      generateCopilotSummary('Pergunta de teste'),
      /HTTP 503/,
    );
    assert.equal(generationRequests, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
