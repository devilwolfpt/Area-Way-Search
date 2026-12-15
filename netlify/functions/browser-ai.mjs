import { randomUUID } from 'node:crypto';
import { getBrowserAiJobsStore } from '../../lib/browser-ai-jobs.mjs';

const MAX_BODY_BYTES = 16 * 1024;
const RESPONSE_HEADERS = {
  'Cache-Control': 'no-store',
  'Content-Type': 'application/json; charset=utf-8',
};

function errorResponse(message, status) {
  return new Response(message, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'Content-Type': 'text/plain; charset=utf-8',
    },
  });
}

function jsonResponse(data, status) {
  return new Response(JSON.stringify(data), { status, headers: RESPONSE_HEADERS });
}

export function createBrowserAiHandler({
  storeFactory = getBrowserAiJobsStore,
  dispatch = (url, job) => fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(job),
  }),
} = {}) {
  return async function handleBrowserAi(request) {
    if (request.method !== 'POST') {
      return errorResponse('Método não permitido.', 405);
    }

    const origin = request.headers.get('origin');
    if (origin) {
      try {
        if (new URL(origin).origin !== new URL(request.url).origin) {
          return errorResponse('Origem não permitida.', 403);
        }
      } catch (error) {
        return errorResponse('Origem inválida.', 403);
      }
    }

    const contentLength = Number(request.headers.get('content-length') || 0);
    if (contentLength > MAX_BODY_BYTES) {
      return errorResponse('Pedido demasiado grande.', 413);
    }

    let payload;
    try {
      const body = await request.text();
      if (Buffer.byteLength(body, 'utf8') > MAX_BODY_BYTES) {
        return errorResponse('Pedido demasiado grande.', 413);
      }
      payload = JSON.parse(body);
    } catch (error) {
      return errorResponse('Pedido JSON inválido.', 400);
    }

    if (!payload || payload.provider !== 'gemini') {
      return errorResponse('Esta função Netlify aceita apenas o Gemini normal.', 400);
    }

    const conversationId = payload.conversationId;
    if (conversationId !== undefined &&
        (typeof conversationId !== 'string' || !conversationId || conversationId.length > 128)) {
      return errorResponse('Identificador de conversa inválido.', 400);
    }
    if (conversationId) {
      if (typeof payload.message !== 'string' || !payload.message.trim() || payload.message.length > 4000) {
        return errorResponse('A mensagem deve ter entre 1 e 4000 caracteres.', 400);
      }
    } else if (typeof payload.query !== 'string' || !payload.query.trim() || payload.query.length > 400) {
      return errorResponse('A pesquisa deve ter entre 1 e 400 caracteres.', 400);
    }

    const jobId = randomUUID();
    const createdAt = Date.now();
    const store = storeFactory();
    await store.setJSON(jobId, {
      status: 'pending',
      createdAt,
      query: conversationId ? undefined : payload.query,
      conversationId,
      message: conversationId ? payload.message : undefined,
    });

    const workerUrl = new URL('/.netlify/functions/browser-ai-worker', request.url);
    let workerResponse;
    try {
      workerResponse = await dispatch(workerUrl, { jobId });
    } catch (error) {
      await store.setJSON(jobId, {
        status: 'error',
        createdAt,
        error: String((error && error.message) || error),
      });
      return errorResponse('Não foi possível iniciar a tarefa do Gemini.', 502);
    }

    if (!workerResponse.ok) {
      await store.setJSON(jobId, {
        status: 'error',
        createdAt,
        error: `A tarefa do Gemini foi recusada pela Netlify (HTTP ${workerResponse.status}).`,
      });
      return errorResponse('A Netlify não aceitou a tarefa do Gemini.', 502);
    }

    return jsonResponse({ jobId }, 202);
  };
}

export const config = { path: '/api/browser-ai' };

export default createBrowserAiHandler();
