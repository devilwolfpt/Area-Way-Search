import searchCore from '../../lib/search-core.js';
import answers from '../../lib/answers.js';
import copilotChat from '../../lib/copilot-chat.js';

const { runSearch } = searchCore;
const { computeAnswer } = answers;
const { streamCopilotChat, completeCopilotChat } = copilotChat;

export default async function (request) {
  if (request.method === 'POST') {
    const wantsJson = (request.headers.get('accept') || '').includes('application/json');
    let payload;
    try {
      payload = await request.json();
    } catch (error) {
      const body = { type: 'error', error: 'Pedido JSON inválido' };
      return new Response(wantsJson ? JSON.stringify(body) : JSON.stringify(body) + '\n', {
        status: 400,
        headers: {
          'Content-Type': wantsJson ? 'application/json; charset=utf-8' : 'application/x-ndjson; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Accel-Buffering': 'no',
        },
      });
    }

    if (wantsJson) {
      const event = await completeCopilotChat(payload);
      const status = event.type === 'error'
        ? (Number.isFinite(event.statusCode) && event.statusCode >= 400 && event.statusCode <= 599
          ? event.statusCode : 502)
        : 200;
      return Response.json(event, {
        status,
        headers: {
          'Cache-Control': 'no-store',
          'Access-Control-Allow-Origin': '*',
        },
      });
    }

    const encoder = new TextEncoder();
    let cancelled = false;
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
        streamCopilotChat(payload, emit).finally(() => {
          if (!cancelled) controller.close();
        });
      },
      cancel() {
        cancelled = true;
      },
    });
    return new Response(body, {
      headers: {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
        'X-Accel-Buffering': 'no',
      },
    });
  }
  if (request.method !== 'GET') {
    return Response.json({ error: 'Método não permitido' }, { status: 405 });
  }

  const params = new URL(request.url).searchParams;
  const query = (params.get('query') || '').replace(/\s+/g, ' ').trim().slice(0, 400);
  const rawStart = parseInt(params.get('start') || '0', 10);
  const start = Number.isFinite(rawStart) ? Math.min(100000, Math.max(0, rawStart)) : 0;
  const tab = params.get('tab') || 'web';
  const filter = params.get('filter') || '';
  const lean = params.get('lean') === '1';
  const aiProvider = ['google', 'chatgpt', 'gemini'].includes(params.get('ai')) ? params.get('ai') : 'copilot';
  const cc = (params.get('cc') || '').trim().slice(0, 8);
  const mkt = (params.get('mkt') || '').trim().slice(0, 16);
  const geo = (cc || mkt) ? { cc, mkt } : null;
  const tz = (params.get('tz') || '').trim().slice(0, 64);
  const encoder = new TextEncoder();
  let cancelled = false;

  const body = new ReadableStream({
    start(controller) {
      const send = value => {
        if (cancelled) return false;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(value) + '\n'));
          return true;
        } catch (err) {
          return false;
        }
      };
      send({ type: 'start' });
      const answerJob = tab === 'web' && start === 0
        ? computeAnswer(query, tz).then(answer => {
            if (answer) send({ type: 'answer', answer });
            return answer;
          })
        : Promise.resolve(null);
      const searchJob = runSearch(
        tab, query, start, filter, geo, lean,
        result => send({ type: 'result', result }),
        summary => send({ type: 'summary', summary }),
        aiProvider
      );
      Promise.all([answerJob, searchJob]).then(([answer, data]) => {
        if (cancelled) return;
        if (answer) data.answer = answer;
        send({ type: 'done', data });
        controller.close();
      }).catch(err => {
        if (cancelled) return;
        send({ type: 'error', error: String((err && err.message) || err) });
        controller.close();
      });
    },
    cancel() {
      cancelled = true;
    },
  });

  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
      'X-Accel-Buffering': 'no',
    },
  });
}
