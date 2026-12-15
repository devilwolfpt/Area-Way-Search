// lib/search-core.js
//
// Toda a lógica de scraping ao Bing vive aqui, para ser usada tanto pela
// Netlify Function (netlify/functions/search.js) como pelo servidor local
// (server.js) — assim não há duas cópias do mesmo código a divergir.
//
// NOTA: isto lê o HTML público do Bing. A Microsoft pode mudar a estrutura
// a qualquer momento; os pontos marcados "AJUSTAR AQUI" são os mais
// prováveis de precisar de retoque se um separador começar a vir vazio.

const cheerio = require('cheerio');
const { summarizeWeb } = require('./summarize');
const { generateCopilotSummary } = require('./copilot-search');

// Vários User-Agents reais para rodar entre pedidos — reduz a chance de
// todos os pedidos ficarem marcados da mesma forma e ajuda a espalhar carga
// de forma mais "humana". Não é anti-bloqueio garantido, só resiliência.
const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
];

function normalizeQuery(query) {
  return String(query || '').replace(/\s+/g, ' ').trim().slice(0, 400);
}

function normalizeStart(start) {
  const n = typeof start === 'number' ? start : parseInt(start, 10);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(Math.floor(n), 100000);
}

function randomUserAgent() {
  return USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
}

function baseHeaders() {
  return {
    // Antes da primeira sementeira ainda não há UA fixo; depois, todos os
    // pedidos partilham o UA que veio com as cookies de sessão.
    'User-Agent': bingUA || randomUserAgent(),
    'Accept-Language': 'pt-PT,pt;q=0.9,en-US;q=0.8,en;q=0.7',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    // O fetch do Node descomprime gzip/deflate sozinho — pedir compressão
    // corta bastante o tamanho das páginas de resultados em trânsito.
    'Accept-Encoding': 'gzip, deflate',
  };
}

const FETCH_TIMEOUT_MS = 5500;
const FAST_EXTRA_TIMEOUT_MS = 50;

// ---------- Cookies de sessão do Bing ----------
// O Bing só devolve resultados corretos para consultas com acentos ou
// escritas não-latinas (inteligência, 人工智能, поиск…) quando o pedido leva
// os cookies de sessão (MUID, _EDGE_S, …) que um browser normal acumula.
// Sem eles, descarta o "q" e responde com conteúdo aleatório. Semeamos o
// frasco uma vez por processo (pedido à homepage) e reutilizamos; um
// bloqueio/captcha limpa o frasco para o pedido seguinte voltar a semear.
let bingCookie = null;
let bingCookieAt = 0;
let bingCookieJob = null;
let bingUA = null; // o UA tem de ser sempre o mesmo do frasco — trocar UA com as mesmas cookies parece bot
const BING_COOKIE_TTL_MS = 25 * 60 * 1000;

async function seedBingCookies() {
  try {
    bingUA = randomUserAgent();
    const res = await fetch('https://www.bing.com/', {
      headers: { 'User-Agent': bingUA, 'Accept-Language': 'pt-PT,pt;q=0.9,en;q=0.8' },
      signal: AbortSignal.timeout(2200),
    });
    const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    const pairs = [];
    for (const c of set) {
      const kv = c.split(';')[0];
      if (kv && kv.indexOf('=') > 0) pairs.push(kv);
    }
    if (pairs.length) {
      bingCookie = pairs.join('; ');
      bingCookieAt = Date.now();
    }
  } catch (e) {
    // Sem cookies segue-se o melhor esforço — melhor do que falhar tudo.
  }
}

function bingCookieHeader() {
  if (bingCookie && Date.now() - bingCookieAt < BING_COOKIE_TTL_MS) return Promise.resolve(bingCookie);
  if (!bingCookieJob) {
    bingCookieJob = seedBingCookies().finally(() => { bingCookieJob = null; });
  }
  // Não esperar pela sementeira na primeira pesquisa: a página HTML pode
  // responder já enquanto os cookies são preparados em segundo plano.
  return Promise.resolve(null);
}

