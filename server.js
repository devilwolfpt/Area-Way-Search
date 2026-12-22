// server.js
//
// Servidor local simples. Serve os ficheiros estáticos de public/ e
// responde a pedidos de pesquisa no mesmo caminho que a Netlify Function
// usa (/.netlify/functions/search), para o frontend não precisar de saber
// se está a correr localmente ou já publicado.
//
// Uso:
//   npm install
//   npm start
// Depois abre http://localhost:8080

const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { runSearch, suggest } = require('./lib/search-core');
const { computeAnswer } = require('./lib/answers');
const { runProxy } = require('./lib/proxy-core');
const { streamCopilotChat, completeCopilotChat } = require('./lib/copilot-chat');
const { readBingSessionCookie, writeBingSessionCookie } = require('./lib/copilot-session-cookie');
const { searchGoogleAi, followUpGoogleAi } = require('./lib/google-ai-browser');
const { searchChatGpt, followUpChatGpt } = require('./lib/chatgpt-browser');
const { searchGemini, followUpGemini } = require('./lib/gemini-browser');

const PUBLIC_DIR = path.join(__dirname, 'public');
const PORT = process.env.PORT || 8080;

// Limites de sanidade para parâmetros vindos de fora (o servidor local não
// está exposto à internet, mas manter os mesmos limites dos dois lados
// evita surpresas se um dia for usado noutro contexto).
const MAX_QUERY_LEN = 400;
const MAX_SUGGEST_LEN = 200;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
};

function sendJson(res, obj, status, extraHeaders) {
  const body = JSON.stringify(obj);
  res.writeHead(status || 200, Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600',
  }, extraHeaders));
  res.end(body);
}

function geoFrom(url) {
  const cc = (url.searchParams.get('cc') || '').trim().slice(0, 8);
  const mkt = (url.searchParams.get('mkt') || '').trim().slice(0, 16);
  return (cc || mkt) ? { cc, mkt } : null;
}

async function handleSearch(req, res, url) {
  if (req.method === 'POST') {
    await handleCopilotChat(req, res);
    return;
  }
  if (req.method !== 'GET') {
    sendJson(res, { type: 'error', error: 'Método não permitido' }, 405);
    return;
  }

  try {
    const query = (url.searchParams.get('query') || '').replace(/\s+/g, ' ').trim().slice(0, MAX_QUERY_LEN);
    const rawStart = parseInt(url.searchParams.get('start') || '0', 10);
    const start = Number.isFinite(rawStart) ? Math.min(100000, Math.max(0, rawStart)) : 0;
    const tab = url.searchParams.get('tab') || 'web';
    const filter = url.searchParams.get('filter') || '';
    // lean=1: pesquisa interna (expansão de perguntas do PAA) sem extras
    const lean = url.searchParams.get('lean') === '1';
    const aiProvider = ['google', 'chatgpt', 'gemini'].includes(url.searchParams.get('ai')) ? url.searchParams.get('ai') : 'copilot';
    // Fuso do browser — serve para responder "que horas são" na hora certa
    const tz = (url.searchParams.get('tz') || '').trim().slice(0, 64);
    const geo = geoFrom(url);
    const sessionCookies = readBingSessionCookie(req.headers.cookie);
    const copilotCacheNonce = tab === 'web' && start === 0 && !lean && aiProvider === 'copilot'
      ? crypto.randomUUID() : '';
    // Resposta instantânea (calculadora, conversões, hora…) e motor de busca
    // correm em paralelo — a resposta nunca deve somar latência à pesquisa.
    const answerP = (tab === 'web' && start === 0)
      ? computeAnswer(query, tz)
      : Promise.resolve(null);
    const searchP = runSearch(
      tab, query, start, filter, geo, lean, null, null, aiProvider,
      sessionCookies, copilotCacheNonce
    )
      .catch(err => ({ results: [], error: String((err && err.message) || err) }));
    const [answer, data] = await Promise.all([answerP, searchP]);
    if (answer) data.answer = answer;
    const sessionCookie = writeBingSessionCookie(data.summary && data.summary.conversation &&
      data.summary.conversation.sessionCookies, Boolean(req.socket.encrypted));
    if (sessionCookie) {
      sendJson(res, data, 200, {
        'Cache-Control': 'no-store',
        'Set-Cookie': sessionCookie,
      });
    } else {
      sendJson(res, data);
    }
  } catch (err) {
    sendJson(res, { results: [], error: String((err && err.message) || err) });
  }
}

