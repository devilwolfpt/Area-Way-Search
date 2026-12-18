const crypto = require('crypto');
const cheerio = require('cheerio');
const { normalizeSessionCookies } = require('./copilot-session-cookie');

const BING_ORIGIN = 'https://www.bing.com';
const API_BASE = BING_ORIGIN + '/copilotsearch/api/v1';
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const GENERATION_TIMEOUT_MS = 30000;
const STREAM_DELIMITER = '::csbreak::';

function mergeCookies(existing, headers) {
  const setCookies = headers.getSetCookie ? headers.getSetCookie() : [];
  if (!setCookies.length) return existing;
  const jar = new Map(existing.split(/;\s*/).filter(Boolean).map(pair => {
    const at = pair.indexOf('=');
    return at > 0 ? [pair.slice(0, at), pair] : ['', ''];
  }).filter(pair => pair[0]));
  for (const cookie of setCookies) {
    const pair = cookie.split(';', 1)[0];
    const at = pair.indexOf('=');
    if (at > 0) jar.set(pair.slice(0, at), pair);
  }
  return [...jar.values()].join('; ');
}

async function seedSessionCookies() {
  const response = await fetch(BING_ORIGIN + '/', {
    headers: {
      'User-Agent': USER_AGENT,
      'Accept-Language': 'pt-PT,pt;q=0.9,en-US;q=0.8,en;q=0.7',
    },
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw providerError('Não foi possível iniciar uma sessão anónima no Bing (HTTP ' + response.status + ')', response.status);
  const cookies = mergeCookies('', response.headers);
  if (!cookies) throw providerError('O Bing não devolveu cookies anónimos para iniciar o Modo IA', 502);
  return cookies;
}

function apiUrl(path, impressionId, suffix, geo) {
  const url = new URL(API_BASE + path);
  url.searchParams.set('IID', 'SnrVertical.mtv1');
  url.searchParams.set('IG', impressionId);
  url.searchParams.set('SFX', String(suffix));
  if (geo && geo.cc) url.searchParams.set('cc', String(geo.cc).slice(0, 8));
  return url;
}

function makeAnswerDom() {
  const $ = cheerio.load('<div class="cht_text"></div>');
  const root = $('.cht_text').first();
  return { $, root };
}

function isWithinRoot(node, rootNode) {
  for (let current = node; current; current = current.parent) {
    if (current === rootNode) return true;
  }
  return false;
}

function findInsertionNode($, root, insertionId) {
  const selector = String(insertionId || '').trim();
  if (!/^\.cht_text(?:\s+\.frg-ins\d+)*$/.test(selector)) return null;
  if (selector === '.cht_text') return root;
  const node = $(selector).first();
  return node.length && isWithinRoot(node[0], root[0]) ? node : null;
}

function findLevelNode($, node, root, level) {
  if (level === 0) return node;
  let remaining = level;
  let current = node[0];
  while (current && isWithinRoot(current, root[0])) {
    const hasInsertLevel = current.attribs &&
      Object.prototype.hasOwnProperty.call(current.attribs, 'inslvl');
    if (remaining === 0 && hasInsertLevel) return $(current);
    if (hasInsertLevel) remaining--;
    current = current.parent;
  }
  return null;
}

function applyHtmlFragment(state, value) {
  if (!value || !Array.isArray(value.levelFragments)) return false;
  const { $, root } = state;
  const insertionNode = findInsertionNode($, root, value.insertionId);
  if (!insertionNode) return false;
  let fragments = value.levelFragments.map(part => ({
    level: Number.isFinite(Number(part && part[0])) ? Number(part[0]) : 0,
    html: part && part[1],
  })).filter(part => typeof part.html === 'string' && part.html);
  if (value.operation === 1) fragments.sort((a, b) => a.level - b.level);

  let changed = false;
  for (const fragment of fragments) {
    const target = findLevelNode($, insertionNode, root, fragment.level);
    if (!target || !target.length) continue;
    const parsed = cheerio.load(fragment.html, null, false);
    const elements = parsed.root().children().toArray()
      .filter(node => node.type === 'tag' && node.name !== 'script');
    if (!elements.length) continue;
    if (value.operation === 1) {
      if (target[0] === root[0]) target.empty().append(elements);
      else target.replaceWith(elements);
    } else {
      target.append(elements);
    }
    changed = true;
  }
  return changed;
}

function safeSource(url, label) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return {
      url: parsed.href,
      domain: parsed.hostname.replace(/^www\./, ''),
      label: String(label || parsed.hostname).replace(/\s*\+\s*\d+\s*$/, '').replace(/\s+/g, ' ').trim().slice(0, 80),
    };
  } catch (e) {
    return null;
  }
}

