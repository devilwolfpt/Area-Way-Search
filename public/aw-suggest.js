/* aw-suggest.js — sugestões de pesquisa (autocomplete) + pesquisas recentes.
 *
 * Componente partilhado pelo index.html, aw-search.html e explorar.html.
 * Os estilos são injetados por este ficheiro (como o aw-browser.js faz),
 * por isso o aspeto é igual em todas as páginas, com ou sem shared.css.
 *
 * Uso:
 *   AwSuggest.attach({
 *     input:    <input da caixa de pesquisa>,
 *     dropdown: <div class="aw-sg"> — o contentor, escrito dentro do
 *               wrapper da caixa de pesquisa; ao abrir passa para o <body>
 *               e o wrapper só serve para lhe dar o lugar e a largura,
 *     geo:      { cc, mkt },          // opcional — regionaliza sugestões
 *     enabled:  function () {...},    // opcional — suspende sugestões quando false
 *     onSubmit: function (q) {...}    // escolher sugestão com clique/Enter
 *   });
 *
 * Comportamento:
 * - Sugestões reais do Bing via /.netlify/functions/suggest.
 * - O contentor vive no <body> com `position:fixed`: dentro da barra fica
 *   preso ao contexto de empilhamento dela e a barra de baixo, os widgets e o
 *   próprio `overflow` da página tapam-na ou cortam-na.
 * - Debounce de 120ms + AbortController: escrever depressa cancela o pedido
 *   anterior em vez de acumular uma fila de pedidos.
 * - Com a caixa vazia, mostra as pesquisas recentes (localStorage
 *   "aw-recent"), com botão para remover cada uma e "Limpar" todas.
 * - Teclado: ↓/↑ navegam, Enter escolhe, Esc fecha, Tab fecha.
 * - Enter sem sugestão ativa não é intercetado — deixa o formulário/página
 *   tratar da pesquisa com o texto atual.
 */