async function handleSearchStream(req, res, url) {
  const query = (url.searchParams.get('query') || '').replace(/\s+/g, ' ').trim().slice(0, MAX_QUERY_LEN);
  const rawStart = parseInt(url.searchParams.get('start') || '0', 10);
  const start = Number.isFinite(rawStart) ? Math.min(100000, Math.max(0, rawStart)) : 0;
  const tab = url.searchParams.get('tab') || 'web';
  const filter = url.searchParams.get('filter') || '';
  const lean = url.searchParams.get('lean') === '1';
  const aiProvider = ['google', 'chatgpt', 'gemini'].includes(url.searchParams.get('ai')) ? url.searchParams.get('ai') : 'copilot';
  const tz = (url.searchParams.get('tz') || '').trim().slice(0, 64);
  const geo = geoFrom(url);
  let closed = false;
  const send = value => {
    if (!closed && !res.destroyed) res.write(JSON.stringify(value) + '\n');
  };
  res.writeHead(200, {
    'Content-Type': 'application/x-ndjson; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  res.on('close', () => { closed = true; });
  send({ type: 'start' });
  try {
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
    const [answer, data] = await Promise.all([answerJob, searchJob]);
    if (answer) data.answer = answer;
    send({ type: 'done', data });
  } catch (err) {
    send({ type: 'error', error: String((err && err.message) || err) });
  } finally {
    if (!closed && !res.destroyed) res.end();
  }
}

function readJsonBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });
    req.on('error', reject);
    req.on('end', () => {
      if (tooLarge) {
        const error = new Error('Pedido demasiado grande');
        error.statusCode = 413;
        reject(error);
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (error) {
        error.statusCode = 400;
        reject(error);
      }
    });
  });
}

