// lib/proxy-core.js
//
// Busca ficheiros externos para downloads do menu de contexto quando o site
// de origem bloqueia a leitura direta por CORS. As páginas externas abrem
// diretamente no separador atual; o processamento de HTML e a ponte de
// inspeção que aqui restam são legado e não são usados para mostrar páginas.
//
// Usado por netlify/functions/proxy.js (publicado) e por server.js (local),
// tal como o search-core.js.

const cheerio = require('cheerio');

const FETCH_TIMEOUT_MS = 12000;
const MAX_BYTES = 8 * 1024 * 1024; // 8 MB — chega para páginas e imagens

// Caminho público do próprio proxy (igual nos dois backends).
const PROXY_PATH = '/.netlify/functions/proxy';

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

// ---------------------------------------------------------------------------
// Segurança: só http/https e nunca endereços da rede interna (evita que
// alguém use o nosso proxy para espreitar a rede local do servidor — SSRF).
// ---------------------------------------------------------------------------
const BLOCKED_HOST = /^(localhost|.*\.local|.*\.internal|0\.0\.0\.0|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?|\[?f[cd])/i;

function validateUrl(raw) {
  let u;
  try {
    u = new URL(raw);
  } catch (e) {
    return { error: 'Endereço inválido.' };
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    return { error: 'Só é possível abrir endereços http:// ou https://' };
  }
  if (BLOCKED_HOST.test(u.hostname)) {
    return { error: 'Este endereço não pode ser aberto por aqui.' };
  }
  return { url: u };
}

function proxied(url) {
  return PROXY_PATH + '?url=' + encodeURIComponent(url);
}

// ---------------------------------------------------------------------------
// O shim do sandbox
//
// O quadro onde a página aberta corre não tem origem — é o CSP `sandbox` sem
// `allow-same-origin`, e é de propósito: com origem partilhada a página leria
// o localStorage e os cookies do Area Way. O preço, medido no browser:
// `localStorage`, `sessionStorage`, `document.cookie`, `indexedDB`, `caches`
// e `navigator.serviceWorker` lançam SecurityError *ao serem lidos*. Um site
// que toque em qualquer um deles no arranque morre ali e deixa um quadro
// branco — foi exatamente o que o Instagram fez (133 nós no DOM, zero
// caracteres de texto).
//
// O shim não dá acesso a nada: troca essas leituras por objetos que não
// rebentam, válidos só para essa página e só enquanto ela viver. Um site que
// precisava de localStorage para arrancar passa a mostrar-se; um que precisava
// de sessão verdadeira continua sem ela, e isso diz-se em palavras, não se
// esconde atrás de um ecrã branco.
// ---------------------------------------------------------------------------
const SANDBOX_SHIM = `
(function () {
  function troca(obj, nome, valor) {
    try {
      Object.defineProperty(obj, nome, { configurable: true, get: function () { return valor; } });
      return true;
    } catch (e) { return false; }
  }
  function rebenta(ler) { try { void ler(); return false; } catch (e) { return e && e.name === 'SecurityError'; } }

  function armazenamento() {
    var d = {};
    var o = {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(d, k) ? d[k] : null; },
      setItem: function (k, v) { d[String(k)] = String(v); },
      removeItem: function (k) { delete d[String(k)]; },
      clear: function () { d = {}; },
      key: function (i) { var ks = Object.keys(d); return i < ks.length ? ks[i] : null; }
    };
    try { Object.defineProperty(o, 'length', { get: function () { return Object.keys(d).length; } }); } catch (e) {}
    return o;
  }
  ['localStorage', 'sessionStorage'].forEach(function (nome) {
    if (rebenta(function () { return window[nome]; })) troca(window, nome, armazenamento());
  });

  if (rebenta(function () { return document.cookie; })) {
    troca(document, 'cookie', '');
    try {
      Object.defineProperty(document, 'cookie', {
        configurable: true,
        get: function () { return ''; },
        set: function () {}
      });
    } catch (e) {}
  }

  // Um pedido que falha, com a forma de um IDBRequest: quem o escuta recebe
  // «erro» e segue a vida, em vez de apanhar um SecurityError pelo caminho.
  function pedidoSemIndexedDB() {
    var r = { readyState: 'done', result: undefined, error: new Error('indexedDB indisponível aqui'), onerror: null, onsuccess: null };
    var esc = {};
    r.addEventListener = function (t, f) { (esc[t] = esc[t] || []).push(f); };
    r.removeEventListener = function (t, f) { esc[t] = (esc[t] || []).filter(function (g) { return g !== f; }); };
    setTimeout(function () {
      var ev = { target: r, type: 'error' };
      if (typeof r.onerror === 'function') { try { r.onerror(ev); } catch (e) {} }
      (esc.error || []).forEach(function (f) { try { f(ev); } catch (e) {} });
    }, 0);
    return r;
  }
  // Ler window.indexedDB não chega: o IDBFactory vem na mesma, e quem
  // rebenta é o open(). O teste é feito com o nome vazio — inválido em
  // qualquer contexto, por isso não cria base de dados nenhuma: fora do
  // sandbox dá TypeError (não mexemos), dentro dá SecurityError (substituímos).
  if (rebenta(function () { window.indexedDB.open(''); })) {
    troca(window, 'indexedDB', {
      open: pedidoSemIndexedDB,
      deleteDatabase: pedidoSemIndexedDB,
      databases: function () { return Promise.resolve([]); }
    });
  }

  if (rebenta(function () { return window.caches; })) {
    var cacheVazio = {
      match: function () { return Promise.resolve(undefined); },
      matchAll: function () { return Promise.resolve([]); },
      add: function () { return Promise.resolve(); },
      addAll: function () { return Promise.resolve(); },
      delete: function () { return Promise.resolve(false); },
      keys: function () { return Promise.resolve([]); }
    };
    troca(window, 'caches', {
      match: function () { return Promise.resolve(undefined); },
      matchAll: function () { return Promise.resolve([]); },
      open: function () { return Promise.resolve(cacheVazio); },
      has: function () { return Promise.resolve(false); },
      delete: function () { return Promise.resolve(false); },
      keys: function () { return Promise.resolve([]); }
    });
  }

  if (rebenta(function () { return navigator.serviceWorker; })) {
    troca(navigator, 'serviceWorker', {
      controller: null,
      register: function () { return Promise.reject(new Error('sem service worker aqui')); },
      getRegistration: function () { return Promise.resolve(undefined); },
      getRegistrations: function () { return Promise.resolve([]); },
      addEventListener: function () {},
      removeEventListener: function () {},
      postMessage: function () {},
      ready: new Promise(function () {})
    });
  }
})();
`;

// ---------------------------------------------------------------------------
// Script injetado em cada página aberta dentro do Area Way.
//
// A página vai a correr numa sandbox (ver CSP mais abaixo), por isso não
// consegue mexer no Area Way; comunica com a barra de navegação só por
// postMessage. Trata de: cliques em links, submissão de formulários GET e
// window.open — tudo passa a navegar dentro do mesmo painel.
// ---------------------------------------------------------------------------
const INJECTED_SCRIPT = `
(function () {
  function send(type, data) {
    data = data || {}; data.__aw = true; data.type = type;
    try { parent.postMessage(data, '*'); } catch (e) {}
  }
  function abs(href) {
    try { return new URL(href, document.baseURI).href; } catch (e) { return null; }
  }
  function go(url) { if (url && /^https?:/i.test(url)) send('nav', { url: url }); }

  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey) return;
    var el = e.target;
    while (el && el.nodeType === 1 && el.tagName !== 'A') el = el.parentNode;
    if (!el || el.tagName !== 'A') return;
    var href = el.getAttribute('href') || '';
    if (!href || href.charAt(0) === '#' || /^(javascript|mailto|tel):/i.test(href)) return;
    var u = abs(href);
    if (!u || !/^https?:/i.test(u)) return;
    e.preventDefault();
    go(u);
  }, true);

  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (!f || f.tagName !== 'FORM') return;
    if ((f.method || 'get').toLowerCase() !== 'get') return; // POST não passa pelo proxy
    e.preventDefault();
    try {
      var u = new URL(f.getAttribute('action') || '', document.baseURI);
      u.search = new URLSearchParams(new FormData(f)).toString();
      go(u.href);
    } catch (err) {}
  }, true);

  window.open = function (u) { go(abs(u || '')); return null; };

  // Botão direito: quem desenha o menu é o Area Way (a página está isolada
  // por sandbox). Aqui limitamo-nos a dizer o que está debaixo do cursor;
  // em campos editáveis deixamos o menu nativo do browser fazer o seu
  // trabalho (colar, corretor), tal como faz fora daqui.
  document.addEventListener('contextmenu', function (e) {
    var t = e.target;
    while (t && t.nodeType === 1 && !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !t.isContentEditable) {
      t = t.parentNode;
    }
    if (t && t.nodeType === 1) return;

    var info = {};
    var a = closest(e.target, 'A');
    if (a && a.href) {
      info.link = abs(a.getAttribute('href')) || a.href;
      info.text = (a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    }
    var im = e.target && e.target.tagName === 'IMG' ? e.target : null;
    if (im && im.src) {
      info.img = im.src;
      if (info.link) { info.page = info.link; info.link = null; info.text = ''; }
      info.title = (im.alt || '').trim().slice(0, 120);
    }
    var sel = window.getSelection ? String(window.getSelection()) : '';
    if (sel && sel.length > 1) info.text = info.text || sel.trim().slice(0, 500);
    if (!info.link && !info.img && !info.text) {
      // Sem alvo concreto: menu de página, com o título para o cabeçalho.
      info.title = document.title || '';
    }
    // O "Inspecionar" do menu mostra o que este elemento é — daqui é que se
    // mede, porque o Area Way não consegue entrar na página isolada.
    info.el = e.target && e.target.nodeType === 1 ? light(e.target) : null;
    e.preventDefault();
    send('ctx', { x: e.clientX, y: e.clientY, info: info });
  });

  // ---- medir um elemento (para o inspetor) -------------------------------
  // O Area Way não tem acesso a este DOM, por isso é aqui dentro que se mede
  // tudo o que o inspetor mostra: etiqueta, atributos reais, caixa, estilos
  // calculados, regras que batem no elemento e a árvore do documento.
  // Os nós ficam guardados por identificador para o painel poder pedir nível a
  // nível sem termos de mandar o documento inteiro de uma vez.
  var seq = 0;
  var byNode = typeof WeakMap === 'function' ? new WeakMap() : null;
  var byId = [];

  function idOf(n) {
    if (!n || (n.nodeType !== 1 && n.nodeType !== 3)) return 0;
    var id = byNode ? byNode.get(n) : 0;
    if (id) return id;
    id = ++seq;
    if (byNode) byNode.set(n, id);
    byId[id] = n;
    return id;
  }

  function nodeOf(id) { return byId[id] || null; }

  // Opções que o painel pede: nós de texto na árvore e atributos todos. O
  // painel limpa o que tinha quando muda estas opções, porque as listas que
  // já cá estão foram feitas com as outras.
  var wantText = false, wideAttrs = false;

  function brief(n) {
    var t = n.tagName ? String(n.tagName).toLowerCase() : '';
    if (n.id) t += '#' + n.id;
    var c = typeof n.className === 'string' ? n.className.trim() : '';
    if (c) t += '.' + c.split(/\\s+/).slice(0, 2).join('.');
    return t.slice(0, 40);
  }

  function cssPath(n, max) {
    var out = [];
    for (var p = n; p && p.nodeType === 1 && out.length < max; p = p.parentNode) out.push(brief(p));
    return out.reverse();
  }

  function attrsOf(n, max) {
    var out = {};
    for (var i = 0; i < n.attributes.length && Object.keys(out).length < max; i++) {
      var a = n.attributes[i];
      out[a.name] = a.value.length > 70 ? a.value.slice(0, 70) + '…' : a.value;
    }
    return out;
  }

  function px(v) { return Math.round(parseFloat(v) || 0); }

  function boxOf(cs) {
    return {
      m: [px(cs.marginTop), px(cs.marginRight), px(cs.marginBottom), px(cs.marginLeft)],
      b: [px(cs.borderTopWidth), px(cs.borderRightWidth), px(cs.borderBottomWidth), px(cs.borderLeftWidth)],
      p: [px(cs.paddingTop), px(cs.paddingRight), px(cs.paddingBottom), px(cs.paddingLeft)]
    };
  }

  function stylesOf(cs) {
    return {
      display: cs.display, position: cs.position, fontSize: cs.fontSize,
      fontFamily: String(cs.fontFamily).split(',')[0].replace(/["']/g, ''),
      color: cs.color, background: cs.backgroundColor, zIndex: cs.zIndex,
      width: cs.width, height: cs.height, margin: cs.margin, padding: cs.padding,
      border: cs.borderTopWidth + ' ' + cs.borderStyle + ' ' + cs.borderColor,
      lineHeight: cs.lineHeight, letterSpacing: cs.letterSpacing, radius: cs.borderRadius,
      overflow: cs.overflow, opacity: cs.opacity
    };
  }

  // Todas as propriedades calculadas, sem recortes — é o que o browser devolve
  // para este elemento, property a property.
  function compOf(cs) {
    var out = [];
    if (!cs || typeof cs.length !== 'number') return out;
    for (var i = 0; i < cs.length; i++) {
      var p = cs[i];
      var v = cs.getPropertyValue(p);
      if (v !== '' && v != null) out.push({ p: p, v: v });
    }
    return out;
  }

  // As regras de CSS desta página que batem no elemento. Folha de origem
  // alheia não deixa ler as regras — isso é dito, não escondido.
  function rulesOf(n) {
    var out = [];
    if (!n || n.nodeType !== 1 || typeof n.matches !== 'function') return out;
    var sheets;
    try { sheets = document.styleSheets || []; } catch (e) { return out; }
    for (var i = 0; i < sheets.length && out.length < 40; i++) {
      var sh = sheets[i];
      var src = sh.href ? String(sh.href).split('/').pop() : '<style>';
      var rules;
      try { rules = sh.cssRules; } catch (err) { out.push({ blocked: true, src: src }); continue; }
      if (rules) walkRules(rules, n, src, out, '');
    }
    return out;
  }

  function walkRules(rules, n, src, out, media) {
    for (var i = 0; i < rules.length && out.length < 40; i++) {
      var r = rules[i];
      if (r.selectorText && r.style) {
        var sels = r.selectorText.split(','), hit = null;
        for (var k = 0; k < sels.length && !hit; k++) {
          var s = sels[k].trim();
          var base = s.replace(/::?[\\w-]+(\\([^)]*\\))?/g, '').trim();
          try { if ((base && n.matches(base)) || n.matches(s)) hit = s; } catch (e) {}
        }
        if (hit) out.push({ sel: hit, src: src, media: media, decls: declsOf(r.style) });
      } else if (r.cssRules) {
        walkRules(r.cssRules, n, src, out, r.conditionText || (r.media && r.media.mediaText) || media);
      }
    }
  }

  function declsOf(style) {
    var out = [];
    for (var i = 0; i < style.length && out.length < 40; i++) {
      var p = style[i];
      out.push({ p: p, v: style.getPropertyValue(p), imp: style.getPropertyPriority(p) === 'important' });
    }
    return out;
  }

  // Quantas folhas o documento tem e se alguma não deixa ler. Serve para o
  // painel explicar a falta de regras em vez de a disfarçar.
  function sheetStat() {
    var out = { n: 0, blocked: 0 };
    var sheets;
    try { sheets = document.styleSheets || []; } catch (e) { return out; }
    for (var i = 0; i < sheets.length; i++) {
      out.n++;
      try { if (!sheets[i].cssRules) out.blocked++; } catch (e) { out.blocked++; }
    }
    return out;
  }

  // O essencial de um nó para a árvore: etiqueta, atributos à vista, texto
  // direto e quantos filhos tem. É o que o painel pinta antes de pedir mais.
  // Um nó de texto não tem etiqueta nem atributos: vem como "#text", com o
  // texto à frente, e só aparece quando o painel pede os nós de texto.
  function meta(n) {
    if (n.nodeType === 3) {
      return { id: idOf(n), parent: idOf(n.parentNode), tag: '#text', attrs: {}, kids: 0, tx: 1,
        text: String(n.nodeValue || '').replace(/\\s+/g, ' ').trim().slice(0, 160) };
    }
    return {
      id: idOf(n), parent: idOf(n.parentNode), tag: String(n.tagName).toLowerCase(),
      attrs: attrsOf(n, wideAttrs ? 24 : 4), kids: n.children.length,
      text: n.children.length ? '' : (n.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 120)
    };
  }

  // Filhos de um pai. Quando são muitos não os escondemos: mandamos os
  // primeiros e dizemos quantos faltam. Comentários e nós de texto vazios não
  // contam: o que se mostra é o que o painel pediu.
  function listOf(parent, cap) {
    var kids = parent && parent.childNodes ? parent.childNodes : [];
    var out = [], eligible = 0;
    for (var i = 0; i < kids.length; i++) {
      var k = kids[i];
      var show = k.nodeType === 1 || (wantText && k.nodeType === 3 && /\\S/.test(k.nodeValue || ''));
      if (!show) continue;
      eligible++;
      if (out.length < cap) out.push(meta(k));
    }
    if (eligible > out.length) out.push({ more: eligible - out.length });
    return out;
  }

  // Cadeia do html até ao elemento, com os irmãos de cada nível: assim a
  // árvore abre já com o caminho todo desenrolado, sem inventar nós.
  function chainOf(n) {
    var start = n.nodeType === 3 ? n.parentNode : n;
    var up = [];
    for (var p = start; p && p.nodeType === 1; p = p.parentNode) up.push(p);
    up.reverse();
    var out = [];
    for (var i = 0; i < up.length; i++) {
      var m = meta(up[i]);
      m.sibs = listOf(up[i].parentNode, 60);
      out.push(m);
    }
    if (n.nodeType === 3) out.push(meta(n));
    return out;
  }

  // O que cabe no menu de contexto: medir rápido, sem percorrer folhas de
  // estilo nem irmãos. O inspetor pede o resto quando abre.
  function light(n) {
    var r = n.getBoundingClientRect();
    var cs;
    try { cs = getComputedStyle(n); } catch (e) { cs = null; }
    return {
      id: idOf(n), tag: String(n.tagName).toLowerCase(), attrs: attrsOf(n, 12), path: cssPath(n, 8),
      w: Math.round(r.width), h: Math.round(r.height),
      x: Math.round(r.left), y: Math.round(r.top),
      box: cs ? boxOf(cs) : { m: [0, 0, 0, 0], b: [0, 0, 0, 0], p: [0, 0, 0, 0] },
      st: cs ? stylesOf(cs) : {}, kids: n.children.length,
      text: (n.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 200)
    };
  }

  // O que o inspetor mostra: ao que já foi medido somam-se as propriedades
  // calculadas uma a uma, o atributo style, as regras que batem no elemento
  // e a cadeia do documento até ele.
  function describe(n) {
    if (n.nodeType === 3) return describeText(n);
    var d = light(n);
    var cs = null;
    try { cs = getComputedStyle(n); } catch (e) { cs = null; }
    d.comp = cs ? compOf(cs) : [];
    d.rules = rulesOf(n);
    d.sheets = sheetStat();
    d.vars = cs ? varsOf(n, cs) : [];
    d.inline = n.hasAttribute('style') ? declsOf(n.style) : [];
    d.chain = chainOf(n);
    d.evt = evtOf(n);
    d.html = (n.outerHTML || '').slice(0, 20000);
    d.sel = selOf(n);
    return d;
  }

  // Um nó de texto não tem regras próprias: o estilo é o do elemento que o
  // contém. Medimos-lhe a caixa com um Range, que é a única forma honesta de
  // o fazer a partir de script.
  function describeText(n) {
    var r = null;
    try {
      var rg = document.createRange();
      rg.selectNodeContents(n);
      r = rg.getBoundingClientRect();
    } catch (e) { r = null; }
    var txt = String(n.nodeValue || '').replace(/\\s+/g, ' ').trim();
    return {
      id: idOf(n), parent: idOf(n.parentNode), tag: '#text', attrs: {}, tx: 1,
      path: cssPath(n.parentNode, 8), kids: 0,
      w: r ? Math.round(r.width) : 0, h: r ? Math.round(r.height) : 0,
      x: r ? Math.round(r.left) : 0, y: r ? Math.round(r.top) : 0,
      box: { m: [0, 0, 0, 0], b: [0, 0, 0, 0], p: [0, 0, 0, 0] }, st: {},
      comp: [], rules: [], inline: [], sheets: sheetStat(), vars: [],
      chain: chainOf(n), text: txt.slice(0, 400), html: txt.slice(0, 20000),
      sel: '', nota: 'nó de texto: não tem regras próprias, o estilo vem do elemento pai'
    };
  }

  // Seletor real, construído com o caminho até ao primeiro antepassado com
  // atributo id — é o que o painel oferece em "Copiar seletor".
  function cssId(s) {
    if (window.CSS && CSS.escape) return CSS.escape(s);
    return String(s).replace(/[^a-zA-Z0-9_-]/g, '\\\\$&');
  }

  function selOf(n) {
    if (!n || n.nodeType !== 1) return '';
    var out = [];
    for (var p = n; p && p.nodeType === 1 && out.length < 24; p = p.parentNode) {
      if (p.id && document.getElementById(p.id) === p) { out.unshift('#' + cssId(p.id)); break; }
      var tag = String(p.tagName).toLowerCase();
      var par = p.parentNode, kids = par && par.children ? par.children : [];
      var tot = 0, pos = 0;
      for (var i = 0; i < kids.length; i++) {
        if (kids[i].tagName !== p.tagName) continue;
        tot++;
        if (kids[i] === p) pos = tot;
      }
      out.unshift(tot > 1 ? tag + ':nth-of-type(' + pos + ')' : tag);
      if (p.parentNode && p.parentNode.nodeType === 9) break;
    }
    return out.join(' > ');
  }

  // As propriedades personalizadas (--nome) que as folhas desta página
  // declaram, medidas neste elemento. Só se conseguem listar as que têm nome
  // conhecido: o browser não devolve as outras ao percorrer as calculadas.
  var varNames = null;

  function gatherVarNames(rules, bag) {
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i];
      if (r.style) {
        for (var k = 0; k < r.style.length; k++) {
          if (String(r.style[k]).indexOf('--') === 0) bag[r.style[k]] = 1;
        }
      } else if (r.cssRules) gatherVarNames(r.cssRules, bag);
    }
  }

  function varNameList() {
    if (varNames) return varNames;
    var bag = {};
    var sheets;
    try { sheets = document.styleSheets || []; } catch (e) { sheets = []; }
    for (var i = 0; i < sheets.length; i++) {
      var rules;
      try { rules = sheets[i].cssRules; } catch (err) { continue; }
      if (rules) gatherVarNames(rules, bag);
    }
    varNames = [];
    for (var k in bag) if (Object.prototype.hasOwnProperty.call(bag, k)) varNames.push(k);
    return varNames.slice(0, 120);
  }

  function varsOf(n, cs) {
    var out = [];
    var names = varNameList(), i, v;
    for (i = 0; i < names.length && out.length < 60; i++) {
      try { v = cs.getPropertyValue(names[i]); } catch (e) { v = ''; }
      if (v) out.push({ p: names[i], v: String(v).slice(0, 120) });
    }
    if (n.style) {
      for (i = 0; i < n.style.length && out.length < 60; i++) {
        if (String(n.style[i]).indexOf('--') === 0) out.push({ p: n.style[i], v: String(n.style.getPropertyValue(n.style[i])).slice(0, 120) });
      }
    }
    return out;
  }

  // Só as regras, para o painel mostrar "Herdado de" sem substituir o que
  // está inspecionado.
  function rulesBundle(n) {
    var cs = null;
    if (n.nodeType === 1) { try { cs = getComputedStyle(n); } catch (e) { cs = null; } }
    return {
      rules: rulesOf(n), sheets: sheetStat(), vars: cs ? varsOf(n, cs) : [],
      inline: n.hasAttribute && n.hasAttribute('style') ? declsOf(n.style) : []
    };
  }

  // Handlers escritos no markup, do elemento até ao topo. O que o script ligou
  // com addEventListener não é visível a partir da página: o painel diz isso em
  // vez de fingir a lista completa que o Chrome mostra por outros meios.
  function evtOf(n) {
    var out = [], e = n, i = 0;
    for (; e && i < 40; e = e.parentNode, i++) {
      if (e.nodeType !== 1 || !e.attributes) continue;
      var on = [];
      for (var j = 0; j < e.attributes.length; j++) {
        var a = e.attributes[j];
        if (/^on[a-z]+$/i.test(a.name)) {
          on.push({ n: a.name.slice(2).toLowerCase(),
            v: String(a.value).replace(/\\s+/g, ' ').slice(0, 90) });
        }
      }
      if (on.length) out.push({ el: brief(e), tag: String(e.tagName).toLowerCase(), on: on });
    }
    return out;
  }

  function netOf() {
    var out = [];
    try {
      var res = performance.getEntriesByType('resource') || [];
      for (var i = 0; i < res.length && out.length < 200; i++) {
        out.push({
          name: String(res[i].name).slice(0, 200), initiatorType: res[i].initiatorType || '',
          transferSize: res[i].transferSize || 0, duration: res[i].duration || 0,
          responseStatus: res[i].responseStatus || 0
        });
      }
    } catch (e) {}
    return out;
  }

  // ---- consola, fontes, tempos e aplicação --------------------------------
  // Tudo o que estas separaturas mostram é lido aqui dentro: o registo da
  // consola desta página, os recursos que ela realmente pediu, os tempos da
  // sua navegação e o que o browser deixa ver do seu armazenamento.
  var t0 = Date.now();
  var clog = [], CMAX = 300, cdrop = 0;

  function fmt(v) {
    try {
      if (typeof v === 'string') return v;
      if (v && v.nodeType === 1) return '<' + String(v.tagName).toLowerCase() + '>';
      if (v && typeof v === 'object') return JSON.stringify(v).slice(0, 300);
      return String(v);
    } catch (e) { return '[objeto]'; }
  }

  function cpush(level, text, where) {
    if (clog.length >= CMAX) { cdrop++; return; }
    clog.push({ level: level, text: String(text).slice(0, 400), at: Date.now() - t0, where: where || '' });
  }

  // Envelopar a consola é a única forma de uma página ver o que ela própria
  // escreve. O que aconteceu antes de este script entrar perde-se, e a
  // separatura diz isso em vez de fingir o histórico completo.
  (function () {
    var lv = ['log', 'info', 'warn', 'error', 'debug'];
    for (var i = 0; i < lv.length; i++) (function (k) {
      var old = console[k];
      console[k] = function () {
        var a = [];
        for (var j = 0; j < arguments.length; j++) a.push(fmt(arguments[j]));
        cpush(k, a.join(' '));
        if (typeof old === 'function') { try { old.apply(console, arguments); } catch (e) {} }
      };
    })(lv[i]);
    window.addEventListener('error', function (e) {
      var n = e && e.target;
      if (n && n !== window && n.nodeType === 1) {
        cpush('error', 'recurso não carregou: ' + shortUrl(n.src || n.href || '') +
          ' (' + String(n.tagName).toLowerCase() + ')', 'recurso');
        return;
      }
      cpush('error', ((e && e.message) || 'erro') +
        (e && e.filename ? ' @ ' + String(e.filename).split('/').pop() + ':' + (e.lineno || 0) : ''));
    }, true);
    window.addEventListener('unhandledrejection', function (e) {
      cpush('error', 'promessa rejeitada: ' + fmt(e && e.reason));
    });
  })();

  function shortUrl(u) {
    var s = String(u || '');
    return s.length > 96 ? s.slice(0, 62) + '…' + s.slice(-30) : s;
  }

  // Os recursos que o documento realmente tem. O texto de um "script" externo
  // não é legível quando vem de origem alheia — isso vem na própria linha.
  var srcReg = [];

  function srcRow(kind, name, addr, bytes, note, node, read) {
    if (srcReg.length >= 400) return null;
    srcReg.push(read ? node : null);
    return { i: srcReg.length - 1, kind: kind, name: shortUrl(name), addr: addr || '',
      bytes: bytes || 0, note: note || '' };
  }

  function sourcesOf() {
    srcReg = [];
    var out = [], i, n, r;
    var sc = document.getElementsByTagName('script');
    for (i = 0; i < sc.length; i++) {
      n = sc[i];
      r = srcRow('script', n.src || '<script> escrito na página', n.src || '',
        n.src ? 0 : (n.textContent || '').length,
        n.src ? 'endereço fora daqui; bytes na separatura Rede' : 'texto legível',
        n, !n.src);
      if (r) out.push(r);
    }
    var st = document.getElementsByTagName('style');
    for (i = 0; i < st.length; i++) {
      n = st[i];
      r = srcRow('style', '<style> escrito na página', '', (n.textContent || '').length,
        'texto legível', n, true);
      if (r) out.push(r);
    }
    var sheets;
    try { sheets = document.styleSheets || []; } catch (e) { sheets = []; }
    for (i = 0; i < sheets.length; i++) {
      if (!sheets[i].href) continue;
      var ok = true;
      try { ok = !!sheets[i].cssRules; } catch (e) { ok = false; }
      r = srcRow('folha', sheets[i].href, sheets[i].href, 0,
        ok ? 'regras legíveis daqui' : 'origem alheia — o browser não deixa ler as regras', null, false);
      if (r) out.push(r);
    }
    var im = document.getElementsByTagName('img');
    for (i = 0; i < im.length && out.length < 400; i++) {
      n = im[i];
      r = srcRow('imagem', n.currentSrc || n.src || '(sem endereço)', n.src || '', 0,
        (n.naturalWidth || 0) + '×' + (n.naturalHeight || 0) + ' px naturais', null, false);
      if (r) out.push(r);
    }
    var lv = document.getElementsByTagName('link');
    for (i = 0; i < lv.length && out.length < 400; i++) {
      n = lv[i];
      r = srcRow('link', n.href, n.href, 0, n.rel || '', null, false);
      if (r) out.push(r);
    }
    var fr = document.getElementsByTagName('iframe');
    for (i = 0; i < fr.length && out.length < 400; i++) {
      r = srcRow('frame', fr[i].src || '(sem endereço)', fr[i].src || '', 0, '', null, false);
      if (r) out.push(r);
    }
    return out;
  }

  function srcText(i) {
    var n = srcReg[i];
    if (!n) return null;
    return String(n.textContent || '').slice(0, 200000);
  }

  // Tempos verdadeiros desta janela: navegação, pintura, marcações e tarefas
  // longas. Não há profiler — o que um browser não expõe a uma página não
  // aparece aqui inventado.
  var lcpAt = 0, longN = 0, longMs = 0;
  if (typeof PerformanceObserver === 'function') {
    try {
      new PerformanceObserver(function (l) {
        var es = l.getEntries();
        if (es.length) lcpAt = Math.round(es[es.length - 1].startTime);
      }).observe({ type: 'largest-contentful-paint', buffered: true });
    } catch (e) {}
    try {
      new PerformanceObserver(function (l) {
        var es = l.getEntries();
        for (var i = 0; i < es.length; i++) { longN++; longMs += es[i].duration; }
      }).observe({ type: 'longtask', buffered: true });
    } catch (e) {}
  }

  function perfOf() {
    var out = { nav: null, paint: [], marks: [], resources: 0, bytes: 0, blocks: 0,
      lcp: lcpAt, longN: longN, longMs: Math.round(longMs), all: 0, ready: document.readyState };
    try {
      var nav = (performance.getEntriesByType('navigation') || [])[0];
      if (nav) out.nav = {
        ttfb: Math.round(nav.responseStart - (nav.fetchStart || 0)),
        dcl: Math.round(nav.domContentLoadedEventEnd || 0),
        load: Math.round(nav.loadEventEnd || 0),
        dur: Math.round(nav.duration || 0)
      };
      var p = performance.getEntriesByType('paint') || [];
      for (var i = 0; i < p.length; i++) out.paint.push({ name: p[i].name, at: Math.round(p[i].startTime) });
      var m = performance.getEntriesByType('mark') || [];
      for (var k = 0; k < m.length && out.marks.length < 40; k++) {
        out.marks.push({ name: m[k].name, at: Math.round(m[k].startTime) });
      }
      var r = performance.getEntriesByType('resource') || [];
      out.resources = r.length;
      for (var j = 0; j < r.length; j++) {
        out.bytes += (r[j].transferSize || 0);
        if ((r[j].duration || 0) > 50) out.blocks++;
      }
    } catch (e) {}
    try { out.all = document.getElementsByTagName('*').length; } catch (e) {}
    // O heap só aparece no Chromium; sem ele a separatura diz isso mesmo.
    try {
      if (performance.memory) out.mem = {
        used: performance.memory.usedJSHeapSize || 0,
        total: performance.memory.totalJSHeapSize || 0,
        limit: performance.memory.jsHeapSizeLimit || 0
      };
    } catch (e) {}
    return out;
  }

  function storeOf(st) {
    var out = { n: 0, bytes: 0, keys: [], blocked: false };
    if (!st) { out.blocked = true; return out; }
    try {
      out.n = st.length;
      for (var i = 0; i < st.length && out.keys.length < 40; i++) {
        var k = st.key(i), v = '';
        try { v = st.getItem(k) || ''; } catch (e) {}
        out.bytes += k.length + v.length;
        out.keys.push({ k: k, b: k.length + v.length });
      }
    } catch (e) { out.blocked = true; }
    return out;
  }

  // Aplicação: o que esta página tem guardado e o que o browser diz dela. As
  // três capacidades assíncronas (IndexedDB, service workers, Cache Storage)
  // vão chegar numa segunda resposta quando se resolverem.
  function noStore(why) { return { n: 0, bytes: 0, keys: [], blocked: true, why: why }; }

  // Uma página do proxy corre numa sandbox sem origem: pedir localStorage ou
  // sessionStorage atira, e isso não é a mesma coisa que a página não guardar
  // nada. Guardamos o motivo para o painel o poder dizer.
  function readStore(nome, get) {
    var st = null;
    try { st = get(); }
    catch (e) { return noStore('origem isolada: o browser não dá ' + nome + ' a esta página'); }
    if (!st) return noStore(nome + ' não existe neste browser');
    return storeOf(st);
  }

  // O 'isolado' é o sinal de que a página não tem origem: as capacidades
  // assíncronas também ficam indisponíveis e há que dizê-lo em vez de mostrar
  // listas vazias.
  function readCap(get) {
    try { return { ok: 1, v: get() }; }
    catch (e) { return { ok: 0, v: null }; }
  }

  function appOf(done) {
    var out = {
      url: document.baseURI, title: document.title || '', charset: document.characterSet,
      lang: document.documentElement.lang || '', cookies: [], cookieBytes: 0, cookieNote: '',
      meta: [], idb: null, sw: null, caches: null,
      local: readStore('localStorage', function () { return window.localStorage; }),
      session: readStore('sessionStorage', function () { return window.sessionStorage; }),
      env: {
        ua: String(navigator.userAgent || '').slice(0, 180),
        lang: navigator.language || '', onLine: navigator.onLine !== false,
        dpr: devicePixelRatio || 1, screen: (screen.width || 0) + '×' + (screen.height || 0),
        win: window.innerWidth + '×' + window.innerHeight,
        secure: !!window.isSecureContext, ref: document.referrer || ''
      }
    };
    try {
      var raw = document.cookie || '', parts = raw ? raw.split(';') : [];
      out.cookieBytes = raw.length;
      for (var i = 0; i < parts.length && i < 30; i++) out.cookies.push(parts[i].split('=')[0].trim());
      out.cookieNote = parts.length ? '' : 'zero visíveis a script: ou não há, ou são httpOnly — daqui não se distingue';
    } catch (e) { out.cookieNote = 'cookies não acessíveis a partir daqui'; }
    var mt = document.getElementsByTagName('meta');
    for (var j = 0; j < mt.length && out.meta.length < 24; j++) {
      var nm = mt[j].name || mt[j].getAttribute('http-equiv');
      if (nm) out.meta.push({ n: nm, v: String(mt[j].content || '').slice(0, 120) });
    }
    var pend = 0;
    function fin() { done(out); }
    // As três capacidades assíncronas vivem atrás de uma propriedade que a
    // sandbox pode recusar; lemos por readCap para não atirar cá para fora.
    var idb = readCap(function () { return window.indexedDB; });
    var swp = readCap(function () { return navigator.serviceWorker; });
    var cst = readCap(function () { return window.caches; });
    if (!idb.ok || !swp.ok || !cst.ok) out.isolated = 1;
    if (idb.v && typeof idb.v.databases === 'function') {
      pend++;
      try {
        idb.v.databases().then(function (l) {
          out.idb = (l || []).map(function (d) { return { n: d.name || '(sem nome)', v: d.version || 0 }; });
          fin();
        }, function () { out.idb = 'recusado'; fin(); });
      } catch (e) { out.idb = 'indisponível'; pend--; }
    }
    if (swp.v && typeof swp.v.getRegistrations === 'function') {
      pend++;
      try {
        swp.v.getRegistrations().then(function (l) {
          out.sw = (l || []).map(function (d) { return shortUrl(d.scope || ''); });
          fin();
        }, function () { out.sw = 'recusado'; fin(); });
      } catch (e) { out.sw = 'indisponível'; pend--; }
    }
    if (cst.v && typeof cst.v.keys === 'function') {
      pend++;
      try {
        cst.v.keys().then(function (l) { out.caches = l || []; fin(); },
          function () { out.caches = 'recusado'; fin(); });
      } catch (e) { out.caches = 'indisponível'; pend--; }
    }
    if (out.isolated) {
      out.idb = out.idb === null ? 'indisponível (origem isolada)' : out.idb;
      out.sw = out.sw === null ? 'indisponível (origem isolada)' : out.sw;
      out.caches = out.caches === null ? 'indisponível (origem isolada)' : out.caches;
      done(out);
      return;
    }
    if (!pend) done(out);
  }


  // ---- modo seleção -------------------------------------------------------
  // O inspetor do Area Way não consegue apontar lá dentro; pedimos por
  // mensagem e é este script que percorre o DOM até ao clique, com o realce
  // desenhado do lado de lá. A resposta volta como 'inspect'.
  var pickOn = false, hb = null;

  function hoverBox() {
    if (hb) return hb;
    hb = document.createElement('div');
    hb.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;display:none;' +
      'outline:2px solid #6b9dff;background:rgba(60,120,220,.24)';
    document.documentElement.appendChild(hb);
    return hb;
  }
  function showHover(n) {
    var b = hoverBox();
    if (!n || n.nodeType !== 1) { b.style.display = 'none'; return; }
    var r = n.getBoundingClientRect();
    b.style.left = r.left + 'px'; b.style.top = r.top + 'px';
    b.style.width = r.width + 'px'; b.style.height = r.height + 'px';
    b.style.display = 'block';
  }
  function onPickMove(e) { showHover(e.target); }
  function onPickDown(e) {
    e.preventDefault(); e.stopPropagation();
    var n = e.target;
    stopPick();
    if (n && n.nodeType === 1) send('inspect', { el: describe(n) });
  }
  function onPickKey(e) { if (e.key === 'Escape') stopPick(); }
  function startPick() {
    if (pickOn) return;
    pickOn = true;
    document.documentElement.style.cursor = 'crosshair';
    document.addEventListener('mousemove', onPickMove, true);
    document.addEventListener('mousedown', onPickDown, true);
    document.addEventListener('keydown', onPickKey, true);
  }
  function stopPick() {
    if (!pickOn) return;
    pickOn = false;
    document.documentElement.style.cursor = '';
    document.removeEventListener('mousemove', onPickMove, true);
    document.removeEventListener('mousedown', onPickDown, true);
    document.removeEventListener('keydown', onPickKey, true);
    if (hb) hb.style.display = 'none';
  }

  // Só aceitamos pedidos do nosso pai (o painel do Area Way), e só os que
  // trazem a marca de pedido: assim uma resposta nossa nunca pode ser lida
  // como um pedido novo.
  window.addEventListener('message', function (ev) {
    var d = ev.data;
    if (!d || d.__aw !== true || d.__awreq !== true || ev.source !== parent) return;
    if (d.type === 'aw-pick') { startPick(); return; }
    if (d.type === 'aw-node') {
      var p = nodeOf(d.id);
      send('aw-node', { id: d.id, kids: p ? listOf(p, 200) : [], gone: p ? 0 : 1 });
      return;
    }
    if (d.type === 'aw-desc') {
      var n = nodeOf(d.id);
      if (n) send('aw-desc', { desc: describe(n) });
      return;
    }
    if (d.type === 'aw-net') { send('aw-net', { rows: netOf() }); return; }
    if (d.type === 'aw-console') {
      var s = d.since | 0;
      send('aw-console', { rows: clog.slice(s), n: clog.length, drop: cdrop, cap: CMAX, since: s });
      return;
    }
    if (d.type === 'aw-clear') { clog = []; cdrop = 0; send('aw-clear', { ok: 1 }); return; }
    if (d.type === 'aw-sources') { send('aw-sources', { rows: sourcesOf() }); return; }
    if (d.type === 'aw-src') {
      var txt = srcText(d.i | 0);
      send('aw-src', { i: d.i | 0, text: txt, gone: txt === null ? 1 : 0 });
      return;
    }
    if (d.type === 'aw-perf') { send('aw-perf', { perf: perfOf() }); return; }
    if (d.type === 'aw-app') { appOf(function (a) { send('aw-app', { app: a }); }); return; }
    if (d.type === 'aw-opt') {
      wantText = !!d.text; wideAttrs = !!d.attrs;
      send('aw-opt', { ok: 1, text: wantText ? 1 : 0, attrs: wideAttrs ? 1 : 0 });
      return;
    }
    if (d.type === 'aw-rules') {
      var el = nodeOf(d.id);
      if (el) send('aw-rules', { id: d.id, bundle: rulesBundle(el) });
      return;
    }
    if (d.type === 'aw-sel') {
      var q = nodeOf(d.id);
      send('aw-sel', { id: d.id, sel: q ? selOf(q) : '', gone: q ? 0 : 1 });
      return;
    }
  });

  function closest(node, tag) {
    while (node && node.nodeType === 1 && node.tagName !== tag) node = node.parentNode;
    return node && node.nodeType === 1 ? node : null;
  }

  function ready() {
    send('ready', { url: document.baseURI, title: document.title || '' });
    setTimeout(avisaSeVazio, 1800);
  }

  // «Quadro branco»: se passados ~2 s sobre o fim do documento não há quase
  // texto nem imagem, a página não chegou a mostrar nada. Dizemos isso à
  // barra do painel — é melhor do que deixar a animação de carregamento a
  // rodar para sempre sobre uma folha em branco.
  function vazio() {
    var b = document.body;
    if (!b) return true;
    var texto = String(b.innerText || '').replace(/\s+/g, ' ').trim();
    if (texto.length > 40) return false;
    if (b.querySelector('img[src], video, canvas, iframe, svg')) return false;
    return true;
  }
  function avisaSeVazio() {
    if (vazio()) send('blank', { url: document.baseURI, title: document.title || '' });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', ready);
  } else { ready(); }
  window.addEventListener('load', ready);
})();
`;

// ---------------------------------------------------------------------------
// Página de erro (mostrada dentro do painel, no mesmo estilo do site)
// ---------------------------------------------------------------------------
function errorPage(message, url, auto) {
  const safeUrl = String(url || '').replace(/"/g, '&quot;');
  // Nas recusas (auto) o painel é avisado e substitui o separador atual pelo
  // endereço original. É a única porta que estes sites deixam aberta, e um
  // ecrã de erro parado não serve a ninguém.
  const aviso = auto
    ? '<script>(function(){try{parent.postMessage({__aw:true,type:"refused",url:' +
      JSON.stringify(String(url || '')).replace(/</g, '\\u003c') + '},"*");}catch(e){}})();<\/script>'
    : '';
  return `<!DOCTYPE html><html lang="pt"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Não foi possível abrir</title>
<style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;
background:#eef3f8;color:#172235;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif}
@media(prefers-color-scheme:dark){body{background:#162235;color:#f2f6fb}}
.b{max-width:420px;padding:32px;text-align:center}
h1{font-size:17px;font-weight:600;margin:0 0 10px}
p{font-size:13.5px;line-height:1.6;color:#5f6d7e;margin:0 0 20px;word-break:break-word}
a{display:inline-block;font-size:13px;padding:9px 16px;border:1px solid #b8c5d3;border-radius:6px;
color:inherit;text-decoration:none}
</style></head><body><div class="b">
<h1>Este site não abre dentro do painel</h1>
<p>${String(message || '').replace(/</g, '&lt;')}</p>
<a href="${safeUrl}">Abrir no browser</a>
</div>${aviso}</body></html>`;
}

// Um ecrã de recusa fala de si próprio («estamos a verificar se é uma
// pessoa») e não tem corpo: depois de tirar scripts, estilos e etiquetas
// sobram poucas palavras. É essa a diferença face a uma página boa que
// mencione Cloudflare, um bloqueio ou um captcha num artigo — essas têm
// texto, e não caem aqui. Por isso os marcadores são estruturais.
function textoVisivel(pagina) {
  return String(pagina || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function recusaDaPagina(texto, status) {
  const t = String(texto || '');
  const corpo = textoVisivel(t);
  const titulo = (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(t) || [])[1] || '';
  const desafio =
    /id="challenge-platform/i.test(t) ||
    /cf_browser_verification/i.test(t) ||
    /class="[^"]*cf-chl/i.test(t) ||
    /Enable JavaScript and cookies to continue/i.test(t) ||
    /^\s*(just a moment|attention required|checking your browser)\b/i.test(titulo);

  // Verificação automática à entrada: aquilo nunca é a página pedida, e
  // dentro do painel fica parada para sempre.
  if (desafio && corpo.length < 2000) {
    return 'O site bloqueia os pedidos que vêm daqui, com uma verificação automática à entrada.';
  }

  // Um erro com página própria (login, manutenção, aviso do site) deixa-se
  // passar: é o site a responder, e muitas vezes dá para entrar na mesma.
  // Só quando não há nada para mostrar é que a recusa precisa de nome.
  if (corpo.length >= 120) return null;
  if (status === 401 || status === 403) {
    return 'Este site pede uma sessão ou recusa o acesso a partir daqui.';
  }
  if (status === 429) {
    return 'O site está a limitar os pedidos de acesso.';
  }
  if (status === 503) {
    return 'O site está indisponível neste momento.';
  }
  return null;
}

// ---------------------------------------------------------------------------
// Tratamento do HTML: base href, remoção de bloqueios e injeção do script
// ---------------------------------------------------------------------------
function processHtml(html, finalUrl) {
  const $ = cheerio.load(html);

  // <base> nosso: faz com que imagens, CSS e links relativos continuem a
  // apontar para o site original (só o HTML passa pelo proxy; o resto é
  // carregado diretamente pelo browser, como sempre foi).
  $('base').remove();
  const head = $('head');
  // O shim tem de ser o PRIMEIRO script do documento: os sites lêem
  // localStorage e navigator.serviceWorker no arranque, antes de qualquer
  // código nosso.
  const shim = '<script>' + SANDBOX_SHIM + '<\/script>';
  if (head.length) {
    head.prepend('<base href="' + finalUrl.replace(/"/g, '&quot;') + '">');
    head.prepend('<meta charset="utf-8">');
    head.prepend(shim);
  } else {
    $.root().prepend('<head>' + shim + '<meta charset="utf-8"><base href="' + finalUrl.replace(/"/g, '&quot;') + '"></head>');
  }

  // CSP em <meta> também consegue proibir o enquadramento — fora.
  $('meta[http-equiv]').each(function () {
    const v = String($(this).attr('http-equiv') || '').toLowerCase();
    if (v === 'content-security-policy' || v === 'x-frame-options' || v === 'refresh') {
      $(this).remove();
    }
  });

  // Links com target="_blank" passam a abrir no painel (o script trata deles).
  $('a[target]').removeAttr('target');

  const body = $('body');
  const tag = '<script>' + INJECTED_SCRIPT + '<\/script>';
  if (body.length) body.append(tag);
  else $.root().append(tag);

  return $.html();
}

function charsetFrom(contentType, buf) {
  const m = /charset=["']?([\w-]+)/i.exec(contentType || '');
  if (m) return m[1].toLowerCase();
  const head = buf.slice(0, 2048).toString('latin1');
  const m2 = /charset=["']?([\w-]+)/i.exec(head);
  return m2 ? m2[1].toLowerCase() : 'utf-8';
}

function decode(buf, charset) {
  try {
    return new TextDecoder(charset).decode(buf);
  } catch (e) {
    return buf.toString('utf8');
  }
}

/**
 * Vai buscar uma página/ficheiro e devolve-o pronto a ser servido.
 *
 * @returns {Promise<{statusCode:number, headers:object, body:Buffer, isBinary:boolean}>}
 */
async function runProxy(rawUrl) {
  const baseHeaders = {
    // Sandbox: a página aberta não partilha a origem do Area Way, por isso
    // não lhe consegue tocar (nem ao localStorage, nem aos pedidos).
    // allow-scripts/forms/popups deixam o site funcionar normalmente.
    'Content-Security-Policy': 'sandbox allow-scripts allow-forms allow-popups allow-modals allow-presentation',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'public, max-age=120',
  };

  const html = (status, markup) => ({
    statusCode: status,
    headers: Object.assign({ 'Content-Type': 'text/html; charset=utf-8' }, baseHeaders),
    body: Buffer.from(markup, 'utf8'),
    isBinary: false,
  });

  const checked = validateUrl(rawUrl);
  if (checked.error) return html(400, errorPage(checked.error, rawUrl || ''));

  const target = checked.url.href;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  let resp;
  try {
    resp = await fetch(target, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': 'pt-PT,pt;q=0.9,en;q=0.8',
      },
    });
  } catch (err) {
    clearTimeout(timer);
    const msg = err && err.name === 'AbortError'
      ? 'O site demorou demasiado tempo a responder.'
      : 'Não foi possível contactar o site (' + String((err && err.message) || err) + ').';
    return html(200, errorPage(msg, target));
  }
  clearTimeout(timer);

  const finalUrl = resp.url || target;
  const contentType = resp.headers.get('content-type') || 'application/octet-stream';

  let buf;
  try {
    buf = Buffer.from(await resp.arrayBuffer());
  } catch (err) {
    return html(200, errorPage('A resposta do site não pôde ser lida.', finalUrl));
  }

  if (buf.length > MAX_BYTES) {
    return html(200, errorPage('Esta página é demasiado grande para abrir aqui.', finalUrl));
  }

  if (!resp.ok && !/text\/html/i.test(contentType)) {
    return html(200, errorPage('O site respondeu com o erro ' + resp.status + '.', finalUrl));
  }

  // HTML → tratado; tudo o resto (imagens, PDF, CSS...) passa tal e qual.
  if (/text\/html|application\/xhtml\+xml/i.test(contentType)) {
    const text = decode(buf, charsetFrom(contentType, buf));
    // Há sites que não é o sandbox que não deixa abrir — são eles próprios
    // que se recusam (Cloudflare à frente, «ative JavaScript e cookies»,
    // ecrã de erro). Emoldurar isso é pior do que dizê-lo: o painel fica com
    // uma página que não é a página. Aqui a recusa passa a ter nome.
    const recusa = recusaDaPagina(text, resp.status);
    if (recusa) return html(200, errorPage(recusa, finalUrl, true));
    let out;
    try {
      out = processHtml(text, finalUrl);
    } catch (err) {
      return html(200, errorPage('Esta página não pôde ser preparada para o painel.', finalUrl));
    }
    return html(200, out);
  }

  return {
    statusCode: 200,
    headers: Object.assign({ 'Content-Type': contentType }, baseHeaders),
    body: buf,
    isBinary: !/^text\/|json|javascript|xml|svg/i.test(contentType),
  };
}

module.exports = { runProxy, PROXY_PATH, errorPage };