function extractBlocks(state) {
  const { $, root } = state;
  const selector = 'h1,h2,h3,h4,h5,h6,p,li,blockquote,pre';
  const blockTags = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'li', 'blockquote', 'pre']);
  const nodes = root.find(selector).toArray().filter(node => {
    let parent = node.parent;
    while (parent && parent !== root[0]) {
      if (blockTags.has(parent.name)) return false;
      parent = parent.parent;
    }
    return true;
  });

  return nodes.map(node => {
    const element = $(node);
    const fragment = cheerio.load($.html(node), null, false);
    fragment('a').remove();
    const tag = String(node.name || '').toLowerCase();
    const rawText = fragment.root().text();
    const text = tag === 'pre'
      ? rawText.replace(/\r\n?/g, '\n')
      : rawText.replace(/\r\n?/g, '\n').replace(/\*\*/g, '').trim();
    const sources = element.find('a[href]').toArray()
      .map(anchor => safeSource($(anchor).attr('href'), $(anchor).text()))
      .filter(Boolean);
    const kind = tag === 'pre' ? 'code'
      : /^h[1-6]$/.test(tag) ? 'heading'
      : tag === 'li' ? 'list'
      : tag === 'blockquote' ? 'quote'
      : 'paragraph';
    const codeClass = tag === 'pre' && element.find('code').first().attr('class') || '';
    const languageMatch = codeClass.match(/(?:^|\s)language-([a-z0-9_+-]+)/i);
    const language = languageMatch ? languageMatch[1] : '';
    const parentList = tag === 'li' ? element.closest('ol,ul').first().get(0) : null;
    return {
      kind,
      text,
      sources,
      ...(kind === 'heading' ? { level: Number(tag.slice(1)) } : {}),
      ...(kind === 'list' ? { ordered: Boolean(parentList && parentList.name === 'ol') } : {}),
      ...(kind === 'code' && language ? { language } : {}),
    };
  }).filter(block => block.text.length > 0);
}

function extractBlocksFromHtml(html) {
  const state = makeAnswerDom();
  applyHtmlFragment(state, {
    insertionId: '.cht_text',
    operation: 0,
    levelFragments: [[0, String(html || '')]],
  });
  return extractBlocks(state);
}

function buildSummary(state, status, conversation) {
  const blocks = extractBlocks(state);
  const seen = new Set();
  const sources = [];
  for (const block of blocks) {
    for (const source of block.sources) {
      if (seen.has(source.url)) continue;
      seen.add(source.url);
      sources.push(source);
    }
  }
  return {
    provider: 'bing-copilot',
    status,
    blocks,
    sources,
    ...(conversation ? { conversation } : {}),
  };
}

function parseRecord(text) {
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new Error('O Bing enviou um fragmento inválido para o Modo IA');
  }
}

function localeInstruction(geo) {
  const mkt = String(geo && geo.mkt || '').toLowerCase();
  const cc = String(geo && geo.cc || '').toUpperCase();
  const locales = {
    pt: 'Portuguese',
    en: 'English',
    es: 'Spanish',
    fr: 'French',
    de: 'German',
    it: 'Italian',
    nl: 'Dutch',
  };
  const languageCode = (mkt.split('-')[0].match(/^[a-z]{2}$/) || [''])[0];
  const countryLanguage = languageCode || ({
    PT: 'pt', BR: 'pt', ES: 'es', MX: 'es', AR: 'es',
    FR: 'fr', DE: 'de', IT: 'it', NL: 'nl',
  })[cc] || 'pt';
  return locales[countryLanguage] || 'Portuguese';
}

function acceptLanguage(geo) {
  const mkt = String(geo && geo.mkt || '').trim();
  if (/^[a-z]{2}(?:-[A-Z]{2})?$/.test(mkt)) {
    const language = mkt.split('-')[0];
    return mkt + ',' + language + ';q=0.9,en;q=0.8';
  }
  return 'pt-PT,pt;q=0.9,en;q=0.8';
}

function providerError(message, statusCode) {
  const error = new Error(message);
  error.provider = 'bing-copilot';
  if (Number.isFinite(statusCode)) error.statusCode = statusCode;
  return error;
}

function buildInitialPrompt(query, geo) {
  const uiLanguage = localeInstruction(geo);
  return 'Give a concise answer in no more than two short paragraphs and cite the most useful sources. ' +
    'The UI locale is ' + uiLanguage + '. If the search query clearly requests a language, answer in that language. ' +
    'Otherwise, if the query language is ambiguous or is only a proper name, answer in ' + uiLanguage + '. ' +
    'Do not return a long or multi-section answer. Search query: ' + JSON.stringify(query);
}

