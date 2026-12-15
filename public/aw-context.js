/* aw-context.js — menu de contexto do Area Way, ao jeito do Chrome
 *
 * Botão direito em qualquer lado do site abre um menu nosso (não o do
 * browser), com itens a depender do que está por baixo do cursor:
 *
 *   resultado/ligação → Abrir · Abrir num separador novo · Copiar ▸ · Guardar · Partilhar
 *   imagem            → Abrir imagem · Abrir página · Copiar ▸ · Guardar imagem como…
 *   texto selecionado → Pesquisar ▸ (Tudo/Imagens/Notícias/Vídeos) · Copiar
 *   página            → Voltar · Avançar · Recarregar · Guardar como… · Imprimir
 *
 * O aspeto segue o painel de informação da página do Chrome: cartão
 * azul-índigo onde cada linha é uma pílula mais clara que o fundo, cabeçalho
 * com ícone do site + domínio + caminho, barra de ações rápidas num único
 * recipiente, rótulos a negrito, atalho à direita (só quando o atalho é mesmo
 * aquele) e triângulo cheio ▸ a marcar os submenus.
 *
 * As ligações abrem no separador atual; «Abrir num separador novo» é uma
 * escolha explícita do menu.
 *
 * API: AwContext.open(x, y, itens, meta) · close() · notify(txt) · copy(txt)
 *      AwContext.linkItems({url,title}) · imageItems({img,page,title})
 *      pageItems() · metaFor(url) · saveBinary(src,nome)
 *
 * Carregar depois de aw-browser.js e aw-tabs.js (usa-os se existirem, mas
 * não depende deles).
 */