// Pedido com timeout (AbortController) e uma repetição automática — pedidos
// ao Bing por vezes ficam pendurados ou falham de forma transitória; sem
// isto, um único pedido lento tornava a pesquisa toda lenta ou sem resposta.
async function fetchText(url, attempt, checkHtml) {
  attempt = attempt || 1;
  const headers = baseHeaders();
  // Só as páginas de resultados precisam de cookies (os endpoints JSON, como
  // o autocomplete, funcionam sempre) — assim o suggest não paga a sementeira.
  if (checkHtml) {
    const cookie = await bingCookieHeader();
    if (cookie) headers['Cookie'] = cookie;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) throw new Error('Pedido ao Bing falhou: ' + res.status);
    const text = await res.text();
    if (checkHtml && isBlockedPage(text)) {
      bingCookie = null;
      bingUA = null; // captcha pode estar colado ao frasco — renovar o par
      bingCookieAt = 0;
      const err = new Error('O Bing devolveu uma página de bloqueio/captcha para este pedido');
      err.blocked = true;
      throw err;
    }
    return text;
  } catch (err) {
    // Uma página de captcha não desaparece com uma repetição imediata —
    // só repetimos falhas de rede/5xx, e apenas uma vez.
    if (attempt < 2 && !err.blocked) {
      await new Promise(r => setTimeout(r, 80 + Math.random() * 120));
      return fetchText(url, attempt + 1, checkHtml);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function fetchHtml(url) {
  return fetchText(url, 1, true);
}

// Uma fração dos pedidos ao Bing — mesmo com cookies de sessão válidas —
// recebe o feed de "tendências" em vez da pesquisa real (acontece sobretudo
// com acentos e escritas não-latinas, e é intermitente). Deteta-se de forma
// barata: se nenhum termo da consulta aparece nos primeiros resultados,
// repetimos uma vez com uma sessão nova; na esmagadora maioria das vezes a
// segunda resposta vem certa.
function looksOnTopic(query, results) {
  if (!results || results.length < 3) return true;
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const words = norm(query).split(/[\s,.;:!?]+/).filter(w => w.length >= 3);
  if (!words.length) return true; // consultas curtas não se julgam assim
  const hay = norm(results.slice(0, 3).map(r => (r.title || '') + ' ' + (r.snippet || '')).join(' '));
  return words.some(w => hay.indexOf(w) >= 0);
}

async function fetchOnTopic(url, query, parse) {
  let out = await parse(await fetchHtml(url));
  // A repetição com uma segunda sessão fica apenas no caminho de fallback.
  // Na resposta principal evita o custo de uma segunda página inteira:
  // queda-se rapidamente para o RSS/DDG quando o HTML vier vazio ou degradado.
  return out;
}

// Deteção simples de página de bloqueio/captcha, para não devolver "0
// resultados" silenciosamente quando na verdade o pedido foi recusado.
function isBlockedPage(html) {
  if (!html || html.length < 500) return true;
  return /id=["']captcha["']|Please verify you are a human|unusual traffic/i.test(html);
}

function absUrl(href) {
  if (!href) return '';
  if (href.startsWith('http')) return href;
  if (href.startsWith('//')) return 'https:' + href;
  if (href.startsWith('/')) return 'https://www.bing.com' + href;
  return href;
}

function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch (e) {
    return '';
  }
}

function stripHtml(s) {
  return String(s || '').replace(/<[^>]*>/g, '').trim();
}

// Chave canónica de um resultado. A mesma página entra com "www.", com "m.",
// com parâmetros de rastreio colados, com ou sem barra final — e os motores
// quase nunca usam a mesma forma. Sem normalizar, a página enche-se de
// repetições à vista do utilizador e o consenso entre motores nunca se dá
// conta do acordo.
const PARAM_LIXO = /^(utm_|gclid|fbclid|mc_cid|mc_eid|igshid|ref$|referrer$|source$|src$|vero$|cmp|campaign|feature)/i;

function chaveCanonica(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase().replace(/^(www|m)\./, '');
    const params = [...u.searchParams.keys()]
      .filter(k => !PARAM_LIXO.test(k.toLowerCase()))
      .sort()
      .map(k => k + '=' + (u.searchParams.get(k) || ''));
    const caminho = u.pathname.replace(/\/+$/, '').toLowerCase();
    return host + caminho + (params.length ? '?' + params.join('&') : '');
  } catch (e) {
    return String(url || '');
  }
}

// O Bing envolve a maioria dos links de resultados num redirecionamento de
// rastreio: https://www.bing.com/ck/a?...&u=a1<url-real-codificado-em-base64>&...
// Sem descodificar isto, o URL "aparente" é sempre bing.com — e por isso
// qualquer filtro que exclua domínios bing.com acaba por apagar TODOS os
// resultados, mesmo sendo legítimos.
function decodeBingRedirect(href) {
  if (!href) return href;
  const abs = absUrl(href);
  try {
    const u = new URL(abs);
    if (!/(^|\.)bing\.com$/i.test(u.hostname)) return abs;
    if (!/\/ck\/a$/i.test(u.pathname)) return abs;
    let encoded = u.searchParams.get('u');
    if (!encoded) return abs;
    if (encoded.startsWith('a1')) encoded = encoded.slice(2); // prefixo de versão do Bing
    encoded = encoded.replace(/-/g, '+').replace(/_/g, '/');
    while (encoded.length % 4 !== 0) encoded += '=';
    const decoded = Buffer.from(encoded, 'base64').toString('utf-8');
    return decoded.startsWith('http') ? decoded : abs;
  } catch (e) {
    return abs;
  }
}

// Remove duplicados mantendo a primeira ocorrência.
function dedupeBy(list, keyFn) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const key = keyFn(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

// Corre uma função por cada elemento cheerio, mas isola falhas por item —
// um único nó com markup inesperado já não derruba a pesquisa inteira.
function safeEach($, selector, fn) {
  $(selector).each((i, el) => {
    try {
      fn(el);
    } catch (e) {
      // ignora este item e continua com os restantes
    }
  });
}

function toNumber(digits) {
  const n = parseInt(digits, 10);
  return Number.isFinite(n) ? n : null;
}

function isHttpUrl(url) {
  return /^https?:\/\//i.test(String(url || ''));
}

// ---------- GEOLOCALIZAÇÃO ----------
// Constrói os parâmetros de mercado/país que o Bing aceita no HTML público
// (cc = país, setlang/mkt = idioma-região) para inclinar os resultados a
// favor da localização do utilizador.
function geoQueryString(geo) {
  if (!geo) return '';
  let qs = '';
  if (geo.cc) qs += '&cc=' + encodeURIComponent(geo.cc);
  if (geo.mkt) {
    // O Bing espera em setlang só o idioma ("pt"), não o código completo
    // ("pt-PT") — com "setlang=pt-PT" ele ignora-o e um pedido com cc fica
    // sem idioma, o que degrada as consultas com acentos em resultados
    // aleatórios.
    const lang = String(geo.mkt).split('-')[0];
    qs += '&setlang=' + encodeURIComponent(lang) + '&mkt=' + encodeURIComponent(geo.mkt);
  }
  return qs;
}

// A inclinação do próprio Bing (cc/mkt) ajuda, mas não é garantia — por
// isso reordenamos explicitamente: resultados cujo domínio pertence ao
// mesmo país (mesmo TLD) do utilizador sobem para o topo, mantendo a ordem
// relativa dentro de cada grupo (local primeiro, depois o resto do mundo).
function prioritizeLocal(list, cc, domainFn) {
  if (!cc) return list.map(r => Object.assign({}, r, { local: false }));
  const tld = '.' + cc.toLowerCase();
  const local = [];
  const rest = [];
  for (const item of list) {
    const d = domainFn(item);
    const isLocal = !!d && d.toLowerCase().endsWith(tld);
    const tagged = Object.assign({}, item, { local: isLocal });
    (isLocal ? local : rest).push(tagged);
  }
  return local.concat(rest);
}

// ---------- CACHE (memória, por processo) ----------
// Três em um: (1) reduz pedidos repetidos ao Bing — a mesma pesquisa/página
// feita duas vezes em pouco tempo, navegação para trás/avançar, etc.;
// (2) junta pedidos iguais em voo (coalescing) — abrir "Notícias" e voltar
// a clicar depressa já não dispara dois pedidos ao Bing; (3) guarda falhas
// durante uns segundos, para um erro transitório não virar uma tempestade
// de repetições. Útil sobretudo no server.js local, que mantém o processo
// vivo; numa Netlify Function só ajuda enquanto a instância estiver
// "quente", mas não faz mal nenhum.
const CACHE_TTL_MS = {
  web: 5 * 60 * 1000,
  news: 3 * 60 * 1000,
  images: 10 * 60 * 1000,
  videos: 10 * 60 * 1000,
  suggest: 2 * 60 * 1000,
};
const ERROR_TTL_MS = 20 * 1000;
const CACHE_MAX_ENTRIES = 300;

const cache = new Map();
const inflight = new Map();

function cacheGet(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expires) {
    cache.delete(key);
    return null;
  }
  // LRU verdadeiro: renovar a posição de quem acabou de ser usado, para a
  // evicção tirar sempre o mais antigo a sério (e não o primeiro a entrar).
  cache.delete(key);
  cache.set(key, hit);
  return hit;
}

function cacheSet(key, entry, ttlMs) {
  if (cache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.delete(key);
  cache.set(key, { data: entry.data, error: entry.error, expires: Date.now() + ttlMs });
}

function cachedFetch(key, ttlMs, producer) {
  const hit = cacheGet(key);
  if (hit) {
    return hit.error ? Promise.reject(new Error(hit.error)) : Promise.resolve(hit.data);
  }
  const pending = inflight.get(key);
  if (pending) return pending; // pedido igual já a caminho — junta-se a esse

  const p = producer()
    .then((data) => {
      inflight.delete(key);
      // ttl pode ser função do resultado — usado para encurtar a vida de
      // respostas vazias, que são muitas vezes um glitch transitório do
      // motor: não vale a pena as manter 10 minutos a dizer "0 resultados".
      const ttl = typeof ttlMs === 'function' ? ttlMs(data) : ttlMs;
      cacheSet(key, { data }, ttl);
      return data;
    })
    .catch((err) => {
      inflight.delete(key);
      cacheSet(key, { error: String((err && err.message) || err) }, ERROR_TTL_MS);
      throw err;
    });
  inflight.set(key, p);
  return p;
}

// ---------- WEB ----------
// Depois do Bing, há duas camadas de qualidade:
// 1. Fallback DuckDuckGo — se o Bing vier vazio, bloqueado ou fora do tema
//    mesmo depois da repetição, tentamos o índice do DDG antes de desistir.
// 2. Diversificação — no máximo 3 resultados por domínio na página; o resto
//    passa para o fim, para uma página não ficar engolida por um único site.

// Domínios de referência (enciclopédias, imprensa de referência, instituições)
// — ganham uma marca discreta na interface para o utilizador saber que a
// fonte é consolidada. Nada disto muda a ordem do Bing; é só um sinal.
const AUTHORITY_DOMAINS = new Set([
  'wikipedia.org', 'britannica.com', 'nationalgeographic.com', 'history.com',
  'bbc.com', 'reuters.com', 'apnews.com', 'nytimes.com', 'theguardian.com',
  'lemonde.fr', 'elpais.com', 'cnn.com', 'ft.com', 'economist.com',
  'publico.pt', 'expresso.pt', 'dn.pt', 'jn.pt', 'rtp.pt', 'observador.pt',
  'sicnoticias.pt', 'cmjornal.pt', 'ionline.pt',
  'europa.eu', 'un.org', 'who.int', 'imf.org', 'worldbank.org', 'oecd.org',
  'nature.com', 'science.org', 'sciencedirect.com', 'springer.com', 'ncbi.nlm.nih.gov',
  'archive.org', 'doi.org', 'stanford.edu', 'mit.edu', 'harvard.edu',
]);

function isAuthorityDomain(d) {
  if (!d) return false;
  if (/(^|\.)gov(\.[a-z]{2})?$/.test(d) || /(^|\.)edu(\.[a-z]{2})?$/.test(d)) return true;
  const parts = d.split('.');
  // compara pelo domínio base (ex.: "pt.wikipedia.org" → "wikipedia.org")
  const base = parts.slice(-2).join('.');
  return AUTHORITY_DOMAINS.has(base);
}

// No máximo maxPerDomain resultados por domínio; os excedentes vão para o
// fim da lista (não desaparecem), preservando a ordem relativa original.
function diversifyDomains(list, maxPerDomain) {
  const counts = new Map();
  const kept = [];
  const overflow = [];
  for (const r of list) {
    const d = domainOf(r.url) || '?';
    const c = (counts.get(d) || 0) + 1;
    counts.set(d, c);
    (c <= maxPerDomain ? kept : overflow).push(r);
  }
  return kept.concat(overflow);
}

// Páginas do próprio motor não são resultados: tanto a página HTML como o
// RSS do Bing misturam links para "bing.com/camera", "in.bing.com" ou
// notícias da Microsoft quando a sessão está degradada.
function foraDoMotor(list) {
  return list.filter(r => {
    const d = domainOf(r.url);
    return d && !d.endsWith('bing.com') && !d.endsWith('microsoft.com') && !d.endsWith('msn.com');
  });
}

function parseBingWeb(html, geo, query) {
  const $ = cheerio.load(html);
  const results = [];

  // AJUSTAR AQUI se o Bing mudar o markup dos resultados orgânicos
  safeEach($, 'li.b_algo, .b_algo', (el) => {
    const titleEl = $(el).find('h2 a, h2 > a').first();
    const title = titleEl.text().trim();
    const rUrl = titleEl.attr('href');
    let snippet = $(el).find('.b_caption p').first().text().trim();
    if (!snippet) snippet = $(el).find('.b_lineclamp2, .b_lineclamp3, .b_lineclamp4').first().text().trim();
    if (!snippet) snippet = $(el).find('.b_snippetBigText, .b_paractl').first().text().trim();
    if (!snippet) snippet = $(el).find('p').first().text().trim();
    const displayUrl = $(el).find('cite').first().text().trim() || $(el).find('.b_tpcn a.tilk').attr('aria-label') || '';
    // Alguns resultados (sobretudo temas de atualidade) trazem data junto à
    // descrição — vale a pena mostrá-la quando existe.
    const date = $(el).find('.news_dt, .b_caption .news_dt').first().text().trim();
    if (title && rUrl) {
      const finalUrl = decodeBingRedirect(rUrl);
      if (!isHttpUrl(finalUrl)) return;
      results.push({
        title,
        url: finalUrl,
        snippet,
        date: date || '',
        displayUrl: displayUrl || domainOf(finalUrl),
      });
    }
  });

  // filtra ligações do próprio Bing/Microsoft que às vezes aparecem misturadas
  const filtered = foraDoMotor(results);

  const diversified = acabaPágina(filtered, geo, query);
  // marca de "fonte de referência" — sinal para a interface, não altera ordem
  for (const r of diversified) r.authority = isAuthorityDomain(domainOf(r.url));

  let totalResults = null;
  let totalResultsCount = null;
  const countText = $('.sb_count').first().text().trim();
  if (countText) {
    totalResults = countText;
    totalResultsCount = toNumber(countText.replace(/[^\d]/g, ''));
  }

  return { results: diversified, total_results: totalResults, total_results_count: totalResultsCount, search_time: null };
}

// Fallback: quando o Bing falha (bloqueio) ou responde fora do tema mesmo
// depois da repetição com sessão nova, pedimos o mesmo assunto ao índice
// HTML do DuckDuckGo. Resultados vêm marcados com via:'duckduckgo' para a
// interface poder indicar a origem.
function decodeDdgLink(href) {
  if (!href) return '';
  try {
    const abs = absUrl(href);
    const u = new URL(abs);
    const uddg = u.searchParams.get('uddg');
    return uddg ? decodeURIComponent(uddg) : abs;
  } catch (e) {
    return '';
  }
}

async function searchDdg(query) {
  const url = 'https://html.duckduckgo.com/html/?q=' + encodeURIComponent(query);
  const res = await fetch(url, {
    headers: Object.assign(baseHeaders(), { 'Referer': 'https://duckduckgo.com/' }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  const html = await res.text();
  // Quase sempre o DuckDuckGo devolve HTTP 202 com uma página de verificação
  // em vez de resultados. Isso não é «zero resultados para esta consulta»:
  // é o motor a recusar o pedido. Tratar a recusa como resposta fazia a
  // interface mostrar «sem resultados» e ainda guardá-la 30 s em cache.
  if (res.status !== 200 || isBlockedPage(html) || /anomaly|challenge/i.test(html.slice(0, 4000))) {
    const err = new Error('O DuckDuckGo recusou o pedido (verificação automática)');
    err.blocked = true;
    throw err;
  }
  const $ = cheerio.load(html);
  const results = [];
  safeEach($, '.result', (el) => {
    if (/result--ad/.test($(el).attr('class') || '')) return; // anúncios fora
    const a = $(el).find('a.result__a').first();
    const title = a.text().trim();
    const rUrl = decodeDdgLink(a.attr('href'));
    const snippet = $(el).find('.result__snippet').first().text().trim();
    if (title && isHttpUrl(rUrl)) {
      results.push({
        title,
        url: rUrl,
        snippet,
        date: '',
        displayUrl: domainOf(rUrl),
        via: 'duckduckgo',
        authority: isAuthorityDomain(domainOf(rUrl)),
      });
    }
  });
  return { results: dedupeBy(results, r => chaveCanonica(r.url)), via: 'duckduckgo' };
}

// ---------- BING EM RSS: A MESMA PESQUISA POR OUTRA PORTA ----------
// O Bing também sabe responder em XML (`&format=rss`): uns 5 KB com título,
// URL direto (sem o `/ck/a` de rastreio) e descrição. Não substitui a página
// HTML — não traz o número total de resultados nem as datas — mas quando a
// sessão HTML vem degradada ou apanhada pelo captcha, o RSS costuma vir
// certo, e é para isso que serve: resgate, não segunda opinião. Ser o mesmo
// índice por outra porta significa que fundir os dois só repetiria a opinião
// do Bing duas vezes, e uma opinião repetida engana a fusão.
function parseBingRssItem(xml) {
  const $ = cheerio.load(xml, { xml: true });
  const el = $('item').first();
  const title = el.find('title').first().text().trim();
  const link = el.find('link').first().text().trim();
  const snippet = el.find('description').first().text().trim();
  if (!title || !isHttpUrl(link)) return null;
  return {
    title,
    url: link,
    snippet,
    date: '',
    displayUrl: domainOf(link),
    src: 'rss',
    authority: isAuthorityDomain(domainOf(link)),
  };
}

async function searchBingRss(query, start, geo, onResult) {
  const url =
    'https://www.bing.com/search?q=' + encodeURIComponent(query) +
    '&format=rss&count=30&first=' + (start + 1) +
    geoQueryString(geo);
  const headers = baseHeaders();
  const cookie = await bingCookieHeader();
  if (cookie) headers.Cookie = cookie;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  const results = [];
  const seen = new Set();
  let pending = '';
  const consumeItems = async final => {
    let end;
    while ((end = pending.indexOf('</item>')) >= 0) {
      const xml = pending.slice(0, end + 7);
      pending = pending.slice(end + 7);
      const item = parseBingRssItem(xml);
      if (!item) continue;
      const key = chaveCanonica(item.url);
      if (!key || seen.has(key) || foraDoMotor([item]).length === 0) continue;
      seen.add(key);
      results.push(item);
      if (onResult) await onResult(Object.assign({}, item));
    }
    if (final && pending.indexOf('<item') >= 0) {
      const item = parseBingRssItem(pending.slice(pending.indexOf('<item')));
      if (item && !seen.has(chaveCanonica(item.url)) && foraDoMotor([item]).length) {
        seen.add(chaveCanonica(item.url));
        results.push(item);
        if (onResult) await onResult(Object.assign({}, item));
      }
    }
  };

  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) throw new Error('Pedido ao Bing falhou: ' + res.status);
    if (!res.body || !res.body.getReader) {
      pending = await res.text();
      consumeItems(true);
    } else {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        pending += decoder.decode(chunk.value, { stream: true });
        await consumeItems(false);
      }
      pending += decoder.decode();
      await consumeItems(true);
    }
  } catch (err) {
    if (!results.length) {
      const xml = await fetchText(url, 1, true);
      pending = xml;
      await consumeItems(true);
    } else if (err.name !== 'AbortError') {
      throw err;
    }
  } finally {
    clearTimeout(timer);
  }
  return { results };
}

// ---------- RESGATE FINAL: WIKIPÉDIA ----------
// Quando nem a HTML nem o RSS do Bing nem o DuckDuckGo trazem seja que for
// no assunto, ainda há um índice que nunca foi scraping e por isso nunca
// bloqueia: a API de pesquisa da Wikipédia, que é texto completo e responde
// na língua do utilizador. Não é para competir com o Bing na primeira
// página — é para o caso em que o Bing não respondeu nada: entre «zero
// resultados» e três artigos que são mesmo do assunto pedido, a segunda
// opção é a que serve alguém.
async function searchWikipedia(query, limit) {
  const url =
    'https://pt.wikipedia.org/w/api.php?action=query&format=json&origin=*' +
    '&srlimit=' + (limit || 8) + '&list=search&srsearch=' + encodeURIComponent(query);
  const res = await fetch(url, {
    headers: { 'User-Agent': 'AreaWaySearch/1.0 (pesquisa local, Node.js)' },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error('A Wikipédia respondeu ' + res.status);
  const data = await res.json();
  const itens = (data && data.query && data.query.search) || [];
  const results = [];
  for (const it of itens) {
    const title = String(it.title || '').trim();
    if (!title) continue;
    const link = 'https://pt.wikipedia.org/wiki/' + encodeURIComponent(title.replace(/ /g, '_'));
    results.push({
      title,
      url: link,
      snippet: stripHtml(it.snippet || ''),
      date: String(it.timestamp || '').slice(0, 10),
      displayUrl: 'pt.wikipedia.org',
      via: 'wikipedia',
      authority: true,
    });
  }
  return { results: dedupeBy(results, r => chaveCanonica(r.url)), via: 'wikipedia' };
}

// Fusão de leituras por Reciprocal Rank Fusion: cada resultado soma
// 1/(60 + posição) em cada lista onde aparece. O que as leituras colocam
// alto sobe para o topo; o que só uma viu não desaparece, fica logo atrás.
// É o algoritmo clássico de fusão de rankings (Cormack et al., 2009).
// O `motor` separa índices diferentes: duas leituras do mesmo Bing (a página
// HTML e o RSS) reforçam a ordem mas não são «consenso» — consenso é dois
// índices distintos dizerem o mesmo.
const RRF_K = 60;

// O que uma leitura pode acrescentar a um resultado já visto: a página HTML
// às vezes vem sem descrição e o RSS traz-la (e vice-versa).
function completaConhecido(velho, novo) {
  if (!velho.snippet && novo.snippet) velho.snippet = novo.snippet;
  if (!velho.displayUrl && novo.displayUrl) velho.displayUrl = novo.displayUrl;
  if (!velho.date && novo.date) velho.date = novo.date;
  if (!velho.authority && novo.authority) velho.authority = true;
  return velho;
}

function relevanceScore(query, result) {
  const norm = s => String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const terms = [...new Set(norm(query).split(/\s+/).filter(w => w.length >= 2))];
  if (!terms.length) return 0;
  const title = norm(result.title);
  const text = norm((result.title || '') + ' ' + (result.snippet || '') + ' ' + (result.displayUrl || ''));
  let score = 0;
  if (title && norm(query) === title) score += 0.18;
  else if (title.includes(norm(query))) score += 0.10;
  for (const term of terms) {
    if (title.includes(term)) score += 0.05;
    if (text.includes(term)) score += 0.025;
  }
  const matches = terms.filter(term => text.includes(term)).length;
  score += (matches / terms.length) * 0.12;
  if (result.authority) score += 0.015;
  if (result.consensus) score += 0.025;
  return score;
}

function rankRelevantResults(query, results) {
  if (!query || !Array.isArray(results) || results.length < 2) return results || [];
  return results
    .map((result, index) => ({ result, index, score: relevanceScore(query, result) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ result }) => result);
}

function fuseFontes(fontes) {
  const scores = new Map();
  const itens = new Map();
  const motores = new Map();
  for (const f of fontes) {
    (f.results || []).forEach((r, i) => {
      const chave = chaveCanonica(r.url);
      scores.set(chave, (scores.get(chave) || 0) + 1 / (RRF_K + i + 1));
      if (!itens.has(chave)) {
        itens.set(chave, Object.assign({}, r));
        motores.set(chave, new Set());
      } else {
        completaConhecido(itens.get(chave), r);
      }
      motores.get(chave).add(f.motor);
    });
  }
  const ordenados = [...itens.keys()]
    .sort((a, b) => scores.get(b) - scores.get(a))
    .map(chave => {
      const r = itens.get(chave);
      if (motores.get(chave).size > 1) r.consensus = true;
      return r;
    });
  const base = fontes.find(f => f.total_results) || fontes[0] || {};
  return {
    results: ordenados,
    total_results: base.total_results || null,
    total_results_count: base.total_results_count || null,
    engines: [...new Set(fontes.map(f => f.motor))],
  };
}

// Quantos dos primeiros resultados falam realmente do assunto pedido. Não é
// um juiz fino — é o que separa uma lista com algum contacto com a consulta
// de um feed de tendências metido no meio.
function densidadeNoTema(query, saida) {
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const palavras = norm(query).split(/[\s,.;:!?]+/).filter(w => w.length >= 3);
  const primeiros = ((saida && saida.results) || []).slice(0, 10);
  if (!palavras.length || !primeiros.length) return 0;
  const acertos = primeiros.filter(r => {
    const palha = norm((r.title || '') + ' ' + (r.snippet || ''));
    return palavras.some(w => palha.indexOf(w) >= 0);
  }).length;
  return acertos / primeiros.length;
}

// Uma leitura só vale se trouxer resultados e se eles falarem do assunto
// pedido (ver looksOnTopic: o Bing troca-nos vezes o feed de tendências pelo
// resultado real).
function estaNoTema(query, saida) {
  return !!(saida && saida.results && saida.results.length && looksOnTopic(query, saida.results));
}

// As três voltas que os resultados têm de dar depois de fundir: tirar o que
// é a mesma página escrita de forma diferente, dar prioridade ao domínio do
// país, e não deixar um site comer a página — o teto por domínio acontece
// AQUI e não só dentro do Bing, porque fundir motores pode juntar quatro ou
// cinco páginas do mesmo sítio que cada motor, sozinho, achava normal.
function acabaPágina(results, geo, query) {
  const semRepetidos = rankRelevantResults(query, dedupeBy(results, r => chaveCanonica(r.url)));
  const locaisPrimeiro = prioritizeLocal(semRepetidos, geo && geo.cc, r => domainOf(r.url));
  return diversifyDomains(locaisPrimeiro, 3);
}

// Os motores anónimos nem sempre respeitam o operador "site:" (o Bing
// cumpre-o a meias em sessões sem cookies, e o RSS ignora-o por completo) —
// filtramos nós próprios no fim, para o chip do frontend nunca prometer o
// que os resultados não cumprem.
function dominioDoOperador(query) {
  const m = /(?:^|\s)site:([^\s"]+)/i.exec(String(query || ''));
  if (!m) return null;
  return m[1].toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '') || null;
}

function applySiteOperator(results, query) {
  const site = dominioDoOperador(query);
  if (!site) return results;
  return results.filter(r => {
    const d = domainOf(r.url);
    return !!d && (d === site || d.endsWith('.' + site));
  });
}

async function pesquisaBingHtml(url, query, geo) {
  try {
    return await fetchOnTopic(url, query, (html) => parseBingWeb(html, geo, query));
  } catch (e) {
    return null; // rede/captcha: a porta RSS decide se ainda há página
  }
}

function saidaCheia(saida) {
  return !!(saida && saida.results && saida.results.length);
}

// Uma leitura do Bing tem sempre de ser julgada pela porta: a HTML e o RSS
// são o MESMO índice por dois caminhos, e fundi-los como se fossem duas
// opiniões só inflaciona o que o Bing já tinha posto alto — inclusive quando
// o que ele pôs alto é lixo. Por isso o RSS só se pede quando a página HTML
// falhou ou veio fora do assunto, e no fim escolhe-se UMA das duas.
async function leituraBing(url, query, start, geo, onResult) {
  // RSS é mais pequeno e normalmente chega antes do HTML. Servir a porta
  // rápida em primeiro lugar corta centenas de KB e um grande parse DOM.
  // O HTML mantém-se como fallback quando o RSS vier vazio ou fora do tema.
  const rss = await searchBingRss(query, start, geo, onResult).catch(() => null);
  if (saidaCheia(rss) && estaNoTema(query, rss)) return { motor: 'bing', porta: 'rss', saida: rss };

  const html = await pesquisaBingHtml(url, query, geo);
  if (saidaCheia(html) && estaNoTema(query, html)) return { motor: 'bing', porta: 'html', saida: html };
  if (!saidaCheia(html) && !saidaCheia(rss)) return null;
  // Nenhuma das duas está no tema: fica a que roçar mais o assunto.
  const maisPerto = saidaCheia(rss) && (!saidaCheia(html) ||
    densidadeNoTema(query, rss) > densidadeNoTema(query, html))
    ? { motor: 'bing', porta: 'rss', saida: rss }
    : { motor: 'bing', porta: 'html', saida: html };
  return maisPerto;
}

// As leituras de uma consulta, fundidas e arrumadas — mas ainda SEM o filtro
// «site:», que é caso à parte (ver searchWeb).
async function leiturasFundidas(query, start, filter, geo, onResult) {
  const url =
    'https://www.bing.com/search?q=' + encodeURIComponent(query) +
    '&first=' + (start + 1) + // o Bing pagina com "first" (1-indexado)
    geoQueryString(geo) +
    (filter ? filter.replace(/^&+/, '&') : '');

  const bing = await leituraBing(url, query, start, geo, onResult);
  // O DuckDuckGo só é chamado quando o Bing não respondeu no assunto: é o
  // único índice diferente que temos nesta casa, mas está quase sempre com
  // verificação automática, por isso pedi-lo em todas as buscas seria pagar
  // um pedido extra para quase sempre receber uma recusa.
  let ddg = null;
  if (!bing || !estaNoTema(query, bing.saida)) {
    ddg = await searchDdg(query).catch(() => null);
  }
  const ddgL = saidaCheia(ddg) ? { motor: 'duckduckgo', saida: ddg } : null;

  const noTema = [bing, ddgL].filter(l => l && saidaCheia(l.saida) && estaNoTema(query, l.saida));
  if (!noTema.length) {
    // Nada veio no assunto. Não se entrega ao utilizador uma página de ecrãs
    // de login do Google só porque um motor respondeu qualquer coisa: primeiro
    // tenta-se o índice de resgate, e só se não houver mesmo nada é que se
    // devolvem os resultados que ao menos roçam a pergunta — ou vazio, com a
    // página a dizer que não encontrou, em vez de encontrar o que ninguém
    // pediu.
    const resgate = await searchWikipedia(query).catch(() => null);
    if (saidaCheia(resgate)) {
      return {
        results: acabaPágina(resgate.results, geo, query),
        total_results: null,
        total_results_count: null,
        engines: ['wikipedia'],
        via: 'wikipedia',
      };
    }
    const degradada = {
      results: [],
      total_results: null,
      total_results_count: null,
      engines: [],
      degraded: true,
    };
    const vivas = [bing, ddgL].filter(l => l && saidaCheia(l.saida));
    if (!vivas.length) throw new Error('Nenhum motor de busca respondeu');
    const maisPerto = vivas
      .slice()
      .sort((a, b) => densidadeNoTema(query, b.saida) - densidadeNoTema(query, a.saida))[0];
    if (densidadeNoTema(query, maisPerto.saida) > 0) {
      degradada.results = acabaPágina(maisPerto.saida.results, geo, query);
      degradada.engines = [maisPerto.motor];
      if (maisPerto.porta) degradada.porta = maisPerto.porta;
    }
    return degradada;
  }

  const usadas = noTema.map(f => ({
    motor: f.motor,
    results: f.saida.results,
    total_results: f.saida.total_results,
  }));

  const saida = fuseFontes(usadas);
  saida.results = acabaPágina(saida.results, geo, query);
  // Só há uma porta quando o resgate trabalhou: vale a pena dizê-lo, porque
  // uma lista pelo RSS não tem datas nem descrições tão boas como a HTML.
  if (usadaUnicaPorta(noTema)) saida.porta = noTema[0].porta;
  if (usadas.length === 1 && usadas[0].motor === 'duckduckgo') saida.via = 'duckduckgo';
  return saida;
}

function usadaUnicaPorta(noTema) {
  return noTema.length === 1 && noTema[0].motor === 'bing' && noTema[0].porta === 'rss';
}

// O operador «site:» é o único caso em que vale a pena pedir duas vezes: as
// sessões anónimas cumprem-no a meias — «site:rtp.pt» funciona, «site:gov.pt»
// escapa-lhes porque o domínio também é sufixo público. Se o filtro não deixou
// nada, pedimos de novo com o domínio como palavra e tornamos a filtrar:
// alarga-se a pergunta, nunca a resposta — o que fica é sempre do domínio.
async function searchWeb(query, start, filter, geo, onResult) {
  const saida = await leiturasFundidas(query, start, filter, geo, onResult);
  const site = dominioDoOperador(query);
  if (!site) return saida;

  saida.results = applySiteOperator(saida.results, query);
  if (saida.results.length) return saida;

  const alternativa = String(query).replace(/site:\s*\S+/i, site).trim() || site;
  const segunda = await leiturasFundidas(alternativa, start, filter, geo).catch(() => null);
  const filtrada = segunda ? applySiteOperator(segunda.results, query) : [];
  if (filtrada.length) {
    saida.results = filtrada;
    saida.alargado = site;
  } else {
    saida.dominio_sem_resultados = site;
  }
  return saida;
}

// ---------- IMAGENS ----------
async function searchImages(query, start, filter, geo) {
  const first = start + 1;
  const url =
    'https://www.bing.com/images/search?q=' + encodeURIComponent(query) +
    '&first=' + first +
    geoQueryString(geo) +
    (filter ? filter.replace(/^&+/, '&') : '');
  return fetchOnTopic(url, query, (html) => {
  const $ = cheerio.load(html);
  const results = [];

  // AJUSTAR AQUI: cada resultado de imagem tem um atributo "m" com JSON embutido
  safeEach($, 'a.iusc, .iusc', (el) => {
    const raw = $(el).attr('m');
    if (!raw) return;
    let meta;
    try {
      meta = JSON.parse(raw);
    } catch (e) {
      return;
    }
    const imageUrl = meta.murl;
    const pageUrl = meta.purl;
    if (!isHttpUrl(imageUrl) || !isHttpUrl(pageUrl)) return;
    const title = meta.t || meta.pt || $(el).attr('aria-label') || '';
    results.push({
      image_url: imageUrl,
      // thumbnail mais leve para grelhas — cai para a imagem completa se o
      // Bing não a fornecer, para nunca ficar sem imagem nenhuma
      thumbnail: isHttpUrl(meta.turl) ? meta.turl : imageUrl,
      page_url: pageUrl,
      title: stripHtml(title).replace(/^Resultado de imagem para\s*/i, ''),
      domain: domainOf(pageUrl),
      width: meta.ow || null,
      height: meta.oh || null,
    });
  });

  const deduped = dedupeBy(results, r => r.image_url);
  return { results: deduped };
  });
}

// ---------- NOTÍCIAS ----------
// O Bing mudou esta página em 2026: os cartões deixaram de ser ".news-card"
// e passaram a ser <a class="news_fbwcard"> com o título em ".na_t
// .news_title", a fonte em ".na_footer_name" e a data em ".b_secondaryText".
// Os seletores antigos ficam como fallback, e há um novo ponto "AJUSTAR
// AQUI" se o Bing voltar a mudar.
async function searchNews(query, start, geo) {
  const url = 'https://www.bing.com/news/search?q=' + encodeURIComponent(query) +
    '&first=' + (start + 1) +
    geoQueryString(geo);
  return fetchOnTopic(url, query, (html) => {
  const $ = cheerio.load(html);
  const results = [];

  // AJUSTAR AQUI se o Bing mudar o markup dos cartões de notícia
  safeEach($, '.news_fbwcard, .news-card, .newsitem', (el) => {
    const $el = $(el);
    let rUrl = $el.attr('href') || $el.find('.news_eae_container').attr('data-src') ||
      $el.find('a.title, a.title-link').first().attr('href');
    if (!rUrl) return;
    const finalUrl = decodeBingRedirect(rUrl);
    if (!isHttpUrl(finalUrl)) return;

    const title = $el.find('.na_t, .news_title, a.title, .title').first().text().trim() ||
      $el.attr('data-title') || $el.find('img[title]').first().attr('title') || '';
    if (!title) return;

    const source = ($el.find('cite').attr('title') || '').trim() ||
      $el.find('.na_footer_name').first().text().trim() ||
      $el.attr('data-author') ||
      $el.find('.source a, .source').first().text().trim() ||
      domainOf(finalUrl);

    // A data vem como "· 14 h" / "· 2 d" — o ponto separador e espaços fora.
    let date = $el.find('.b_secondaryText').first().text().trim() ||
      $el.find('.source span[aria-label]').first().attr('aria-label') || '';
    date = date.replace(/^[\s·•]+/, '').trim();

    // A imagem grande do cartão (exclui o pequeno logótipo da fonte). O URL
    // vem relativo ("/th?id=...") — passa a absoluto para o browser o poder
    // carregar diretamente do Bing.
    let thumbnail = $el.find('.citm_img img').first().attr('src') || '';
    if (thumbnail.startsWith('/')) thumbnail = 'https://www.bing.com' + thumbnail;
    if (!isHttpUrl(thumbnail)) thumbnail = '';

    results.push({
      title: stripHtml(title),
      url: finalUrl,
      source: stripHtml(source) || domainOf(finalUrl),
      date,
      snippet: stripHtml($el.find('.snippet').first().text().trim()),
      thumbnail: thumbnail || null,
    });
  });

  const deduped = dedupeBy(results, r => chaveCanonica(r.url));
  const ordered = prioritizeLocal(deduped, geo && geo.cc, r => domainOf(r.url));
  return { results: ordered };
  });
}

// ---------- VÍDEOS ----------
// O markup dos cartões de vídeo também mudou: o href do link passou a ser
// um endereço interno do Bing ("/videos/riverview/...") e o URL real vive
// no atributo ourl do ".mc_vtvc_con_rc" (ou no JSON "mmeta"). A miniatura
// real está em data-src-hq — o src é um gif de 1px como placeholder — e a
// duração está em ".mc_bc_rc". Os seletores novos vêm primeiro; os antigos
// ficam como fallback.
async function searchVideos(query, start, geo) {
  const url = 'https://www.bing.com/videos/search?q=' + encodeURIComponent(query) +
    '&first=' + (start + 1) +
    geoQueryString(geo);
  return fetchOnTopic(url, query, (html) => {
  const $ = cheerio.load(html);
  const results = [];

  // AJUSTAR AQUI se o Bing mudar o markup dos cartões de vídeo
  safeEach($, '.mc_vtvc, .dg_u', (el) => {
    const $el = $(el);
    const a = $el.find('a.mc_vtvc_link, a.vrhdata, a').first();

    let rUrl = $el.find('.mc_vtvc_con_rc').attr('ourl') || '';
    if (!isHttpUrl(rUrl)) {
      // mmeta traz {"murl": "<url real>", ...} no próprio cartão
      try {
        const mmeta = JSON.parse($el.attr('mmeta') || '{}');
        rUrl = mmeta.murl || mmeta.pgurl || '';
      } catch (e) { /* ignora JSON inválido */ }
    }
    if (!isHttpUrl(rUrl) && a.attr('href')) rUrl = decodeBingRedirect(a.attr('href'));
    if (!isHttpUrl(rUrl)) return;

    const title = $el.find('.mc_vtvc_title').first().text().trim() ||
      $el.find('.title').first().text().trim() || a.attr('aria-label') || '';
    if (!title) return;

    const img = $el.find('img[data-src-hq], img[data-src], img').first();
    let thumbnail = img.attr('data-src-hq') || img.attr('data-src') || img.attr('src') || '';
    if (!isHttpUrl(thumbnail)) thumbnail = ''; // nunca guardar o placeholder de 1px (data:)

    const duration = $el.find('.mc_bc_rc.items, .mc_bc_rc, .mc_vtvc_dur_block, .mc_vtvc_duration').first().text().trim();
    const channel = $el.find('.mc_vtvc_meta_row_channel').first().text().trim();
    let views = $el.find('.meta_vc_content').first().text().trim();
    const date = $el.find('.meta_pd_content').first().text().trim();
    if (!views) {
      // markup antigo: linha "canal · X visualizações · data" toda junta
      const metaRow = $el.find('.mc_vtvc_meta_row').first().text().trim();
      const viewsMatch = metaRow.match(/([\d.,]+\s?(?:mil|milhões|K|M)?\s?(?:visualiza[cç][aã]o|visualiza[cç][oõ]es|views))/i);
      if (viewsMatch) views = viewsMatch[1];
    }

    results.push({
      url: rUrl,
      title: stripHtml(title),
      thumbnail,
      duration,
      channel: stripHtml(channel) || domainOf(rUrl),
      views: stripHtml(views),
      date: stripHtml(date),
    });
  });

  const deduped = dedupeBy(results, r => chaveCanonica(r.url));
  return { results: deduped };
  });
}

// ---------- SUGESTÕES (AUTOCOMPLETE) ----------
// O endpoint público que o próprio bing.com usa para o autocomplete. Devolve
// [consulta, [sugestões...], ...] — é JSON, não HTML, por isso não passa
// pela deteção de página de bloqueio.
async function suggest(query, geo) {
  query = String(query || '').trim();
  if (!query) return { suggestions: [] };

  const market = (geo && (geo.mkt || geo.cc)) || 'pt-PT';
  const key = 'suggest|' + market + '|' + query.toLowerCase();

  return cachedFetch(key, CACHE_TTL_MS.suggest, async () => {
    const url = 'https://api.bing.com/osjson.aspx?query=' + encodeURIComponent(query) +
      '&market=' + encodeURIComponent(market);
    const text = await fetchText(url, 1, false);
    let data = null;
    try {
      data = JSON.parse(text);
    } catch (e) {
      return { suggestions: [] };
    }
    const list = (Array.isArray(data) && Array.isArray(data[1])) ? data[1] : [];
    const suggestions = dedupeBy(
      list
        .filter(s => typeof s === 'string' && s.trim() && s.trim().toLowerCase() !== query.toLowerCase())
        .map(s => s.trim()),
      s => s.toLowerCase()
    ).slice(0, 8);
    return { suggestions };
  });
}

// ---------- PESQUISAS RELACIONADAS ----------
// O bloco "Pesquisas relacionadas" do Bing é injetado por JavaScript — nunca
// chega ao HTML que o scraper vê. Usamos o autocomplete do DuckDuckGo como
// fonte alternativa: é JSON estável, e por vir de outro motor traz consultas
// diferentes das nossas sugestões de escrita.
async function relatedSearches(query, geo) {
  query = String(query || '').trim();
  if (!query) return [];
  const key = 'related|' + query.toLowerCase();
  return cachedFetch(key, CACHE_TTL_MS.suggest, async () => {
    try {
      const url = 'https://duckduckgo.com/ac/?type=list&q=' + encodeURIComponent(query) +
        (geo && geo.mkt ? '&kl=' + encodeURIComponent(String(geo.mkt).toLowerCase()) : '');
      const text = await fetchText(url, 1, false);
      const data = JSON.parse(text);
      const lq = query.toLowerCase();
      return (Array.isArray(data) && Array.isArray(data[1]) ? data[1] : [])
        .filter(s => typeof s === 'string' && s.trim() && s.trim().toLowerCase() !== lq)
        .map(s => s.trim())
        .filter((s, i, a) => a.findIndex(x => x.toLowerCase() === s.toLowerCase()) === i)
        .slice(0, 8);
    } catch (e) {
      return []; // relacionadas são um extra — falhar nunca parte a pesquisa
    }
  });
}

// ---------- "AS PESSOAS TAMBÉM PERGUNTAM" ----------
// O bloco equivalente do Bing é injetado por JavaScript — invisível para o
// scraper. Fonte alternativa: completar a consulta no autocomplete do
// DuckDuckGo com prefixos de pergunta ("o que é X?", "por que X?"…). O que
// volta são perguntas que utilizadores reais pesquisam — nada inventado.
const PAA_PREFIXES = ['o que é', 'quem é', 'por que', 'como', 'quando', 'onde'];

async function peopleAlsoAsk(query, geo) {
  query = String(query || '').trim();
  if (!query || query.length > 120) return [];
  const key = 'paa|' + query.toLowerCase();
  return cachedFetch(key, CACHE_TTL_MS.suggest, async () => {
    const kl = geo && geo.mkt ? '&kl=' + encodeURIComponent(String(geo.mkt).toLowerCase()) : '';
    const jobs = PAA_PREFIXES.map(prefix =>
      fetchText('https://duckduckgo.com/ac/?type=list&q=' + encodeURIComponent(prefix + ' ' + query) + kl, 1, false)
        .then(t => {
          try {
            const d = JSON.parse(t);
            return (Array.isArray(d) && Array.isArray(d[1])) ? d[1] : [];
          } catch (e) {
            return [];
          }
        })
        .catch(() => [])
    );
    const lists = await Promise.all(jobs);
    const out = [];
    const seen = new Set([query.toLowerCase()]);
    for (const list of lists) {
      for (const s of list) {
        const t = String(s).trim();
        const tn = t.toLowerCase();
        if (!tn || seen.has(tn) || t.length > 100) continue;
        if (!PAA_PREFIXES.some(p => tn.startsWith(p + ' '))) continue;
        seen.add(tn);
        out.push(t.endsWith('?') ? t : t + '?');
        break; // uma pergunta por prefixo → variedade de tipos, não repetição
      }
    }
    return out.slice(0, 6);
  });
}

async function runSearch(
  tab, query, start, filter, geo, lean, onResult, onSummary, aiProvider,
  copilotSessionCookies, copilotCacheNonce
) {
  query = normalizeQuery(query);
  start = normalizeStart(start);
  aiProvider = ['google', 'chatgpt', 'gemini'].includes(aiProvider) ? aiProvider : 'copilot';
  if (!query) return { results: [] };
  const fn = tab === 'web' ? searchWeb
    : tab === 'images' ? searchImages
    : tab === 'news' ? searchNews
    : (tab === 'videos' || tab === 'shorts') ? searchVideos
    : null;
  if (!fn) return { results: [] };

  const wantsCopilot = tab === 'web' && start === 0 && !lean && aiProvider === 'copilot';
  const cacheKey = tab + '|' + query.toLowerCase() + '|' + start + '|' + (filter || '').trim().toLowerCase() + '|' + (geo && geo.cc || '') + '|' + (geo && geo.mkt || '') + (lean ? '|lean' : '') + (tab === 'web' && start === 0 && !lean ? '|ai:' + aiProvider : '') + (wantsCopilot ? '|session:' + (copilotCacheNonce || '') : '');
  const normalTtl = CACHE_TTL_MS[tab === 'shorts' ? 'videos' : tab] || 3 * 60 * 1000;
  let emitted = false;
  let summaryEmitted = false;
  const emitSummary = summary => {
    if (typeof onSummary !== 'function') return;
    summaryEmitted = true;
    onSummary(summary);
  };
  const progress = tab === 'web' && typeof onResult === 'function'
    ? result => { emitted = true; return onResult(result, true); }
    : null;
  const result = await cachedFetch(cacheKey, (data) => (data && data.results && data.results.length ? normalTtl : 30 * 1000), async () => {
    const t0 = Date.now();
    const args = tab === 'web'
      ? [query, start, filter, geo, progress]
      : (tab === 'news' || tab === 'videos' || tab === 'shorts') ? [query, start, geo] : [query, start, filter, geo];
    // Na 1.ª página web: relacionadas, perguntas ("PAA") e o próprio motor
    // vão todos em paralelo, para não somarem ao tempo de resposta. Com
    // lean=1 (pesquisas internas, ex.: expansão de uma pergunta do PAA)
    // saltam-se os extras — é uma pesquisa utilitária, não de utilizador.
    const wantsExtras = tab === 'web' && start === 0 && !lean;
    let searchCompletedAt = t0;
    let copilotSettled = false;
    const main = Promise.resolve().then(() => fn(...args)).then(data => {
      searchCompletedAt = Date.now();
      if (wantsCopilot && !summaryEmitted && !copilotSettled) {
        const quickSummary = summarizeWeb(query, data.results || []);
        if (quickSummary && !quickSummary.fallback) {
          emitSummary(Object.assign({}, quickSummary, {
            provider: 'extractive',
            status: 'provisional',
          }));
        } else {
          emitSummary({ provider: 'bing-copilot', status: 'waiting', blocks: [], sources: [] });
        }
      }
      return data;
    });
    const copilotJob = wantsCopilot
      ? generateCopilotSummary(query, geo, emitSummary, undefined, copilotSessionCookies)
          .then(summary => { copilotSettled = true; return { summary }; })
          .catch(error => { copilotSettled = true; return { error }; })
      : Promise.resolve(null);
    const extraJobs = wantsExtras
      ? [
          Promise.race([
            relatedSearches(query, geo),
            new Promise(resolve => setTimeout(() => resolve([]), FAST_EXTRA_TIMEOUT_MS)),
          ]),
          Promise.race([
            peopleAlsoAsk(query, geo),
            new Promise(resolve => setTimeout(() => resolve([]), FAST_EXTRA_TIMEOUT_MS)),
          ]),
        ]
      : [];
    const settled = await Promise.all([main, ...extraJobs, copilotJob]);
    const data = settled[0];
    if (wantsExtras) {
      data.related = settled[1];
      data.questions = settled[2];
    }
    if (wantsCopilot) {
      const copilotResult = settled[3];
      if (copilotResult && copilotResult.summary) {
        data.summary = copilotResult.summary;
      } else {
        const localSummary = summarizeWeb(query, data.results || []);
        const errorMessage = copilotResult && copilotResult.error
          ? String(copilotResult.error.message || copilotResult.error)
          : 'Bing Copilot não devolveu uma resposta';
        data.summary = localSummary
          ? Object.assign({}, localSummary, { provider: 'extractive', error: errorMessage })
          : { provider: 'bing-copilot', status: 'error', blocks: [], sources: [], error: errorMessage };
        emitSummary(data.summary);
      }
    }
    // Tempo real gasto a falar com os motores — é este valor (e não um tempo
    // de fachada) que a página de resultados mostra ao utilizador.
    data.took_ms = searchCompletedAt - t0;
    return data;
  });
  if (progress && !emitted) {
    for (const item of result.results || []) await onResult(item, false);
  }
  if (result.summary && typeof onSummary === 'function' && !summaryEmitted) onSummary(result.summary);
  return result;
}

module.exports = {
  searchWeb, searchImages, searchNews, searchVideos, searchDdg, searchBingRss,
  runSearch, suggest, relatedSearches, peopleAlsoAsk,
  normalizeQuery, normalizeStart, rankRelevantResults, relevanceScore,
};