(function () {
  'use strict';

  var RECENT_KEY = 'aw-recent';
  var MAX_RECENT = 8;
  var MAX_SUGGEST = 8;
  var DEBOUNCE_MS = 120;

  var ICON_SEARCH = '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3" stroke-linecap="round"/></svg>';
  var ICON_CLOCK = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  var CSS = [
    '.aw-sg{position:fixed;left:0;top:0;z-index:9990;display:none;',
    'background:var(--bg-elevated,#111217);border:1px solid var(--border,#222);',
    'border-radius:14px;padding:6px;box-shadow:0 26px 60px -22px rgba(0,0,0,.6);overflow:auto}',
    '.aw-sg-show{display:block;animation:aw-sg-in .14s ease-out}',
    '@keyframes aw-sg-in{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}',
    '.aw-sg-head{display:flex;align-items:center;justify-content:space-between;padding:7px 12px 5px;',
    'font-size:10.5px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--text-tertiary,#5a5b63)}',
    '.aw-sg-clear{background:none;border:none;color:var(--plasma-1,#3aa4ff);font-size:11px;font-weight:600;',
    'letter-spacing:.02em;cursor:pointer;padding:2px 8px;border-radius:6px;font-family:inherit;text-transform:none}',
    '.aw-sg-clear:hover{background:var(--bg-hover,rgba(255,255,255,.08))}',
    '.aw-sg-item{display:flex;align-items:center;gap:11px;padding:10px 12px;border-radius:9px;cursor:pointer;',
    'font-size:14px;color:var(--text,#f2f2f4);letter-spacing:-.01em}',
    '.aw-sg-item:hover,.aw-sg-item.aw-sg-active{background:var(--bg-hover,rgba(255,255,255,.08))}',
    '.aw-sg-ic{width:16px;height:16px;flex-shrink:0;display:flex;color:var(--text-tertiary,#5a5b63)}',
    '.aw-sg-ic svg{width:16px;height:16px;stroke:currentColor;fill:none;stroke-width:1.7}',
    '.aw-sg-text{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.aw-sg-text b{font-weight:700;color:var(--plasma-1,#3aa4ff)}',
    '.aw-sg-x{width:26px;height:26px;flex-shrink:0;border:none;background:transparent;color:var(--text-tertiary,#5a5b63);',
    'font-size:16px;line-height:1;cursor:pointer;border-radius:7px;opacity:0;transition:opacity .12s,background .12s;font-family:inherit}',
    '.aw-sg-item:hover .aw-sg-x,.aw-sg-item.aw-sg-active .aw-sg-x{opacity:1}',
    '.aw-sg-x:hover{background:var(--bg-input,rgba(255,255,255,.1));color:var(--text,#fff)}',
    '@media(prefers-reduced-motion:reduce){.aw-sg-show{animation:none}}',
    // Sem rato não há :hover — o botão de apagar uma pesquisa aparecia só
    // quando o dedo já ia em cima. No toque está sempre visível e a linha tem
    // a altura que o polegar pede.
    '@media(pointer:coarse){.aw-sg-item{min-height:46px;padding:12px 10px;font-size:15px}',
    '.aw-sg-x{opacity:1;width:36px;height:36px;font-size:18px}.aw-sg-clear{padding:8px 12px}}'
  ].join('');

  function injectStyle() {
    if (document.getElementById('aw-sg-style')) return;
    var style = document.createElement('style');
    style.id = 'aw-sg-style';
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  function escapeHtml(str) {
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // ---------- Pesquisas recentes ----------
  function getRecent() {
    try {
      var raw = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      if (!Array.isArray(raw)) return [];
      return raw.filter(function (s) { return typeof s === 'string' && s.trim(); }).slice(0, MAX_RECENT);
    } catch (e) {
      return [];
    }
  }

  function saveRecent(list) {
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, MAX_RECENT))); } catch (e) {}
  }

  function remember(q) {
    q = String(q || '').trim();
    if (!q) return;
    saveRecent([q].concat(getRecent().filter(function (s) { return s.toLowerCase() !== q.toLowerCase(); })));
  }

  function removeRecent(q) {
    saveRecent(getRecent().filter(function (s) { return s !== q; }));
  }

  function clearRecent() {
    saveRecent([]);
  }

  // Destaca a parte do texto que já foi escrita — o que o utilizador
  // reconhece à primeira vista é a diferença entre o que escreveu e o que
  // o Bing sugere a seguir.
  function highlight(text, q) {
    var i = text.toLowerCase().indexOf(q.toLowerCase());
    if (i < 0) return escapeHtml(text);
    return escapeHtml(text.slice(0, i)) +
      '<b>' + escapeHtml(text.slice(i, i + q.length)) + '</b>' +
      escapeHtml(text.slice(i + q.length));
  }

  // ---------- Ligação a uma caixa de pesquisa ----------
  function attach(opts) {
    injectStyle();

    var input = opts.input;
    var dd = opts.dropdown;
    var mkt = (opts.geo && (opts.geo.mkt || opts.geo.cc)) || '';
    var items = [];   // [{ text, type: 'recent'|'suggest', q? }]
    var active = -1;
    var mode = 'recent';
    var timer = null;
    var seq = 0;
    var ctrl = null;
    function enabled() {
      return typeof opts.enabled !== 'function' || opts.enabled();
    }

    input.setAttribute('autocomplete', 'off');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    dd.setAttribute('role', 'listbox');

    // O contentor é escrito dentro da barra, mas a barra é um contexto de
    // empilhamento: fica preso às camadas dela e ao `overflow` da página.
    // Vai para o <body> e enquanto estiver aberto segue a barra, que é quem
    // lhe dá o lugar e a largura.
    var anchor = dd.parentElement;
    if (anchor && dd.parentNode !== document.body) document.body.appendChild(dd);

    // Com `html{zoom}` (a escala das Definições) os rectos vêm em px visuais e
    // as propriedades em px de layout. Dividir por K é o que põe as duas
    // coisas à mesma escala; sem zoom, K é 1.
    function escala(el) {
      var largura = el && el.offsetWidth;
      if (!largura) return 1;
      var medida = el.getBoundingClientRect().width;
      return medida > 0 ? medida / largura : 1;
    }

    function posicionar() {
      if (!anchor) return;
      var a = anchor.getBoundingClientRect();
      var K = escala(anchor) || 1;
      var margem = 8;
      var folga = 10;
      var alto = window.innerHeight / K;
      var embaixo = alto - a.bottom / K - folga - margem;
      var emcima = a.top / K - folga - margem;
      var layout = 'desktop';
      var side = 'left';
      try {
        layout = localStorage.getItem('aw-popup-layout') === 'mobile' ? 'mobile' : 'desktop';
        side = localStorage.getItem('aw-suggestions-side') === 'right' ? 'right' : 'left';
      } catch (error) {}
      if (layout === 'mobile' && window.innerWidth <= 860) {
        dd.style.left = '12px';
        dd.style.right = '12px';
        dd.style.width = 'auto';
        dd.style.top = 'auto';
        dd.style.bottom = '82px';
        dd.style.maxHeight = 'min(32vh, 260px)';
        dd.style.transform = 'none';
        return;
      }
      if (window.innerWidth > 860) {
        var width = Math.min(420, window.innerWidth - margem * 2);
        dd.style.width = width + 'px';
        dd.style.top = (a.bottom / K + folga) + 'px';
        dd.style.bottom = 'auto';
        dd.style.maxHeight = 'min(360px,42vh)';
        if (side === 'right') {
          dd.style.left = Math.max(margem, Math.min(window.innerWidth / K - width - margem, a.right / K - width)) + 'px';
          dd.style.right = 'auto';
          dd.style.transform = 'none';
        } else {
          dd.style.right = 'auto';
          dd.style.left = Math.max(margem, a.left / K) + 'px';
          dd.style.transform = 'none';
        }
        return;
      }
      dd.style.left = Math.max(margem, a.left / K) + 'px';
      dd.style.width = Math.min(anchor.offsetWidth, window.innerWidth / K - margem * 2) + 'px';
      dd.style.right = 'auto';
      dd.style.transform = 'none';
      // Caixa colada ao pé do ecrã: vira para cima, que é para as sugestões
      // não ficarem reduzidas a uma tira de dois pixels.
      if (embaixo < 160 && emcima > embaixo) {
        dd.style.top = 'auto';
        dd.style.bottom = (alto - a.top / K + folga) + 'px';
        dd.style.maxHeight = emcima + 'px';
      } else {
        dd.style.top = (a.bottom / K + folga) + 'px';
        dd.style.bottom = 'auto';
        dd.style.maxHeight = embaixo + 'px';
      }
    }

    function seguir() {
      if (isOpen()) posicionar();
    }
    window.addEventListener('scroll', seguir, true);
    window.addEventListener('resize', seguir);

    function open() {
      if (!enabled()) { close(); return; }
      posicionar();
      dd.classList.add('aw-sg-show');
      input.setAttribute('aria-expanded', 'true');
    }

    function close() {
      clearTimeout(timer);
      timer = null;
      if (ctrl) {
        ctrl.abort();
        ctrl = null;
      }
      seq++;
      dd.classList.remove('aw-sg-show');
      input.setAttribute('aria-expanded', 'false');
      active = -1;
    }

    function isOpen() {
      return dd.classList.contains('aw-sg-show');
    }

    function render() {
      if (!enabled()) { close(); return; }
      if (!items.length) { close(); return; }
      var html = '';
      if (mode === 'recent') {
        html += '<div class="aw-sg-head"><span>Pesquisas recentes</span>' +
          '<button type="button" class="aw-sg-clear" data-rm-all>Limpar</button></div>';
      }
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        html += '<div class="aw-sg-item' + (i === active ? ' aw-sg-active' : '') + '" data-i="' + i + '" role="option">' +
          '<span class="aw-sg-ic">' + (it.type === 'recent' ? ICON_CLOCK : ICON_SEARCH) + '</span>' +
          '<span class="aw-sg-text">' + (it.type === 'recent' ? escapeHtml(it.text) : highlight(it.text, it.q)) + '</span>' +
          (it.type === 'recent' ? '<button type="button" class="aw-sg-x" data-rm="' + i + '" title="Remover">&times;</button>' : '') +
          '</div>';
      }
      dd.innerHTML = html;
      open();
    }

    function showRecent() {
      if (!enabled()) { close(); return; }
      mode = 'recent';
      items = getRecent().map(function (t) { return { text: t, type: 'recent' }; });
      active = -1;
      render();
    }

    function fetchSuggest(q) {
      if (!enabled()) { close(); return; }
      var mySeq = ++seq;
      if (ctrl) ctrl.abort();
      ctrl = new AbortController();
      var url = '/.netlify/functions/suggest?q=' + encodeURIComponent(q) +
        (mkt ? '&mkt=' + encodeURIComponent(mkt) : '');
      fetch(url, { signal: ctrl.signal })
        .then(function (r) { return r.json(); })
        .then(function (data) {
          if (mySeq !== seq) return; // resposta de um texto que já não é o atual
          if (!enabled()) { close(); return; }
          var lq = q.toLowerCase();
          var list = (data && data.suggestions) || [];
          items = list
            .filter(function (s) { return String(s).toLowerCase() !== lq; })
            .slice(0, MAX_SUGGEST)
            .map(function (s) { return { text: s, type: 'suggest', q: q }; });
          active = -1;
          mode = 'suggest';
          render();
        })
        .catch(function () {});
    }

    function choose(text) {
      if (!enabled()) { close(); return; }
      text = String(text || '').trim();
      if (!text) return;
      remember(text);
      input.value = text;
      close();
      if (opts.onSubmit) opts.onSubmit(text);
    }

    function moveActive(dir) {
      if (!items.length) return;
      active += dir;
      if (active < 0) active = items.length - 1;
      if (active >= items.length) active = 0;
      render();
      var el = dd.querySelector('.aw-sg-active');
      if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
    }

    input.addEventListener('input', function () {
      if (!enabled()) { close(); return; }
      var v = input.value.trim();
      if (!v) { showRecent(); return; }
      clearTimeout(timer);
      timer = setTimeout(function () { fetchSuggest(v); }, DEBOUNCE_MS);
    });

    input.addEventListener('focus', function () {
      if (!enabled()) { close(); return; }
      if (!input.value.trim()) showRecent();
    });

    input.addEventListener('blur', function () {
      close();
    });

    input.addEventListener('keydown', function (e) {
      if (!enabled()) { close(); return; }
      if (e.key === 'ArrowDown') {
        if (!isOpen() && input.value.trim()) { fetchSuggest(input.value.trim()); return; }
        e.preventDefault();
        moveActive(1);
      } else if (e.key === 'ArrowUp') {
        if (isOpen()) { e.preventDefault(); moveActive(-1); }
      } else if (e.key === 'Enter') {
        if (isOpen() && active >= 0 && items[active]) {
          e.preventDefault();
          // stopImmediatePropagation (e não stopPropagation) porque o handler
          // da própria caixa (formulário/página) está registado no mesmo
          // elemento e só assim não dispara uma segunda pesquisa.
          e.stopImmediatePropagation();
          choose(items[active].text);
        } else if (isOpen()) {
          close(); // Enter com texto atual: deixa a página tratar do pedido
        }
      } else if (e.key === 'Escape') {
        if (isOpen()) { close(); e.stopPropagation(); }
      } else if (e.key === 'Tab') {
        close();
      }
    });

    // mousedown (e não click) para agir antes do blur fechar a lista;
    // preventDefault mantém o foco na caixa de pesquisa.
    dd.addEventListener('mousedown', function (e) {
      var rmBtn = e.target.closest ? e.target.closest('[data-rm]') : null;
      if (rmBtn) {
        e.preventDefault();
        var it = items[parseInt(rmBtn.getAttribute('data-rm'), 10)];
        if (it) { removeRecent(it.text); showRecent(); }
        return;
      }
      if (e.target.closest && e.target.closest('[data-rm-all]')) {
        e.preventDefault();
        clearRecent();
        close();
        return;
      }
      var item = e.target.closest ? e.target.closest('.aw-sg-item') : null;
      if (item) {
        e.preventDefault();
        var chosen = items[parseInt(item.getAttribute('data-i'), 10)];
        if (chosen) choose(chosen.text);
      }
    });

    return { close: close, openRecent: showRecent, remember: remember };
  }

  window.AwSuggest = {
    attach: attach,
    remember: remember,
    getRecent: getRecent,
    removeRecent: removeRecent,
    clearRecent: clearRecent,
    MAX_RECENT: MAX_RECENT,
  };
})();