async function handleCopilotChat(req, res) {
  const wantsJson = (req.headers.accept || '').includes('application/json');
  if (req.method !== 'POST') {
    res.writeHead(405, {
      'Content-Type': 'application/json; charset=utf-8',
      Allow: 'POST',
    });
    res.end(JSON.stringify({ type: 'error', error: 'Método não permitido' }));
    return;
  }
  let payload;
  try {
    payload = await readJsonBody(req, 16 * 1024);
  } catch (error) {
    const status = error.statusCode || 400;
    res.writeHead(status, {
      'Content-Type': wantsJson ? 'application/json; charset=utf-8' : 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Accel-Buffering': 'no',
    });
    const body = JSON.stringify({ type: 'error', error: String((error && error.message) || error) });
    res.end(wantsJson ? body : body + '\n');
    return;
  }

  if (wantsJson) {
    const sessionCookies = readBingSessionCookie(req.headers.cookie);
    const result = await completeCopilotChat(payload, undefined, sessionCookies);
    const status = result.type === 'error'
      ? (Number.isInteger(result.statusCode) && result.statusCode >= 400 && result.statusCode <= 599
        ? result.statusCode : 502)
      : 200;
    const responseHeaders = {
      'Cache-Control': 'no-store',
    };
    const sessionCookie = writeBingSessionCookie(
      result.conversation && result.conversation.sessionCookies,
      Boolean(req.socket.encrypted)
    );
    if (sessionCookie) responseHeaders['Set-Cookie'] = sessionCookie;
    sendJson(res, result, status, responseHeaders);
    return;
  }

  let closed = false;
  const send = event => {
    if (!closed && !res.destroyed) res.write(JSON.stringify(event) + '\n');
  };
  res.writeHead(200, {
    'Content-Type': 'application/x-ndjson; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  res.on('close', () => { closed = true; });
  await streamCopilotChat(payload, send);
  if (!closed && !res.destroyed) res.end();
}

async function handleBrowserAi(req, res) {
  const origin = req.headers.origin;
  const remoteAddress = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  let localOrigin = false;
  try {
    const parsedOrigin = new URL(origin || '');
    localOrigin = parsedOrigin.host === req.headers.host &&
      ['localhost', '127.0.0.1', '::1'].includes(parsedOrigin.hostname);
  } catch (error) {}
  if (!localOrigin || !['127.0.0.1', '::1'].includes(remoteAddress)) {
    sendJson(res, { error: 'Esta função só aceita pedidos da interface local.' }, 403);
    return;
  }
  if (req.method !== 'POST') {
    sendJson(res, { error: 'Método não permitido' }, 405);
    return;
  }
  try {
    const payload = await readJsonBody(req, 16 * 1024);
    let closed = false;
    const send = event => {
      if (!closed && !res.destroyed) res.write(JSON.stringify(event) + '\n');
    };
    res.writeHead(200, {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();
    res.on('close', () => { closed = true; });
    const provider = ['chatgpt', 'gemini'].includes(payload && payload.provider) ? payload.provider : 'google';
    const search = provider === 'chatgpt' ? searchChatGpt : provider === 'gemini' ? searchGemini : searchGoogleAi;
    const followUp = provider === 'chatgpt' ? followUpChatGpt : provider === 'gemini' ? followUpGemini : followUpGoogleAi;
    try {
      const onUpdate = data => send({ type: 'update', data });
      const result = payload && payload.conversationId
        ? await followUp(payload.conversationId, payload.message, onUpdate)
        : await search(payload && payload.query, onUpdate);
      send({ type: 'done', data: result });
    } catch (error) {
      send({ type: 'error', provider: provider === 'chatgpt' ? 'chatgpt-web' : provider === 'gemini' ? 'gemini-web' : 'google-ai-mode',
        error: String((error && error.message) || error) });
    }
    if (!closed && !res.destroyed) res.end();
  } catch (error) {
    const message = String((error && error.message) || error);
    const status = error && error.statusCode >= 400 && error.statusCode <= 599 ? error.statusCode : 502;
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(JSON.stringify({ provider: 'google-ai-mode', status: 'error', error: message }));
  }
}

async function handleSuggest(req, res, url) {
  try {
    const q = (url.searchParams.get('q') || '').trim().slice(0, MAX_SUGGEST_LEN);
    const data = await suggest(q, geoFrom(url));
    sendJson(res, data);
  } catch (err) {
    // Uma falha nas sugestões nunca deve partir a pesquisa — devolve vazio.
    sendJson(res, { suggestions: [], error: String((err && err.message) || err) });
  }
}

// Proxy: vai buscar ficheiros externos para downloads do menu de contexto
// quando o site de origem não permite leitura direta por causa de CORS.
async function handleProxy(req, res, url) {
  try {
    const out = await runProxy((url.searchParams.get('url') || '').trim());
    res.writeHead(out.statusCode, out.headers);
    res.end(out.body);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Erro no proxy: ' + String((err && err.message) || err));
  }
}

// ---------- Estáticos com ETag + gzip ----------
// Os ficheiros pequenos (HTML/CSS/JS) mudam com frequência durante o
// desenvolvimento: em vez de Cache-Control longo, mandamos ETag e deixamos
// o browser revalidar — um 304 vazio é praticamente instantâneo. O gzip é
// comprimido uma vez por conteúdo e reaproveitado (cache em memória),
// porque comprimir o mesmo ficheiro a cada pedido não vale a pena.
const NO_CACHE = 'no-cache';
const gzipCache = new Map();

function sendFile(req, res, filePath, data) {
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME[ext] || 'application/octet-stream';
  const etag = '"' + crypto.createHash('sha1').update(data).digest('hex') + '"';
  const headers = { ETag: etag, 'Cache-Control': NO_CACHE };

  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers);
    res.end();
    return;
  }

  const compressible = /^text\/|json|javascript|svg/.test(mime) && data.length > 1024;
  const acceptsGzip = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  if (compressible && acceptsGzip) {
    const key = etag + '|' + ext;
    let gz = gzipCache.get(key);
    if (!gz) {
      gz = zlib.gzipSync(data, { level: 6 });
      if (gzipCache.size > 100) gzipCache.clear();
      gzipCache.set(key, gz);
    }
    res.writeHead(200, Object.assign({ 'Content-Type': mime, 'Content-Encoding': 'gzip' }, headers));
    res.end(gz);
    return;
  }

  res.writeHead(200, Object.assign({ 'Content-Type': mime }, headers));
  res.end(data);
}

function serveStatic(req, res, pathname) {
  // O pathname de um URL usa sempre "/", independentemente do sistema
  // operativo — por isso separamos os segmentos manualmente em vez de usar
  // path.normalize(), que no Windows converteria "/" em "\" e partia tudo.
  const segments = pathname
    .split('/')
    .filter(seg => seg !== '' && seg !== '.' && seg !== '..'); // ignora "" e ".." (evita sair de public/)

  const filePath = segments.length === 0
    ? path.join(PUBLIC_DIR, 'index.html')
    : path.join(PUBLIC_DIR, ...segments);

  const resolvedPublicDir = path.resolve(PUBLIC_DIR) + path.sep;
  if (!path.resolve(filePath).startsWith(resolvedPublicDir) && path.resolve(filePath) !== path.resolve(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Acesso negado');
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      // tenta com .html (permite pedir /aw-search em vez de /aw-search.html)
      fs.readFile(filePath + '.html', (err2, data2) => {
        if (err2) {
          res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end('<h1>404</h1><p>Não encontrado: ' + pathname + '</p>');
          return;
        }
        sendFile(req, res, filePath + '.html', data2);
      });
      return;
    }
    sendFile(req, res, filePath, data);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname === '/.netlify/functions/search' || url.pathname === '/api/search') {
    handleSearch(req, res, url);
    return;
  }

  if (url.pathname === '/api/browser-ai') {
    handleBrowserAi(req, res);
    return;
  }

  if (url.pathname === '/.netlify/functions/search-stream') {
    if (req.method === 'POST') handleCopilotChat(req, res);
    else if (req.method === 'GET') handleSearchStream(req, res, url);
    else {
      res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8', Allow: 'GET, POST' });
      res.end(JSON.stringify({ error: 'Método não permitido' }));
    }
    return;
  }

  if (url.pathname === '/.netlify/functions/suggest') {
    handleSuggest(req, res, url);
    return;
  }

  if (url.pathname === '/.netlify/functions/proxy') {
    handleProxy(req, res, url);
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch (e) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('URL inválido');
    return;
  }

  serveStatic(req, res, pathname);
});

server.listen(PORT, () => {
  console.log('Area Way Search a correr em http://localhost:' + PORT);
});
