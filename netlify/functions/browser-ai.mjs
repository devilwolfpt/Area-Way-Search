import geminiBrowser from '../../lib/gemini-browser.js';
import browserAiRuntime from '../../lib/browser-ai-runtime.js';

const { searchGemini, followUpGemini } = geminiBrowser;
const { CHROMIUM_PACK_FILENAME } = browserAiRuntime;
const MAX_BODY_BYTES = 16 * 1024;
const RESPONSE_HEADERS = {
  'Cache-Control': 'no-store',
  'Content-Type': 'application/x-ndjson; charset=utf-8',
  'X-Accel-Buffering': 'no',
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

export function createBrowserAiHandler({
  search = searchGemini,
  followUp = followUpGemini,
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

    const encoder = new TextEncoder();
    const chromiumPackUrl = new URL(`/${CHROMIUM_PACK_FILENAME}`, request.url).href;
    let cancelled = false;
    let heartbeatTimer;
    const body = new ReadableStream({
      start(controller) {
        const emit = event => {
          if (cancelled) return;
          try {
            controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
          } catch (error) {
            cancelled = true;
          }
        };
        const onUpdate = data => emit({ type: 'update', data });
        const progress = {
          provider: 'gemini-web',
          status: 'streaming',
          conversationId,
          text: '',
          sources: [],
        };
        const emitProgress = () => emit({ type: 'update', data: progress });
        emitProgress();
        heartbeatTimer = setInterval(emitProgress, 10000);
        Promise.resolve().then(() => conversationId
          ? followUp(conversationId, payload.message, onUpdate)
          : search(payload.query, onUpdate, { chromiumPackUrl })).then(
          result => emit({ type: 'done', data: result }),
          error => emit({
            type: 'error',
            provider: 'gemini-web',
            error: String((error && error.message) || error),
          })
        ).finally(() => {
          clearInterval(heartbeatTimer);
          if (!cancelled) controller.close();
        });
      },
      cancel() {
        cancelled = true;
        clearInterval(heartbeatTimer);
      },
    });

    return new Response(body, { headers: RESPONSE_HEADERS });
  };
}

export const config = { path: '/api/browser-ai' };

export default createBrowserAiHandler();
