'use strict';

const { searchGoogleAi } = require('../lib/google-ai-browser');
const { searchChatGpt } = require('../lib/chatgpt-browser');
const { classifyAccess } = require('../lib/browser-ai-diagnostics');

const query = process.argv.slice(2).join(' ').trim().slice(0, 400) || 'Teste de conectividade';

async function check(provider, request) {
  try {
    const result = await request(query);
    return { provider, state: 'answered', answerLength: String(result.text || '').length };
  } catch (error) {
    const state = classifyAccess({ text: error && error.message || error });
    return { provider, state, message: String(error && error.message || error) };
  }
}

(async () => {
  const results = [];
  results.push(await check('Google AI Mode', searchGoogleAi));
  results.push(await check('ChatGPT web', searchChatGpt));
  process.stdout.write(JSON.stringify(results, null, 2) + '\n');
  // These modules keep their Chromium contexts alive for the local server.
  // This one-shot diagnostic owns the process, so it exits after reporting.
  process.exit(results.every(result => result.state === 'answered') ? 0 : 1);
})().catch(error => {
  process.stderr.write(String(error && error.stack || error) + '\n');
  process.exit(1);
});
