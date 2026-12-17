import { getBrowserAiJobsStore, BROWSER_AI_JOB_TTL_MS } from '../../lib/browser-ai-jobs.mjs';

const RESPONSE_HEADERS = {
  'Cache-Control': 'no-store',
  'Content-Type': 'application/json; charset=utf-8',
};
const JOB_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: RESPONSE_HEADERS });
}

export function createBrowserAiResultHandler({ storeFactory = getBrowserAiJobsStore } = {}) {
  return async function readBrowserAiJob(request) {
    if (request.method !== 'GET') {
      return jsonResponse({ error: 'Método não permitido.' }, 405);
    }

    const origin = request.headers.get('origin');
    if (origin) {
      try {
        if (new URL(origin).origin !== new URL(request.url).origin) {
          return jsonResponse({ error: 'Origem não permitida.' }, 403);
        }
      } catch (error) {
        return jsonResponse({ error: 'Origem inválida.' }, 403);
      }
    }

    const jobId = new URL(request.url).searchParams.get('id');
    if (!jobId || !JOB_ID_PATTERN.test(jobId)) {
      return jsonResponse({ error: 'Identificador de tarefa inválido.' }, 400);
    }

    const store = storeFactory();
    const job = await store.get(jobId, { type: 'json' });
    if (!job) return jsonResponse({ status: 'pending' });

    if (Date.now() - job.createdAt > BROWSER_AI_JOB_TTL_MS) {
      await store.delete(jobId);
      return jsonResponse({ status: 'expired' }, 410);
    }
    if (job.status === 'pending' || job.status === 'processing') {
      return jsonResponse({ status: job.status, ...(job.stage ? { stage: job.stage } : {}) });
    }

    await store.delete(jobId);
    return jsonResponse(job);
  };
}

export const config = { path: '/api/browser-ai-result' };

export default createBrowserAiResultHandler();
