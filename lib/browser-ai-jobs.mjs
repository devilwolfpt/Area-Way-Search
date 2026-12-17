import { getStore } from '@netlify/blobs';

export const BROWSER_AI_JOBS_STORE = 'browser-ai-jobs';
export const BROWSER_AI_JOB_TTL_MS = 60 * 60 * 1000;

export function getBrowserAiJobsStore() {
  return getStore(BROWSER_AI_JOBS_STORE);
}
