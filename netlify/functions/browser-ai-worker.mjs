import { getBrowserAiJobsStore } from '../../lib/browser-ai-jobs.mjs';
import browserAiRuntime from '../../lib/browser-ai-runtime.js';
import geminiBrowser from '../../lib/gemini-browser.js';

const { searchGemini, followUpGemini } = geminiBrowser;
const { CHROMIUM_PACK_FILENAME } = browserAiRuntime;
const MAX_BODY_BYTES = 1024;
const JOB_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createBrowserAiWorker({
  storeFactory = getBrowserAiJobsStore,
  search = searchGemini,
  followUp = followUpGemini,
} = {}) {
  return async function runBrowserAiJob(request) {
    if (request.method !== 'POST') return;

    const body = await request.text();
    if (Buffer.byteLength(body, 'utf8') > MAX_BODY_BYTES) return;
    const payload = JSON.parse(body);
    if (!payload || typeof payload.jobId !== 'string' || !JOB_ID_PATTERN.test(payload.jobId)) return;

    const store = storeFactory();
    const job = await store.get(payload.jobId, { type: 'json' });
    if (!job || job.status !== 'pending') return;

    await store.setJSON(payload.jobId, { status: 'processing', createdAt: job.createdAt });
    const chromiumPackUrl = new URL(`/${CHROMIUM_PACK_FILENAME}`, request.url).href;

    try {
      const result = job.conversationId
        ? await followUp(job.conversationId, job.message)
        : await search(job.query, undefined, { chromiumPackUrl });
      await store.setJSON(payload.jobId, { status: 'complete', createdAt: job.createdAt, data: result });
    } catch (error) {
      await store.setJSON(payload.jobId, {
        status: 'error',
        createdAt: job.createdAt,
        error: String((error && error.message) || error),
      });
    }
  };
}

export const config = { background: true };

export default createBrowserAiWorker();