async function* readRecords(response) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let streamEnded = false;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) {
        streamEnded = true;
        break;
      }
      buffer += decoder.decode(chunk.value, { stream: true });
      let end;
      while ((end = buffer.indexOf(STREAM_DELIMITER)) >= 0) {
        const record = buffer.slice(0, end).trim();
        buffer = buffer.slice(end + STREAM_DELIMITER.length).replace(/^\r?\n/, '');
        if (record) yield parseRecord(record);
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) yield parseRecord(buffer.trim());
  } finally {
    if (!streamEnded) await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

async function generateCopilotSummaryOnce(
  query,
  geo,
  onUpdate,
  existingConversation,
  sessionCookiesOverride
) {
  query = String(query || '').trim().slice(0, 4000);
  if (!query) throw new Error('A pesquisa do Modo IA está vazia');
  if (existingConversation && (!existingConversation.conversationId ||
      !existingConversation.impressionId || !existingConversation.etag)) {
    throw new Error('A conversa do Bing Copilot está incompleta');
  }
  let cookies = normalizeSessionCookies(sessionCookiesOverride) || await seedSessionCookies();
  const impressionId = existingConversation
    ? String(existingConversation.impressionId).slice(0, 128)
    : crypto.randomBytes(16).toString('hex').toUpperCase();
  const referer = new URL(BING_ORIGIN + '/copilotsearch');
  if (!existingConversation) referer.searchParams.set('q', query);
  referer.searchParams.set('FORM', 'CSSCOP');
  const prompt = existingConversation
    ? query
    : buildInitialPrompt(query, geo);
  const commonHeaders = {
    'User-Agent': USER_AGENT,
    'Accept-Language': acceptLanguage(geo),
    'Origin': BING_ORIGIN,
    'Referer': referer.href,
    'X-CSRF-Protection': '1',
  };
  const headersWithCookies = extra => Object.assign({}, commonHeaders, { 'Cookie': cookies }, extra);
  let conversationId;
  let etag;
  if (existingConversation) {
    conversationId = String(existingConversation.conversationId).slice(0, 256);
    etag = String(existingConversation.etag).slice(0, 256);
  } else {
    const created = await fetch(apiUrl('/conversations', impressionId, 1, geo), {
      method: 'POST',
      headers: headersWithCookies({
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Idempotency-Key': crypto.randomUUID(),
      }),
      body: JSON.stringify({ schema_version: '1.0' }),
      signal: AbortSignal.timeout(8000),
    });
    cookies = mergeCookies(cookies, created.headers);
    if (!created.ok) throw providerError('Bing Copilot não conseguiu criar uma conversa (HTTP ' + created.status + ')', created.status);
    const createdConversation = await created.json();
    conversationId = createdConversation && createdConversation.conversation_id;
    etag = created.headers.get('etag');
    if (!conversationId || !etag) {
      throw providerError('Bing Copilot devolveu uma conversa sem identificador ou ETag', 502);
    }
  }

  const generated = await fetch(apiUrl('/conversations/' + encodeURIComponent(conversationId) + '/generate', impressionId, 2, geo), {
    method: 'POST',
    headers: headersWithCookies({
      'Accept': 'text/plain',
      'Content-Type': 'application/json',
      'Idempotency-Key': crypto.randomUUID(),
      'If-Match': etag,
    }),
    body: JSON.stringify({ schema_version: '1.0', query: prompt, context_items: [] }),
    signal: AbortSignal.timeout(GENERATION_TIMEOUT_MS),
  });
  cookies = mergeCookies(cookies, generated.headers);
  if (!generated.ok) throw providerError('Bing Copilot não conseguiu gerar uma resposta (HTTP ' + generated.status + ')', generated.status);
  if (!generated.body || !generated.body.getReader) {
    throw providerError('Bing Copilot não devolveu um fluxo de resposta legível', 502);
  }

  const state = makeAnswerDom();
  const conversationState = {
    conversationId: String(conversationId),
    impressionId,
    etag: generated.headers.get('etag') || etag,
  };
  Object.defineProperty(conversationState, 'sessionCookies', { value: cookies });
  let responseEnded = false;
  for await (const event of readRecords(generated)) {
    if (!event || typeof event.type !== 'string') continue;
    if (event.type === 'htmlFragment') {
      if (applyHtmlFragment(state, event.value)) {
        const partial = buildSummary(state, 'streaming', conversationState);
        if (partial.blocks.length && typeof onUpdate === 'function') onUpdate(partial);
      }
    } else if (event.type === 'deleteHTMLFragment') {
      const target = event.value && findInsertionNode(state.$, state.root, event.value.insertionId);
      if (target && target[0] !== state.root[0]) target.remove();
    } else if (event.type === 'clientEndpointError') {
      const detail = event.value && (event.value.message || event.value.code);
      const error = providerError(
        'Bing Copilot encerrou a geração com erro' + (detail ? ': ' + detail : ''),
        502
      );
      error.retryable = true;
      throw error;
    } else if (event.type === 'responseEnd') {
      responseEnded = true;
    }
  }
  if (!responseEnded) throw providerError('O fluxo do Bing Copilot terminou sem evento de conclusão', 502);
  const summary = buildSummary(state, 'complete', conversationState);
  if (!summary.blocks.length) throw providerError('O Bing Copilot concluiu sem conteúdo de resposta', 502);
  if (typeof onUpdate === 'function') onUpdate(summary);
  return summary;
}

async function generateCopilotSummary(
  query,
  geo,
  onUpdate,
  existingConversation,
  sessionCookiesOverride
) {
  try {
    return await generateCopilotSummaryOnce(
      query,
      geo,
      onUpdate,
      existingConversation,
      sessionCookiesOverride
    );
  } catch (error) {
    if (!error?.retryable) throw error;
    return generateCopilotSummaryOnce(
      query,
      geo,
      onUpdate,
      existingConversation,
      sessionCookiesOverride
    );
  }
}

module.exports = { generateCopilotSummary, localeInstruction, buildInitialPrompt, extractBlocksFromHtml };