(function () {
  'use strict';

  var PROXY = '/.netlify/functions/proxy';

  var el = { toast: null };
  var toastTimer = null;
  var stack = [];      // níveis abertos: {m, items, bar, active} — o último é o submenu
  var globals = null;  // ouvintes do menu raiz (fechar, teclado)

  // ---------------------------------------------------------------------
  // Estilos — à letra na referência do painel de informação do Chrome:
  // cartão azul-índigo onde cada linha é uma pílula mais clara que o fundo,
  // separadas por ar (por isso não há riscos separadores), ícones de traço
  // fino sem círculos coloridos, triângulo cheio a marcar os submenus, e uma
  // barra de ações rápidas num único recipiente com os botões espraizados.
  //
  // Os tokens são do menu (--ctx-*) e não do design system: o painel vive por
  // cima da página e tem de se ler como objeto à parte.
  // ---------------------------------------------------------------------
  var CSS = [
    // As cores do cartão vivem na raiz, e não só como reserva dentro do menu:
    // é daí que o editor da pré-visualização as reconhece quando se carrega em
    // cima delas. Sem isto não haveria como as pintar — haveria uma escolha
    // guardada que nenhuma peça da página conseguia mostrar.
    ':root{--aw-ctx-bg:#262b45;--aw-ctx-row:#313752;--aw-ctx-row-hi:#3d4463;--aw-ctx-fg:#f5f6fa}',
    '[data-theme=light]{--aw-ctx-bg:#fff;--aw-ctx-row:#f1f2f7;--aw-ctx-row-hi:#e4e6f0;--aw-ctx-fg:#0a0a0d}',
    '.awctx{--ctx-bg:var(--aw-ctx-bg);--ctx-row:var(--aw-ctx-row);',
    '--ctx-row-hi:var(--aw-ctx-row-hi);--ctx-fg:var(--aw-ctx-fg);',
    '--ctx-ic:#c9cfe6;--ctx-mut:#9aa2c0;position:fixed;z-index:11000;',
    'min-width:min(320px,calc(var(--aw-vw,100vw) - 16px));max-width:min(400px,calc(var(--aw-vw,100vw) - 16px));',
    'max-height:calc(var(--aw-vh,100vh) - 16px);overflow-y:auto;',
    'padding:10px;background:var(--ctx-bg);border-radius:16px;',
    'box-shadow:0 28px 60px -22px rgba(0,0,0,.8),0 0 0 1px rgba(0,0,0,.25);',
    'font-family:var(--font,system-ui);color:var(--ctx-fg);user-select:none;animation:awctx-in .09s ease-out}',
    '[data-theme=light] .awctx{--ctx-ic:#4d4f60;--ctx-mut:#6b6d80;box-shadow:0 18px 44px -20px rgba(10,10,13,.38),0 0 0 1px rgba(10,10,13,.08)}',
    '.awctx-sub{margin-left:8px;min-width:250px;width:max-content;max-width:min(430px,calc(var(--aw-vw,100vw) - 16px))}',
    // o recanto onde a barra de ícones vive: é ali mesmo que ela se troca
    // pela coluna de opções com legenda, sem popup novo nem salto do cartão
    '.awctx-slot{display:block}',
    '.awctx-rows{display:block}',
    '.awctx-open>.awctx-bar,.awctx-open>.awctx-rows{display:none}',
    // `.awctx.awctx-x` (e não só `.awctx-x`) para ganhar ao override do tema
    // claro, que senão deixava aqui o fundo e o contorno do cartão
    '.awctx.awctx-x{position:static;min-width:0;max-width:none;padding:0;max-height:none;overflow:visible;',
    'background:none;box-shadow:none;animation:none;border-radius:0}',
    '@keyframes awctx-in{from{opacity:0;transform:scale(.97)}to{opacity:1;transform:none}}',
    '@media(prefers-reduced-motion:reduce){.awctx{animation:none}}',
    // cabeçalho
    '.awctx-head{display:flex;align-items:center;gap:14px;padding:6px 8px 14px}',
    '.awctx-hic{position:relative;width:42px;height:42px;flex-shrink:0;border-radius:12px;',
    'background:var(--ctx-row);overflow:hidden}',
    '.awctx-hic img{position:absolute;inset:7px;width:28px;height:28px;object-fit:contain}',
    '.awctx-hic-letter{display:flex;align-items:center;justify-content:center;width:100%;height:100%;',
    'font-family:var(--font-display,sans-serif);font-size:18px;font-weight:600;color:var(--ctx-ic)}',
    '.awctx-ht{min-width:0;display:flex;flex-direction:column;gap:3px}',
    '.awctx-ht strong{font-size:17px;font-weight:600;letter-spacing:-.02em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.awctx-ht span{font-family:var(--mono,ui-monospace);font-size:11.5px;color:var(--ctx-mut);',
    'overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    // barra de ações rápidas — em grelha de colunas iguais, para que 3 ou 8
    // botões preencham sempre o recipiente do mesmo jeito.
    '.awctx-bar{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;padding:5px 6px;margin-bottom:8px;',
    'background:var(--ctx-row);border-radius:12px}',
    '.awctx-b{position:relative;width:100%;height:32px;display:flex;align-items:center;',
    'justify-content:center;border:0;padding:0;border-radius:9px;cursor:pointer;outline:none;',
    'background:none;color:var(--ctx-ic);font:inherit}',
    '.awctx-b svg{width:20px;height:20px;stroke:currentColor;fill:none;stroke-width:1.6;',
    'stroke-linecap:round;stroke-linejoin:round;display:block}',
    '.awctx-b:hover:not(.awctx-b-off),.awctx-b.awctx-b-on{background:var(--ctx-row-hi);color:var(--ctx-fg)}',
    '.awctx-b-off{opacity:.3;cursor:default}',
    // ponto no canto: este botão não faz uma coisa, abre escolhas
    '.awctx-b-has::before{content:"";position:absolute;right:6px;bottom:6px;width:4px;height:4px;',
    'border-radius:50%;background:var(--ctx-mut)}',
    // bolha com o nome da ação, como na referência
    '.awctx-b::after{content:attr(data-tip);position:absolute;top:calc(100% + 7px);left:50%;',
    'transform:translateX(-50%) scale(.94);padding:5px 10px;border-radius:8px;white-space:nowrap;',
    'font-size:11.5px;font-weight:500;background:#3a4160;color:#f5f6fa;',
    'box-shadow:0 12px 26px -12px rgba(0,0,0,.65);',
    'opacity:0;pointer-events:none;transition:opacity .1s,transform .1s;z-index:1}',
    '[data-theme=light] .awctx-b::after{background:#2a2f45;color:#fff}',
    '.awctx-b:hover::after{opacity:1;transform:translateX(-50%) scale(1)}',
    // linhas — cada uma é uma pílula; a folga entre elas faz o papel dos
    // separadores, por isso um .awctx-sep não desenha nada.
    '.awctx-item{display:flex;align-items:center;gap:14px;padding:0 12px;height:46px;margin-bottom:8px;',
    'border-radius:12px;background:var(--ctx-row);font-size:15px;font-weight:600;line-height:1.25;',
    'cursor:pointer;outline:none}',
    '.awctx-item:last-child{margin-bottom:0}',
    '.awctx-ic{width:22px;height:22px;flex-shrink:0;display:flex;align-items:center;justify-content:center;',
    'color:var(--ctx-ic)}',
    '.awctx-ic svg{width:21px;height:21px;stroke:currentColor;fill:none;stroke-width:1.6;',
    'stroke-linecap:round;stroke-linejoin:round;display:block}',
    '.awctx-lb{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    // linha de facto medida: rótulo em cima, valor em mono por baixo. Numa
    // só linha o valor espremiam o rótulo e o texto saltava do cartão.
    '.awctx-kv{height:auto;padding:9px 12px;align-items:flex-start}',
    '.awctx-kv>.awctx-ic{margin-top:1px}',
    '.awctx-kw{min-width:0;display:flex;flex-direction:column;gap:4px;flex:1}',
    '.awctx-val{font-family:var(--mono,ui-monospace);font-size:12px;font-weight:500;',
    'color:var(--ctx-mut);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.awctx-kv:hover:not(.awctx-off) .awctx-val,.awctx-kv.awctx-on .awctx-val{color:var(--ctx-fg)}',
    '.awctx-key{font-family:var(--mono,ui-monospace);font-size:12.5px;font-weight:500;color:var(--ctx-mut);flex-shrink:0}',
    '.awctx-arw{width:14px;flex-shrink:0;display:flex;align-items:center;color:var(--ctx-mut)}',
    '.awctx-arw svg{width:13px;height:13px;fill:currentColor;stroke:none;display:block}',
    '.awctx-item:hover:not(.awctx-off),.awctx-item.awctx-on{background:var(--ctx-row-hi);color:var(--ctx-fg)}',
    '.awctx-off{opacity:.38;cursor:default}',
    '.awctx-sep{height:0;margin:0}',
    // aviso curto
    '.awctx-toast{position:fixed;left:50%;bottom:34px;transform:translateX(-50%);z-index:11500;',
    'padding:9px 16px;border-radius:999px;font-size:12.5px;',
    'background:#262b45;color:#f5f6fa;border:1px solid rgba(255,255,255,.1);',
    'box-shadow:0 14px 30px -14px rgba(0,0,0,.7);pointer-events:none;animation:awctx-in .12s ease-out}',
    '[data-theme=light] .awctx-toast{background:#fff;color:#0a0a0d;border-color:rgba(10,10,13,.1);',
    'box-shadow:0 12px 26px -14px rgba(10,10,13,.3)}'
  ].join('');

  var ICON = {
    open: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5"/></svg>',
    tab: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/><path d="M8 14h8"/></svg>',
    copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 5H6a2 2 0 00-2 2v9"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>',
    save: '<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4V3z"/></svg>',
    saved: '<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4V3z" fill="currentColor" stroke="none"/></svg>',
    disk: '<svg viewBox="0 0 24 24"><path d="M12 3v12"/><path d="M7 11l5 5 5-5"/><path d="M4 20h16"/></svg>',
    back: '<svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>',
    fwd: '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
    reload: '<svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 11-2.6-6.4"/><path d="M21 3v6h-6"/></svg>',
    print: '<svg viewBox="0 0 24 24"><path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 17h10v4H7z"/></svg>',
    img: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 18l5-5 4 4 3-3 4 4"/></svg>',
    share: '<svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="M8.4 10.8l7.2-4.2M8.4 13.2l7.2 4.2"/></svg>',
    news: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 9h6M7 13h10M7 16h8"/></svg>',
    video: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 11l5-3v8l-5-3z"/></svg>',
    web: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a15 15 0 010 18a15 15 0 010-18z"/></svg>',
    cookie: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="9.4" cy="10" r=".9"/><circle cx="14" cy="8.6" r=".9"/><circle cx="13.4" cy="14.6" r=".9"/><circle cx="8.8" cy="14.2" r=".9"/></svg>',
    lock: '<svg viewBox="0 0 24 24"><rect x="4.5" y="10" width="15" height="10" rx="2"/><path d="M8 10V7a4 4 0 018 0v3"/></svg>',
    wifi: '<svg viewBox="0 0 24 24"><path d="M2.6 9.2a15 15 0 0118.8 0"/><path d="M6 12.8a10 10 0 0112 0"/><path d="M9.4 16.3a5 5 0 015.2 0"/><path d="M12 19.6h.01"/></svg>',
    eye: '<svg viewBox="0 0 24 24"><path d="M2.5 12S6 6.4 12 6.4 21.5 12 21.5 12 18 17.6 12 17.6 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.6"/></svg>',
    arrow: '<svg viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z"/></svg>',
    pencil: '<svg viewBox="0 0 24 24"><path d="M4 20h4l10-10-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>',
    blank: '<svg viewBox="0 0 24 24"></svg>'
  };

  function ensureCss() {
    if (document.getElementById('awctx-style')) return;
    var s = document.createElement('style');
    s.id = 'awctx-style';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  // ---------------------------------------------------------------------
  // Menu — níveis empilhados: o menu raiz e, por cima dele, um submenu por
  // vez (como os "Cookies and other data ▸" da referência).
  // ---------------------------------------------------------------------
  function top() { return stack[stack.length - 1] || null; }

  function close() {
    if (window.AwWidgets) window.AwWidgets.esconder();
    while (stack.length) {
      var lv = stack.pop();
      clearDwell(lv);
      if (lv.revert) { clearTimeout(lv.revert); lv.revert = null; }
      lv.expandLv = null;
      lv.m.remove();
    }
    unbindGlobals();
  }

  function closeSub() {
    if (stack.length > 1) {
      top().m.remove();
      stack.pop();
      // Voltar ao cartão raiz é também voltar ao pop-up paralelo.
      if (stack.length === 1 && window.AwWidgets) window.AwWidgets.juntoDe(stack[0].m, stack[0].meta || {});
    }
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(v, Math.max(lo, hi)));
  }

  function rowHtml(it, i) {
    if (it.sep) return '<div class="awctx-sep"></div>';
    var off = it.disabled ? ' awctx-off' : '';
    var dis = it.disabled ? ' aria-disabled="true"' : '';
    var ic = '<span class="awctx-ic">' + (ICON[it.icon] || ICON.blank) + '</span>';
    // Uma linha com valor medido vai em dois registos: o rótulo e, por baixo,
    // o valor em mono com o texto todo no `title`. É o que deixa um endereço
    // de pedido caber no cartão sem empurrar o resto para fora.
    if (it.val) {
      return '<div class="awctx-item awctx-kv' + off + '" role="menuitem" tabindex="-1"' + dis +
        ' data-i="' + i + '">' + ic +
        '<span class="awctx-kw"><span class="awctx-lb">' + esc(it.label) + '</span>' +
        '<span class="awctx-val" title="' + esc(it.val) + '">' + esc(it.val) + '</span></span></div>';
    }
    return '<div class="awctx-item' + off + '" role="menuitem" tabindex="-1"' + dis +
      ' data-i="' + i + '">' + ic +
      '<span class="awctx-lb">' + esc(it.label) + '</span>' +
      (it.key ? '<span class="awctx-key">' + esc(it.key) + '</span>' : '') +
      (it.sub ? '<span class="awctx-arw">' + ICON.arrow + '</span>' : '') +
      '</div>';
  }

  // Barra de ações: tudo o que é gesto fica aqui, sem legenda — o nome vai na
  // bolha ao passar por cima, e quem parar o rato sobre um botão troca a barra
  // pela coluna de opções com legenda no mesmo lugar. Um botão que abre
  // escolhas (Copiar ▸) leva um ponto no canto.
  function barOf(list) {
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      if (it.sep || !it.label) continue;
      out.push({ icon: it.icon, label: it.label, key: it.key, run: it.run, sub: it.sub, disabled: !!it.disabled });
    }
    return out;
  }

  function barHtml(bar) {
    if (!bar.length) return '';
    return '<div class="awctx-bar">' + bar.map(function (b, i) {
      return '<button type="button" class="awctx-b' + (b.disabled ? ' awctx-b-off' : '') +
        (b.sub ? ' awctx-b-has' : '') + '" data-b="' + i + '" data-tip="' + esc(b.label) +
        '" tabindex="-1"' + (b.disabled ? ' disabled' : '') + '>' + (ICON[b.icon] || ICON.blank) + '</button>';
    }).join('') + '</div>';
  }

  // Cabeçalho à semelhança da referência: ícone do site, nome a negrito e
  // uma linha secundária com o caminho real (nada de inventar estado).
  function headHtml(meta) {
    if (!meta || (!meta.title && !meta.sub)) return '';
    var letter = esc((meta.title || meta.sub || '?').charAt(0).toUpperCase());
    var img = meta.icon ? '<img src="' + esc(meta.icon) + '" alt="" onerror="this.remove()">' : '';
    return '<div class="awctx-head">' +
      '<span class="awctx-hic"><span class="awctx-hic-letter">' + letter + '</span>' + img + '</span>' +
      '<span class="awctx-ht"><strong>' + esc(meta.title || '') + '</strong>' +
      (meta.sub ? '<span>' + esc(meta.sub) + '</span>' : '') + '</span></div>';
  }

  // `list` é a lista de ações do contexto: no menu raiz vai toda para a barra
  // de ícones. Parar o rato em cima de um ícone substitui a barra, no mesmo
  // lugar do cartão, pela coluna de opções com legenda (modo `inplace`). As
  // linhas por baixo são as quatro de informação (como na referência). Nos
  // submenus flutuantes, `list` são as linhas do próprio submenu.
  function build(list, meta, x, y, mode, host) {
    var isSub = mode !== false;
    var bar = isSub ? [] : barOf(list);
    var items = (isSub ? list : infoRows(meta)).filter(function (it) { return it.sep || it.label; });
    if (!items.length && !bar.length) return null;
    var m = document.createElement('div');
    m.className = 'awctx' + (mode === 'sub' ? ' awctx-sub' : mode === 'inplace' ? ' awctx-x' : '');
    m.setAttribute('role', 'menu');
    m.innerHTML = isSub
      ? items.map(rowHtml).join('')
      // um único recanto no cartão: ou leva a barra de ícones + as quatro
      // linhas de informação, ou leva a coluna de opções com legenda
      : headHtml(meta) + '<div class="awctx-slot">' + barHtml(bar) +
        '<div class="awctx-rows">' + items.map(rowHtml).join('') + '</div></div>';
    (host || document.body).appendChild(m);
    var lv = {
      m: m, items: items, bar: bar, active: -1, barActive: null, subFor: null,
      dwell: null, revert: null, expandLv: null, expandFor: null,
      meta: meta || null,
      x0: x, y0: y, mode: mode
    };
    if (mode !== 'inplace') place(lv, x, y, mode);
    wire(lv);
    stack.push(lv);
    var first = items.findIndex(function (it) { return !it.sep && !it.disabled; });
    if (first >= 0) setActive(lv, first);
    return lv;
  }

  // O cartão volta a ajustar-se ao sítio depois de a barra crescer ou encolher.
  function rePlace(lv) {
    if (lv.mode === 'inplace') return;
    place(lv, lv.x0, lv.y0, lv.mode);
    // O cartão mudou de tamanho: o paralelo encosta-se outra vez a ele.
    if (window.AwWidgets && stack.length && stack[0] === lv) popups(lv);
  }

  // Nunca fora do ecrã: abaixo do cursor, invertendo para cima quando não
  // couber. Os submenus das linhas de informação abrem para a direita (ou para
  // a esquerda, se lá não couber); as opções de um ícone não precisam de
  // posição própria — trocam a barra no sítio dela.
  function place(lv, xp, yp, mode) {
    // O vidro em píxeis de layout: com a escala das Definições, as coordenadas
    // do rato e o tamanho da janela chegam em píxeis de janela.
    var v = window.AwConfig ? window.AwConfig.vidro() : { w: window.innerWidth, h: window.innerHeight, z: 1 };
    var x = xp / v.z, y = yp / v.z;
    // `offsetWidth`/`offsetHeight` e não o retângulo desenhado: o cartão entra
    // com um leve `scale(.97)` e essa escala encolhia a medição ~10 px, o que
    // chegava para o empurrar para fora da borda direita num ecrã de 390 px.
    var r = { width: lv.m.offsetWidth, height: lv.m.offsetHeight };
    var left;
    if (mode === 'sub') {
      left = x + r.width + 8 > v.w - 8 ? x - r.width - 8 : x;
    } else {
      left = Math.min(x, v.w - r.width - 8);
    }
    var top = y + r.height > v.h - 8 ? y - r.height : y;
    lv.m.style.left = clamp(left, 8, Math.max(8, v.w - r.width - 8)) + 'px';
    lv.m.style.top = clamp(top, 8, Math.max(8, v.h - r.height - 8)) + 'px';
  }

  // O cartão expandido em `inplace` vive dentro do cartão pai: os eventos dele
  // sobem até aqui, por isso cada nível só trata dos que são seus.
  function mine(e, lv) {
    var c = e.target && e.target.closest ? e.target.closest('.awctx') : null;
    return c === lv.m;
  }

  function wire(lv) {
    lv.m.addEventListener('click', function (e) {
      if (!mine(e, lv)) return;
      var b = e.target.closest ? e.target.closest('.awctx-b') : null;
      if (b) {
        var i = +b.getAttribute('data-b');
        var act = lv.bar[i];
        if (!act || act.disabled) return;
        // Clicar num ícone faz o mesmo que parar sobre ele: os ícones somem e
        // aparece a coluna de todas as opções com legenda.
        if (isExpanded(lv)) { collapseExpand(lv); return; }
        expandBar(lv);
        return;
      }
      var row = e.target.closest ? e.target.closest('.awctx-item') : null;
      if (!row) return;
      activate(lv, +row.getAttribute('data-i'));
    });
    lv.m.addEventListener('mousemove', function (e) {
      if (!mine(e, lv)) return;
      if (lv.revert) { clearTimeout(lv.revert); lv.revert = null; }
      var b = e.target.closest ? e.target.closest('.awctx-b') : null;
      if (b) { startDwell(lv); return; }
      clearDwell(lv);
      var row = e.target.closest ? e.target.closest('.awctx-item') : null;
      if (!row) return;
      if (lv.expandLv) { lv.revert = null; return; }
      var i = +row.getAttribute('data-i');
      if (lv.active === i) {
        // Já está em cima deste item: só abre o submenu uma vez.
        if (lv.items[i].sub && lv.subFor !== i) openSub(lv, i);
        return;
      }
      setActive(lv, i);
      collapseExpand(lv);
      lv.subFor = null;
      if (lv.items[i].sub) openSub(lv, i);
    });
    // O rato saiu do cartão: depois de um instante volta tudo ao normal
    // (ícones e as quatro linhas de informação).
    lv.m.addEventListener('mouseleave', function () {
      clearDwell(lv);
      if (!isExpanded(lv)) return;
      if (lv.revert) clearTimeout(lv.revert);
      lv.revert = setTimeout(function () { lv.revert = null; collapseExpand(lv); }, 600);
    });
  }

  // Parar o rato em cima de um ícone da barra faz os ícones e as quatro linhas
  // de informação desaparecerem: no mesmo lugar entra a coluna de todas as
  // opções com legenda. O tempo é deliberadamente longo — dá para carregar no
  // ícone e executar a ação antes de a barra se trocar. Sair do cartão devolve
  // tudo.
  var DWELL = 1000;

  function slotOf(lv) { return lv.m.querySelector('.awctx-slot'); }

  function isExpanded(lv) { return !!lv.expandLv && !!lv.expandLv.m.parentNode; }

  function setSlot(lv, open) {
    var slot = slotOf(lv);
    if (slot) slot.classList.toggle('awctx-open', open);
  }

  function startDwell(lv) {
    if (lv.dwell || isExpanded(lv) || !lv.bar.length) return;
    lv.dwell = setTimeout(function () {
      lv.dwell = null;
      expandBar(lv);
    }, DWELL);
  }

  function clearDwell(lv) {
    if (!lv.dwell) return;
    clearTimeout(lv.dwell);
    lv.dwell = null;
  }

  // Fecha o que estiver em baixo deste nível — a coluna no lugar da barra ou o
  // popup lateral da linha anterior — e devolve o cartão ao estado normal. Só
  // é preciso reajustar a posição se algo estava realmente aberto.
  function collapseExpand(lv) {
    clearDwell(lv);
    if (lv.revert) { clearTimeout(lv.revert); lv.revert = null; }
    setSlot(lv, false);
    lv.expandLv = null;
    lv.expandFor = null;
    var had = indexOfLevel(lv) < stack.length - 1;
    closeBelow(lv);
    if (had) rePlace(lv);
  }

  // Todas as ações da barra, agora com legenda e atalho — é esta lista que
  // ocupa o lugar dos ícones e das linhas de informação.
  function barItems(lv) {
    return lv.bar.map(function (b) {
      return { label: b.label, icon: b.icon, key: b.key, run: b.run, sub: b.sub, disabled: b.disabled };
    });
  }

  function expandBar(lv) {
    var slot = slotOf(lv);
    if (!slot || !lv.bar.length) return;
    if (isExpanded(lv)) closeBelow(lv);
    lv.expandLv = null;
    clearDwell(lv);
    if (lv.revert) { clearTimeout(lv.revert); lv.revert = null; }
    setSlot(lv, true);
    var sub = build(barItems(lv), null, lv.x0, lv.y0, 'inplace', slot);
    if (!sub) { setSlot(lv, false); return; }
    lv.expandLv = sub;
    lv.expandFor = true;
    rePlace(lv);
  }

  function indexOfLevel(lv) { return stack.indexOf(lv); }

  function closeBelow(lv) {
    var n = indexOfLevel(lv);
    while (stack.length > n + 1) { stack.pop().m.remove(); }
  }

  function openSub(lv, i) {
    var it = lv.items[i];
    if (!it || !it.sub || indexOfLevel(lv) !== stack.length - 1) return;
    lv.subFor = i;
    // O submenu abre-se precisamente para o lado onde vive o pop-up dos
    // widgets: este sai de cena enquanto ele estiver em cima, e volta depois.
    if (window.AwWidgets) window.AwWidgets.esconder();
    var row = lv.m.querySelector('.awctx-item[data-i="' + i + '"]').getBoundingClientRect();
    build(it.sub, null, row.right, row.top - 6, 'sub');
  }

  function backToParent() {
    var p = stack[stack.length - 2];
    closeSub();
    p.subFor = null;
    if (p.expandFor !== null && !isExpanded(p)) {
      p.expandLv = null;
      p.expandFor = null;
      setSlot(p, false);
      rePlace(p);
    }
    setActive(p, p.active);
  }

  function setActive(lv, i) {
    var rows = lv.m.querySelectorAll('.awctx-item');
    for (var k = 0; k < rows.length; k++) {
      rows[k].classList.toggle('awctx-on', +rows[k].getAttribute('data-i') === i);
    }
    lv.active = i;
  }

  // No menu raiz o foco do teclado pode estar nas linhas ou nos ícones.
  function setBarActive(lv, i) {
    var btns = lv.m.querySelectorAll('.awctx-b');
    for (var k = 0; k < btns.length; k++) {
      btns[k].classList.toggle('awctx-b-on', +btns[k].getAttribute('data-b') === i);
    }
    lv.barActive = i;
  }

  function moveBar(lv, dir) {
    var n = lv.bar.length;
    if (!n) return;
    var from = lv.barActive == null ? (dir > 0 ? -1 : 0) : lv.barActive;
    for (var k = 1; k <= n; k++) {
      var i = ((from + dir * k) % n + n) % n;
      if (!lv.bar[i].disabled) { setBarActive(lv, i); return; }
    }
  }

  // Subir a partir da primeira linha (ou descer a partir da última) passa o
  // foco para a barra de ícones; na barra, Enter/→ expande o ícone ativo e
  // Escape volta às linhas.
  function move(dir) {
    var lv = top();
    if (!lv) return;
    if (lv.barActive !== null && lv.barActive !== undefined) { moveBar(lv, dir); return; }
    if (!lv.items.length) { if (lv.bar.length) setBarActive(lv, dir > 0 ? 0 : lv.bar.length - 1); return; }
    var n = lv.items.length;
    var last = n - 1;
    while (last >= 0 && (lv.items[last].sep || lv.items[last].disabled)) last--;
    var first = 0;
    while (first < n && (lv.items[first].sep || lv.items[first].disabled)) first++;
    if (lv.bar.length && ((dir < 0 && lv.active <= first) || (dir > 0 && lv.active >= last))) {
      setBarActive(lv, dir > 0 ? 0 : lv.bar.length - 1);
      return;
    }
    for (var k = 1; k <= n; k++) {
      var i = ((lv.active + dir * k) % n + n) % n;
      if (!lv.items[i].sep && !lv.items[i].disabled) { setActive(lv, i); return; }
    }
  }

  function activateBar(lv, run) {
    var i = lv.barActive;
    if (i === null || i === undefined || !lv.bar[i] || lv.bar[i].disabled) return;
    // Com a coluna aberta, a barra e a coluna têm os itens por mesma ordem:
    // a seta/Enter passa a percorrer a coluna a partir do ícone ativo.
    if (isExpanded(lv)) {
      setActive(lv.expandLv, i);
      if (run) activate(lv.expandLv, i);
      return;
    }
    if (run) { close(); if (lv.bar[i].run) lv.bar[i].run(); }
    else expandBar(lv);
  }

  function activate(lv, i) {
    var it = lv.items[i];
    if (!it || it.disabled) return;
    if (it.sub) { collapseExpand(lv); openSub(lv, i); return; }
    close();
    if (it.run) it.run();
    else if (it.copyVal) copy(String(it.val), 'Copiado');
  }

  // x,y = coordenadas no viewport. `list` são as ações do contexto (vão para
  // a barra de ícones); `meta` dá o cabeçalho e a matéria das linhas de
  // informação — uma string continua a valer, é o endereço alvo.
  function open(x, y, list, meta) {
    ensureCss();
    close();
    if (typeof meta === 'string') meta = metaFor(meta);
    var lv = build(list, meta, x, y, false);
    if (!lv) return;
    bindGlobals();
    popups(lv);
  }

  // O cartão paralelo dos widgets. É o aw-widgets.js que sabe se o utilizador
  // o ligou e se a janela é larga o suficiente para os dois lado a lado.
  function popups(lv) {
    var W = window.AwWidgets;
    if (W) W.juntoDe(lv.m, lv.meta || {});
  }

  function onKey(e) {
    var lv = top();
    if (!lv) return;
    if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      if (stack.length > 1) { backToParent(); } else close();
      return;
    }
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); return; }
    var onBar = !lv.items.length || (lv.barActive !== null && lv.barActive !== undefined);
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (onBar) { activateBar(lv, false); return; }
      if (lv.items[lv.active] && lv.items[lv.active].sub) { collapseExpand(lv); openSub(lv, lv.active); }
      return;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (lv.barActive !== null && lv.items.length) { setBarActive(lv, -1); lv.barActive = null; setActive(lv, lv.active); return; }
      if (stack.length > 1) backToParent();
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (onBar) { activateBar(lv, true); return; }
      if (lv.active >= 0) activate(lv, lv.active);
      return;
    }
    if (e.key === 'Tab') close();
  }

  function onDoc(e) {
    // O levantamento do dedo depois de uma pressão prolongada ainda gera um
    // `mousedown` de compatibilidade: seria ele a fechar o cartão que acabámos
    // de abrir, por isso o primeiro depois do toque é ignorado.
    if (toque.abriu && Date.now() - toque.abriu < 900) { toque.abriu = 0; return; }
    // O pop-up paralelo faz parte do menu: mexer-lhe (inclusive arrastar a
    // pega da largura) não o fecha; são as próprias linhas que o fecham.
    if (e.target && e.target.closest && e.target.closest('.awwp')) return;
    for (var i = 0; i < stack.length; i++) if (stack[i].m.contains(e.target)) return;
    close();
  }

  // O mousedown que abriu o menu ainda não passou por aqui: ligamos os
  // ouvintes no tick seguinte, senão o menu fechar-se-ia a si próprio.
  function bindGlobals() {
    setTimeout(function () {
      if (!stack.length || globals) return;
      globals = true;
      document.addEventListener('mousedown', onDoc, true);
      window.addEventListener('keydown', onKey, true);
      window.addEventListener('resize', close);
      // Rolagem fora do cartão fecha-o; rolagem *dentro* dele é o utilizador a
      // ler as opções todas num ecrã curto, e isso não pode fechá-lo.
      window.addEventListener('scroll', function (e) {
        var t = e.target;
        if (t && t.closest && (t.closest('.awctx') || t.closest('.awwp'))) return;
        close();
      }, true);
      window.addEventListener('blur', close);
    }, 0);
  }

  function unbindGlobals() {
    if (!globals) return;
    globals = null;
    document.removeEventListener('mousedown', onDoc, true);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', close);
    window.removeEventListener('scroll', close, true);
    window.removeEventListener('blur', close);
  }

  // ---------------------------------------------------------------------
  // Avisos curtos (o Chrome não precisa de explicar cada ação; nós, com
  // downloads bloqueados por CORS, sim)
  // ---------------------------------------------------------------------
  function notify(text) {
    ensureCss();
    if (el.toast) { el.toast.remove(); el.toast = null; }
    clearTimeout(toastTimer);
    var t = document.createElement('div');
    t.className = 'awctx-toast';
    t.textContent = text;
    document.body.appendChild(t);
    el.toast = t;
    toastTimer = setTimeout(function () {
      if (el.toast === t) t.remove();
      el.toast = null;
    }, 2400);
  }

  // ---------------------------------------------------------------------
  // Ações
  // ---------------------------------------------------------------------
  function copy(text, msg) {
    var done = function () { notify(msg || 'Copiado'); };
    var fail = function () {
      // Fallback para contextos sem Clipboard API (http não seguro).
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        ta.remove();
        if (ok) { done(); return; }
      } catch (e) {}
      notify('O browser não permitiu copiar');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fail);
    } else fail();
  }

  function openExternal(url) {
    if (url) window.open(url, '_blank', 'noopener,noreferrer');
  }

  function openPage(url) {
    if (!url) return;
    if (window.AwBrowser) window.AwBrowser.open(url);
    else location.assign(url);
  }

  function filenameFrom(src, mime) {
    var base = '';
    try {
      var u = new URL(src, location.href);
      base = decodeURIComponent((u.pathname.split('/').pop() || '').slice(0, 60));
    } catch (e) { base = ''; }
    if (!/\.(png|jpe?g|gif|webp|avif|svg|bmp)$/i.test(base)) {
      var ext = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif',
        'image/webp': '.webp', 'image/avif': '.avif', 'image/svg+xml': '.svg' }[(mime || '').split(';')[0]];
      base = (base || 'imagem') + (ext || '.jpg');
    }
    return base.replace(/[^\w.\-()]+/g, '_').slice(0, 80) || 'imagem.jpg';
  }

  function toBlob(url) {
    return fetch(url, { mode: 'cors' }).then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      return r.blob();
    });
  }

  // Guarda um ficheiro binário. Muitos sites não permitem leitura direta
  // (CORS); nesse caso tenta pelo nosso proxy, que devolve os bytes a
  // partir do nosso domínio.
  function saveBinary(src, name) {
    if (!src) return;
    notify('A guardar…');
    toBlob(src)
      .catch(function () { return toBlob(PROXY + '?url=' + encodeURIComponent(src)); })
      .then(function (blob) {
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = name || filenameFrom(src, blob.type);
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 8000);
        notify('Guardado');
      })
      .catch(function () {
        notify('O site bloqueia o download. Abra o ficheiro num separador novo e guarde daí.');
      });
  }

  function savePage() {
    notify('A guardar página…');
    fetch(location.href).then(function (r) { return r.text(); }).then(function (html) {
      var name = (document.title || 'pagina').replace(/[^\w\- ]+/g, '').trim().slice(0, 60) || 'pagina';
      saveBinary(URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' })), name + '.html');
    }).catch(function () { notify('Não foi possível guardar esta página.'); });
  }

  function share(url) {
    var d = navigator.share;
    if (d) { d.call(navigator, { url: url }).catch(function () {}); return; }
    copy(url, 'Endereço copiado');
  }

  function shortUrl(u) {
    return String(u).replace(/^https?:\/\//, '').replace(/^www\./, '').slice(0, 90);
  }

  function domainOf(u) {
    try { return new URL(u, location.href).hostname.replace(/^www\./, ''); } catch (e) { return ''; }
  }

  // ---------------------------------------------------------------------
  // Listas de itens por contexto
  // ---------------------------------------------------------------------
  function savedToggle(url, title, snippet, domain, image) {
    if (!window.AwTabs || !url) return null;
    var isSaved = window.AwTabs.isSaved(url);
    return {
      label: isSaved ? 'Remover dos guardados' : 'Guardar nos guardados',
      icon: isSaved ? 'saved' : 'save',
      run: function () {
        var now = window.AwTabs.toggle({ url: url, title: title || url, snippet: snippet || '', domain: domain || domainOf(url), image: image });
        notify(now ? 'Guardado' : 'Removido dos guardados');
      }
    };
  }

  function linkItems(o) {
    var url = o.url, list = [];
    var openFn = o.openFn || function () { openPage(url); };
    list.push({ label: o.openLabel || 'Abrir ligação', icon: 'open', run: openFn });
    list.push({ label: 'Abrir num separador novo', icon: 'tab', run: function () { openExternal(url); } });
    list.push({ sep: true });
    var cp = [{ label: 'Endereço da ligação', icon: 'copy', run: function () { copy(url, 'Endereço copiado'); } }];
    if (o.title) cp.push({ label: 'Texto da ligação', icon: 'copy', run: function () { copy(o.title, 'Texto copiado'); } });
    list.push({ label: 'Copiar', icon: 'copy', sub: cp });
    var s = savedToggle(url, o.title, o.snippet, o.domain, o.image);
    if (s) list.push(s);
    list.push({ label: 'Partilhar', icon: 'share', run: function () { share(url); } });
    return list;
  }

  function imageItems(o) {
    var list = [];
    list.push({ label: 'Abrir imagem num separador novo', icon: 'img', run: function () { openExternal(o.img); } });
    if (o.page) {
      var pageFn = o.pageFn || function () { openPage(o.page); };
      list.push({ label: o.pageLabel || 'Abrir página da imagem', icon: 'open', run: pageFn });
    }
    list.push({ sep: true });
    var cp = [{ label: 'Endereço da imagem', icon: 'copy', run: function () { copy(o.img, 'Endereço da imagem copiado'); } }];
    if (o.page) cp.push({ label: 'Endereço da página', icon: 'copy', run: function () { copy(o.page, 'Endereço copiado'); } });
    list.push({ label: 'Copiar', icon: 'copy', sub: cp });
    list.push({ label: 'Guardar imagem como…', icon: 'disk', run: function () { saveBinary(o.img); } });
    var s = savedToggle(o.page || o.img, o.title, '', o.domain);
    if (s) list.push(s);
    return list;
  }

  // Pesquisar um texto nos separadores que aceitam pesquisa — são os mesmos
  // que a própria interface mostra.
  function searchSub(q) {
    var tabs = [['Tudo', 'web', 'search'], ['Imagens', 'images', 'img'],
      ['Notícias', 'news', 'news'], ['Vídeos', 'videos', 'video']];
    return tabs.map(function (t) {
      return { label: t[0], icon: t[2], run: function () { goSearch(q, t[1]); } };
    });
  }

  function goSearch(q, tab) {
    location.href = 'aw-search.html?q=' + encodeURIComponent(q) + '&tab=' + tab;
  }

  function pageItems() {
    var list = [];
    list.push({ label: 'Voltar', icon: 'back', key: history.length > 1 ? 'Alt+←' : '', disabled: history.length <= 1, run: function () { history.back(); } });
    list.push({ label: 'Avançar', icon: 'fwd', key: 'Alt+→', disabled: false, run: function () { history.forward(); } });
    list.push({ label: 'Recarregar', icon: 'reload', key: 'Ctrl+R', run: function () { location.reload(); } });
    list.push({ sep: true });
    var sel = selection();
    if (sel) {
      list.push({ label: 'Pesquisar', icon: 'search', sub: searchSub(sel) });
      // Uma única opção não justifica um submenu — no Chrome é só "Copiar".
      list.push({ label: 'Copiar', icon: 'copy', key: 'Ctrl+C', run: function () { copy(sel, 'Texto copiado'); } });
      list.push({ sep: true });
    }
    list.push({ label: 'Guardar como…', icon: 'disk', key: 'Ctrl+S', run: savePage });
    list.push({ label: 'Imprimir', icon: 'print', key: 'Ctrl+P', run: function () { window.print(); } });
    return list;
  }

  function selection() {
    var s = window.getSelection ? String(window.getSelection()) : '';
    return s && s.length > 1 ? s.trim() : '';
  }

  // Cabeçalho do menu: de quem é o alvo e onde aponta exatamente. O ícone
  // vem do mesmo serviço de favicons usado nos resultados; se falhar, fica
  // a inicial do domínio (ver headHtml).
  function metaFor(url) {
    var u = null;
    try { u = new URL(url, location.href); } catch (e) { return null; }
    var host = u.hostname.replace(/^www\./, '');
    if (!host) return null;
    // O serviço de ícones só conhece domínios públicos; pedir um favicon por
    // um anfitrião local ia sempre dar 404, por isso nesses casos fica logo
    // a inicial do domínio.
    var publicHost = !/^\d+\.\d+\.\d+\.\d+$/.test(host) && host !== 'localhost';
    // Só corta a barra final quando há caminho: na raiz é melhor mostrar
    // "/" do que o protocolo solto, que não diz nada a quem lê o cabeçalho.
    var path = (u.pathname + u.search).replace(/(.{2,})\/$/, '$1');
    return {
      url: u.href,
      title: host,
      sub: path ? decodeURIComponent(path).slice(0, 64) : '/',
      icon: publicHost ? 'https://icons.duckduckgo.com/ip3/' + host + '.ico' : ''
    };
  }

  // ---------------------------------------------------------------------
  // As quatro linhas de informação. Aqui só entram valores medidos naquele
  // momento, nesta janela: armazenamento real, tempos de recurso,
  // navigator.onLine e o elemento sob o cursor. Dados de sites externos não
  // aparecem: preferimos menos linhas a linhas com valores inventados.
  // ---------------------------------------------------------------------
  function kb(n) {
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(1).replace('.', ',') + ' KB';
    return (n / 1048576).toFixed(1).replace('.', ',') + ' MB';
  }

  // Sem valor medido não há linha: `only()` deita fora os nulos.
  function valRow(label, value) {
    if (value === null || value === undefined || value === '') return null;
    return { label: label, val: String(value), copyVal: true };
  }

  function only(list) { return list.filter(Boolean); }

  function originOf(u) {
    try { return new URL(u, location.href).origin; } catch (e) { return ''; }
  }

  // Rótulo de um pedido: anfitrião + caminho, cortado a meio se for longo.
  function reqLabel(u, max) {
    var s = shortUrl(u);
    if (s.length <= max) return s;
    var keep = Math.floor((max - 1) / 2);
    return s.slice(0, keep) + '…' + s.slice(s.length - keep);
  }

  function storageFacts() {
    var keys = 0, bytes = 0;
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        keys++;
        bytes += k.length + (localStorage.getItem(k) || '').length;
      }
    } catch (e) { return null; }
    return { keys: keys, bytes: bytes };
  }

  function countIn(key) {
    try { return JSON.parse(localStorage.getItem(key) || '[]').length; } catch (e) { return null; }
  }

  function netRows() {
    var res = performance.getEntriesByType('resource');
    var by = {}, origins = {}, transferred = 0;
    for (var i = 0; i < res.length; i++) {
      var e = res[i];
      var t = e.initiatorType || 'outro';
      by[t] = (by[t] || 0) + 1;
      var o = originOf(e.name);
      if (o) origins[o] = 1;
      transferred += e.transferSize || 0;
    }
    var tipos = Object.keys(by).sort(function (a, b) { return by[b] - by[a]; }).slice(0, 3)
      .map(function (k) { return k + ' ' + by[k]; }).join(' · ');
    var nav = performance.getEntriesByType('navigation')[0];
    var mais = res.slice().sort(function (a, b) { return b.duration - a.duration; }).slice(0, 3)
      .map(function (e) {
        var b = [Math.round(e.duration) + ' ms'];
        if (e.transferSize) b.push(kb(e.transferSize));
        if (e.responseStatus) b.push('HTTP ' + e.responseStatus);
        // O anfitrião é curto e vai no rótulo; o caminho com as medidas fica
        // na linha de baixo, em mono, onde cabe.
        var path = '';
        try { path = new URL(e.name).pathname + new URL(e.name).search; } catch (err) {}
        return valRow(domainOf(e.name) || shortUrl(e.name),
          (path ? reqLabel(decodeURIComponent(path), 44) + ' · ' : '') + b.join(' · '));
      });
    var rows = only([
      valRow('Estado', navigator.onLine ? 'em linha' : 'sem ligação'),
      valRow('Pedidos desta página', String(res.length)),
      valRow('Origens contactadas', String(Object.keys(origins).length)),
      valRow('Tipos de pedido', tipos),
      valRow('Transferido', transferred ? kb(transferred) : null),
      valRow('DOM pronto', nav ? Math.round(nav.domContentLoadedEventEnd - nav.startTime) + ' ms' : null)
    ]);
    var log = only(mais);
    // O título do registo só aparece se houver pedidos para listar.
    if (log.length) rows = rows.concat([{ label: 'Os pedidos mais lentos', disabled: true }], log);
    return rows;
  }

  // O "Inspecionar" mede o elemento sob o cursor e mostra o caminho no DOM,
  // a etiqueta com os atributos, a caixa e os estilos calculados.
  function inspectRow(m) {
    var insp = window.AwInspect;
    if (!insp) return null;
    if (m.node && m.node.nodeType === 1) {
      return { label: 'Inspecionar', icon: 'eye', run: function () { insp.open(m.node); } };
    }
    return { label: 'Inspecionar', icon: 'eye', disabled: true };
  }

  function infoRows(meta) {
    var m = meta || {};
    var st = storageFacts();
    var proto = '';
    try { proto = new URL(m.url || location.href, location.href).protocol.replace(':', ''); } catch (e) {}
    var recent = countIn('aw-recent');
    var tabs = window.AwTabs ? window.AwTabs.getAll().length : null;
    var n = document.cookie ? document.cookie.split(';').filter(function (c) { return c.trim(); }).length : 0;

    var dados = only([
      valRow('Cookies', n ? n + (n === 1 ? ' cookie' : ' cookies') : 'nenhum cookie'),
      valRow('Armazenamento local', st ? st.keys + (st.keys === 1 ? ' chave' : ' chaves') + ' · ' + kb(st.bytes) : null),
      valRow('Tabs guardadas', tabs === null ? null : String(tabs)),
      valRow('Pesquisas recentes', recent === null ? null : String(recent))
    ]);

    var estado = only([
      valRow('Endereço', shortUrl(m.url || location.href)),
      valRow('Protocolo', proto),
      valRow('Título desta página', document.title || null),
      valRow('Janela', Math.round(innerWidth) + '×' + Math.round(innerHeight) + ' px'),
      valRow('Densidade', (devicePixelRatio || 1) + '×')
    ]);

    return [
      { label: 'Cookies e outros dados', icon: 'cookie', sub: dados, disabled: !dados.length },
      { label: 'Estado do site', icon: 'lock', sub: estado, disabled: !estado.length },
      { label: 'Rede', icon: 'wifi', sub: netRows(), disabled: false },
      inspectRow(m)
    ].filter(Boolean);
  }

  // ---------------------------------------------------------------------
  // Detetar o contexto na página do Area Way
  // ---------------------------------------------------------------------
  function editable(node) {
    while (node && node !== document.body) {
      var tag = node.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
      if (node.isContentEditable) return true;
      node = node.parentNode;
    }
    return false;
  }

  function attrs(node, names) {
    var o = {};
    for (var i = 0; i < names.length; i++) {
      var v = node.getAttribute(names[i]);
      if (v) o[names[i]] = v;
    }
    return o;
  }

  function contextFor(target) {
    var node = target;

    // 1) Cartões de imagem nossos (separador Imagens, hero, lightbox).
    var card = node.closest ? node.closest('.g-img-card[data-img]') : null;
    if (card) {
      var a = attrs(card, ['data-img', 'data-page', 'data-title', 'data-domain']);
      return { meta: metaFor(a['data-img']), items: imageItems({ img: a['data-img'], page: a['data-page'], title: a['data-title'], domain: a['data-domain'] }) };
    }

    // 2) Imagem "solta" (miniatura de vídeo, favicon, foto do cabeçalho).
    if (node.tagName === 'IMG' && node.src) {
      var host = node.closest('[data-url],a[href]');
      var pageUrl = host ? (host.getAttribute('data-url') || absOf(host.getAttribute('href'))) : '';
      var t = host ? (host.getAttribute('data-title') || host.textContent || '') : '';
      return { meta: metaFor(node.src), items: imageItems({ img: node.src, page: pageUrl, title: t.trim().slice(0, 120) }) };
    }

    // 3) Resultado de pesquisa (título, linha, cartão de notícia).
    var res = node.closest ? node.closest('[data-url]') : null;
    if (res) {
      var url = res.getAttribute('data-url');
      var title = res.getAttribute('data-title') || (res.querySelector('.g-title') || res.querySelector('.g-img-title') || res).textContent.trim().slice(0, 160);
      var snipEl = res.querySelector ? res.querySelector('.g-snip') : null;
      return { meta: metaFor(url), items: linkItems({ url: url, title: title, snippet: snipEl ? snipEl.textContent.trim().slice(0, 300) : '' }) };
    }

    // 4) Ligação normal.
    var link = node.closest ? node.closest('a[href]') : null;
    if (link) {
      var href = absOf(link.getAttribute('href'));
      if (href && /^https?:/i.test(href)) {
        return { meta: metaFor(href), items: linkItems({ url: href, title: link.textContent.trim().slice(0, 160) }) };
      }
    }

    // 5) Página / seleção.
    return { meta: null, items: pageItems() };
  }

  function absOf(href) {
    try { return new URL(href, location.href).href; } catch (e) { return ''; }
  }

  // Abre o menu para um elemento e um ponto do ecrã. Devolve false quando o
  // alvo não é nosso (campo editável ou menu já aberto).
  function openAt(target, x, y, viaToque) {
    if (!target || target.nodeType !== 1) return false;
    if (editable(target)) return false;
    var c = contextFor(target);
    // Sem alvo com endereço próprio, o site em causa é este — e as linhas de
    // informação falam sempre de alguma coisa.
    var meta = c.meta || metaFor(location.href);
    meta.node = target;
    open(x, y, c.items, meta);
    if (viaToque) toque.abriu = Date.now();
    return true;
  }

  var toque = { t: 0, alvo: null, x: 0, y: 0, nativo: 0, abriu: 0 };

  document.addEventListener('contextmenu', function (e) {
    toque.nativo = Date.now();
    // Campos editáveis mantêm o menu nativo (colar, corretor…) — o Chrome
    // também tem um menu diferente para eles.
    if (editable(e.target)) return;
    e.preventDefault();
    openAt(e.target, e.clientX, e.clientY);
  });

  // No telemóvel não existe botão direito: 550 ms parado sobre uma coisa abre
  // o mesmo menu. O Chrome de Android também dispara o `contextmenu` nativo
  // nesse gesto — quando ele chega primeiro, o nosso sintético fica de fora,
  // por isso nunca há dois cartões um sobre o outro. Mexer o dedo cancela o
  // toque, como em qualquer pressão prolongada.
  document.addEventListener('touchstart', function (e) {
    if (e.touches.length !== 1) return;
    var t = e.target;
    if (t && t.nodeType !== 1) t = t.parentNode;
    if (t && t.closest && t.closest('.awctx')) return;
    var p = e.touches[0];
    toque.alvo = t; toque.x = p.clientX; toque.y = p.clientY;
    clearTimeout(toque.t);
    toque.t = setTimeout(function () {
      if (Date.now() - toque.nativo < 700) return;
      openAt(toque.alvo, toque.x, toque.y, true);
    }, 550);
  }, { passive: true });

  function cancelarToque() { clearTimeout(toque.t); }

  document.addEventListener('touchmove', function (e) {
    var p = e.touches && e.touches[0];
    if (!p) return;
    if (Math.abs(p.clientX - toque.x) > 10 || Math.abs(p.clientY - toque.y) > 10) cancelarToque();
  }, { passive: true });
  document.addEventListener('touchend', cancelarToque, { passive: true });
  document.addEventListener('touchcancel', cancelarToque, { passive: true });

  window.AwContext = {
    open: open,
    close: close,
    notify: notify,
    copy: copy,
    linkItems: linkItems,
    imageItems: imageItems,
    pageItems: pageItems,
    metaFor: metaFor,
    saveBinary: saveBinary,
    openPage: openPage,
    openExternal: openExternal
  };
})();
