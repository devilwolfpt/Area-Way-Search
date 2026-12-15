// netlify/functions/search.js
//
// Wrapper fino: a lógica real de scraping está em lib/search-core.js e as
// respostas instantâneas em lib/answers.js, partilhadas com server.js
// (para testes/uso local sem a Netlify).

const crypto = require('crypto');
const { runSearch } = require('../../lib/search-core');
const { computeAnswer } = require('../../lib/answers');
const { completeCopilotChat } = require('../../lib/copilot-chat');
const { readBingSessionCookie, writeBingSessionCookie } = require('../../lib/copilot-session-cookie');

exports.handler = async function (event) {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Content-Type': 'application/json; charset=utf-8',
  };

  if (event.httpMethod === 'POST') {
    let payload;
    try {
      const body = event.isBase64Encoded
        ? Buffer.from(event.body || '', 'base64').toString('utf8')
        : event.body;
      payload = JSON.parse(body || '');
    } catch (error) {
      return {
        statusCode: 400,
        headers: Object.assign({ 'Cache-Control': 'no-store' }, cors),
        body: JSON.stringify({ type: 'error', error: 'Pedido JSON inválido' }),
      };
    }

    const requestHeaders = event.headers || {};
    const sessionCookies = readBingSessionCookie(requestHeaders.cookie || requestHeaders.Cookie);
    const result = await completeCopilotChat(payload, undefined, sessionCookies);
    const statusCode = result.type === 'error'
      ? (Number.isInteger(result.statusCode) && result.statusCode >= 400 && result.statusCode <= 599
        ? result.statusCode : 502)
      : 200;
    const responseHeaders = Object.assign({ 'Cache-Control': 'no-store' }, cors);
    const sessionCookie = writeBingSessionCookie(result.conversation && result.conversation.sessionCookies);
    if (sessionCookie) responseHeaders['Set-Cookie'] = sessionCookie;
    return {
      statusCode,
      headers: responseHeaders,
      body: JSON.stringify(result),
    };
  }

  if (event.httpMethod !== 'GET') {
    return {
      statusCode: 405,
      headers: Object.assign({ Allow: 'GET, POST' }, cors),
      body: JSON.stringify({ type: 'error', error: 'Método não permitido' }),
    };
  }

  try {
    const params = event.queryStringParameters || {};
    const query = (params.query || '').replace(/\s+/g, ' ').trim().slice(0, 400);
    const rawStart = parseInt(params.start || '0', 10);
    const start = Number.isFinite(rawStart) ? Math.min(100000, Math.max(0, rawStart)) : 0;
    const tab = params.tab || 'web';
    const filter = params.filter || '';
    // lean=1: pesquisa interna (expansão de perguntas do PAA) sem extras
    const lean = params.lean === '1';
    const aiProvider = ['google', 'chatgpt', 'gemini'].includes(params.ai) ? params.ai : 'copilot';
    // cc/mkt vêm do browser (idioma/região do utilizador) para dar
    // prioridade a resultados locais — ver aw-search.html:detectGeo()
    const cc = (params.cc || '').trim().slice(0, 8);
    const mkt = (params.mkt || '').trim().slice(0, 16);
    const geo = (cc || mkt) ? { cc, mkt } : null;
    const requestHeaders = event.headers || {};
    const sessionCookies = readBingSessionCookie(requestHeaders.cookie || requestHeaders.Cookie);
    const copilotCacheNonce = tab === 'web' && start === 0 && !lean && aiProvider === 'copilot'
      ? crypto.randomUUID() : '';
    // Fuso do browser — responde "que horas são" na hora certa
    const tz = (params.tz || '').trim().slice(0, 64);

    // Resposta instantânea e motor de busca em paralelo — a resposta nunca
    // deve somar latência à pesquisa.
    const answerP = (tab === 'web' && start === 0)
      ? computeAnswer(query, tz)
      : Promise.resolve(null);
    const searchP = runSearch(
      tab, query, start, filter, geo, lean, null, null, aiProvider,
      sessionCookies, copilotCacheNonce
    )
      .catch(err => ({ results: [], error: String(err && err.message || err) }));
    const [answer, data] = await Promise.all([answerP, searchP]);
    if (answer) data.answer = answer;

    // resposta com sucesso é seguro cachear por um curto período — a mesma
    // pesquisa/página feita outra vez (navegação para trás, refresh) não
    // volta a pedir ao Bing nem à Function
    const headers = Object.assign({ 'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600' }, cors);
    const sessionCookie = writeBingSessionCookie(data.summary && data.summary.conversation &&
      data.summary.conversation.sessionCookies);
    if (sessionCookie) {
      headers['Cache-Control'] = 'no-store';
      headers['Set-Cookie'] = sessionCookie;
    }
    return { statusCode: 200, headers, body: JSON.stringify(data) };
  } catch (err) {
    return {
      statusCode: 200,
      headers: cors,
      body: JSON.stringify({ results: [], error: String(err && err.message || err) }),
    };
  }
};
