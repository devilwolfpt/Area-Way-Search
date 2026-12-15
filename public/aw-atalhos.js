/* aw-atalhos.js — grelha de atalhos da página inicial + atalhos de teclado.
 *
 * Um atalho é um { titulo, url } guardado em localStorage ("aw-atalhos"). Os
 * três primeiros vêm com o site (Explorar, Guardados, Definições) e apagam-se
 * como qualquer outro: a lista vazia fica vazia, não volta a encher-se sozinha.
 *
 * Tudo aqui é executável de ponta a ponta:
 * - a tecla `?` abre a lista dos atalhos de teclado que este site realmente
 *   tem; não há linhas decorativas;
 * - ⌥/Alt + 1..9 abre o atalho nessa posição;
 * - o `⋯` de cada mosaico usa o menu de contexto partilhado (aw-context.js)
 *   quando ele está carregado, e o próprio cartão de edição quando não está.
 *
 * O contentor é `[data-aw-atalhos]`; pode haver mais do que um (pré-visualização
 * das Definições) e todos mostram a mesma lista.
 */
(function () {
  'use strict';

  var KEY = 'aw-atalhos';
  var MAX_TECLAS = 9;
  var CORES = ['#3aa4ff', '#b06bff', '#ffb43e', '#4cc38a', '#ff6b6b', '#5ad1e0'];
  var FIXOS = [
    { titulo: 'Explorar', url: 'explorar.html' },
    { titulo: 'Guardados', url: 'guardados.html' },
    { titulo: 'Definições', url: 'definicoes.html' }
  ];

  var CSS = [
    '.aw-at{display:flex;flex-direction:column;gap:12px;text-align:left}',
    '.aw-at-cab{display:flex;align-items:baseline;gap:8px;padding:0 3px}',
    '.aw-at-cab h2{font-size:12.5px;font-weight:600;letter-spacing:.01em;color:var(--text-secondary)}',
    '.aw-at-grelha{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:9px}',
    '.aw-at-item{position:relative;display:flex;flex-direction:column;align-items:center;gap:8px;',
    'padding:15px 9px 13px;background:var(--bg-card);border:1px solid var(--border-soft);',
    'border-radius:var(--r-lg);color:inherit;font:inherit;text-align:center;',
    'transition:background .15s,border-color .15s,transform .15s}',
    /* O mosaico inteiro é um link; o `⋯` fica por cima dele, porque um botão
       dentro de um link não é HTML válido e perde-se no leitor de ecrã. */
    '.aw-at-alvo{position:absolute;inset:0;border-radius:inherit;cursor:pointer;z-index:1}',
    '.aw-at-item:hover,.aw-at-item:focus-within{background:var(--bg-elevated);border-color:var(--border-btn)}',
    '.aw-at-item:focus-within{outline:2px solid var(--plasma-1);outline-offset:2px}',
    '.aw-at-medalha{width:40px;height:40px;border-radius:13px;display:flex;align-items:center;justify-content:center;',
    'font-family:var(--font-display);font-size:17px;font-weight:700;letter-spacing:-.02em;',
    'transition:transform .15s}',
    '.aw-at-icone svg{width:20px;height:20px;stroke:currentColor;fill:none;stroke-width:1.6}',
    '.aw-at-item:hover .aw-at-medalha,.aw-at-item:focus-within .aw-at-medalha{transform:scale(1.06)}',
    '.aw-at-nome{max-width:100%;font-size:12px;font-weight:500;color:var(--text);',
    'white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.aw-at-dom{max-width:100%;font-size:10.5px;color:var(--text-secondary);margin-top:-4px;',
    'white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.aw-at-tecla{position:absolute;top:6px;left:8px;font-family:var(--mono);font-size:9.5px;',
    'color:var(--text-secondary);opacity:0;transition:opacity .15s}',
    '.aw-at-item:hover .aw-at-tecla,.aw-at-item:focus-within .aw-at-tecla{opacity:1}',
    '.aw-at-menu{position:absolute;top:3px;right:3px;z-index:2;width:24px;height:24px;display:flex;align-items:center;',
    'justify-content:center;border:none;background:none;color:var(--text-secondary);cursor:pointer;',
    'border-radius:7px;opacity:0;transition:opacity .15s,background .15s;font-size:15px;line-height:1}',
    '.aw-at-item:hover .aw-at-menu,.aw-at-item:focus-within .aw-at-menu{opacity:1}',
    '.aw-at-menu:hover{background:var(--bg-hover);color:var(--text)}',
    '.aw-at-novo{cursor:pointer;border-style:dashed;border-color:var(--border-btn);color:var(--text-secondary)}',
    '.aw-at-novo:hover{border-color:var(--border-btn-a);background:var(--bg-card)}',
    '.aw-at-novo .aw-at-medalha{background:var(--bg-input);color:var(--text-secondary);font-size:20px;font-weight:500}',
    '@media(pointer:coarse){.aw-at-menu,.aw-at-tecla{opacity:1}.aw-at-item{min-height:82px;padding:13px 8px 11px}',
    '.aw-at-medalha{width:44px;height:44px}}',

    /* Cartão de edição e a lista de teclas vivem no <body>, com `position:fixed`:
       dentro da grelha ficariam presos ao contexto de empilhamento da página. */
    '.aw-at-pop{position:fixed;z-index:9800;display:none;width:min(330px,calc(var(--aw-vw,100vw) - 24px));',
    'background:var(--bg-elevated);border:1px solid var(--border-btn);border-radius:var(--r-lg);',
    'padding:14px;box-shadow:0 26px 60px -22px var(--shadow,rgba(0,0,0,.6))}',
    '.aw-at-pop[data-abierto]{display:block;animation:aw-at-in .14s ease-out}',
    '@keyframes aw-at-in{from{opacity:0;transform:translateY(-5px)}to{opacity:1;transform:none}}',
    '.aw-at-pop h3{font-family:var(--font-display);font-size:13.5px;font-weight:600;margin-bottom:12px}',
    '.aw-at-campo{display:block;margin-bottom:10px}',
    '.aw-at-campo span{display:block;font-size:10.5px;font-weight:600;letter-spacing:.05em;',
    'text-transform:uppercase;color:var(--text-secondary);margin-bottom:5px}',
    '.aw-at-campo input{width:100%;height:36px;padding:0 11px;background:var(--bg-input);',
    'border:1px solid var(--border-soft);border-radius:var(--r);color:var(--text);font:inherit;',
    'font-size:13.5px;outline:none;transition:border-color .15s}',
    '.aw-at-campo input:focus{border-color:var(--plasma-1)}',
    '.aw-at-aviso{font-size:11.5px;color:#ff6b6b;min-height:16px;margin:-4px 0 8px}',
    '.aw-at-linha{display:flex;align-items:center;gap:8px}',
    '.aw-at-btn{height:32px;padding:0 14px;border-radius:var(--r);border:1px solid var(--border-btn);',
    'background:var(--bg-input);color:var(--text);font:inherit;font-size:12.5px;cursor:pointer;',
    'transition:background .15s,border-color .15s}',
    '.aw-at-btn:hover{background:var(--bg-hover)}',
    '.aw-at-btn-a{background:var(--gradient);border-color:transparent;color:#08080c;font-weight:600}',
    '.aw-at-btn-a:hover{filter:brightness(1.08)}',
    '.aw-at-btn-p{margin-right:auto;border-color:transparent;background:none;color:#ff6b6b}',
    '.aw-at-btn-p:hover{background:rgba(255,107,107,.12)}',

    '.aw-at-fundo{position:fixed;inset:0;z-index:9700;display:none;align-items:center;justify-content:center;',
    'padding:20px;background:color-mix(in srgb,var(--void,#0a0a0d) 72%,transparent)}',
    '.aw-at-fundo[data-abierto]{display:flex}',
    '.aw-at-cartao{width:min(540px,100%);max-height:calc(var(--aw-vh,100vh) - 40px);overflow:auto;',
    'background:var(--bg-elevated);border:1px solid var(--border-btn);border-radius:var(--r-lg);padding:18px 20px}',
    '.aw-at-cartao header{display:flex;align-items:baseline;gap:10px;margin-bottom:8px}',
    '.aw-at-cartao h3{font-family:var(--font-display);font-size:16px;font-weight:600}',
    '.aw-at-cartao header span{font-size:11.5px;color:var(--text-secondary);margin-left:auto}',
    '.aw-at-tecla-linha{display:flex;align-items:center;gap:14px;padding:10px 0;',
    'border-bottom:1px solid var(--border-soft);font-size:13px;color:var(--text-secondary)}',
    '.aw-at-tecla-linha:last-of-type{border-bottom:none}',
    '.aw-at-teclas{display:flex;gap:5px;flex-shrink:0;min-width:96px}',
    '.aw-at-kbd{font-family:var(--mono);font-size:11px;padding:3px 7px;border-radius:7px;',
    'background:var(--bg-input);border:1px solid var(--border-soft);color:var(--text);white-space:nowrap}',
    '@media(prefers-reduced-motion:reduce){.aw-at-item,.aw-at-pop{animation:none;transition:none}}'
  ].join('');

  function injetarEstilo() {
    if (document.getElementById('aw-at-style')) return;
    var s = document.createElement('style');
    s.id = 'aw-at-style';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  function esc(p) {
    return String(p == null ? '' : p).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function corPara(cadeia) {
    var s = String(cadeia || '?'), h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return CORES[h % CORES.length];
  }

  var MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
  function simboloAlt() { return MAC ? '⌥' : 'Alt'; }

  // ---------- dados ----------
  function ler() {
    try {
      var bruto = localStorage.getItem(KEY);
      if (bruto === null) return FIXOS.slice(); // primeira vez: os três do site
      var lista = JSON.parse(bruto);
      if (!Array.isArray(lista)) return [];
      return lista.filter(function (a) { return a && typeof a.url === 'string' && a.url; })
        .map(function (a) { return { titulo: String(a.titulo || '').trim() || fonteDe(a.url), url: a.url }; });
    } catch (e) {
      return [];
    }
  }

  function gravar(lista) {
    try { localStorage.setItem(KEY, JSON.stringify(lista)); } catch (e) {}
    desenhar();
  }

  function dominio(url) {
    try {
      var u = new URL(url, location.href);
      return u.hostname.replace(/^www\./, '');
    } catch (e) {
      return String(url || '');
    }
  }

  // O que se escreve por baixo do nome: para uma página do próprio site não há
  // hostname que interesse — diz-se o nome dela.
  function fonteDe(url) {
    if (!/^https?:/i.test(url)) return String(url || '').replace(/\?.*$/, '').replace(/\.(html|htm)$/i, '');
    return dominio(url);
  }

  // «github» não é um endereço; «github.com» é. A barra da página inicial já
  // promete URLs, por isso o cartão de edição tem de entender o mesmo.
  function normalizarEndereco(texto) {
    var t = String(texto || '').trim();
    if (!t) return '';
    if (/^[a-z][a-z0-9+.-]*:/i.test(t)) return t; // http:, https:, mailto:…
    if (/^#/i.test(t)) return t;
    // «explorar.html» é uma página desta casa, não um domínio sem TLD válido.
    if (/^[\w./-]+\.(html?|js|css|json|svg|png|jpe?g|webp|pdf)$/i.test(t)) return t;
    if (/^[\w.-]+\.[a-z]{2,}([/?#]|$)/i.test(t)) return 'https://' + t;
    return t;
  }

  function ehDaCasa(url) {
    if (!url) return true;
    if (/^[a-z][a-z0-9+.-]*:/i.test(url) && !/^https?:/i.test(url)) return false;
    if (/^https?:/i.test(url)) {
      try { return new URL(url, location.href).hostname === location.hostname; } catch (e) { return false; }
    }
    return true; // relativo: explorar.html, #âncora
  }

  // As páginas da casa têm o ícone com que a pessoa já as vê na barra lateral —
  // uma letra avulsa não diz nada que o nome por baixo não diga.
  var DA_CASA = {
    'index.html': 'casa',
    'explorar.html': 'estrela',
    'guardados.html': 'marcador',
    'definicoes.html': 'engrenagem',
    'aw-search.html': 'lupa'
  };

  function simboloDe(url) {
    if (!ehDaCasa(url) || !window.AwConfig || !AwConfig.icone) return null;
    var nome = String(url || '').replace(/^\.?\//, '').split('#')[0].split('?')[0].toLowerCase();
    var id = DA_CASA[nome];
    if (!id) return null;
    var svg = AwConfig.icone(id);
    return svg ? svg.outerHTML : null;
  }

  function abrir(url) {
    if (!url) return;
    if (ehDaCasa(url)) { location.href = url; return; }
    if (window.AwBrowser && AwBrowser.open) AwBrowser.open(url);
    else location.assign(url);
  }

  // ---------- desenho ----------
  function mosaico(a, i) {
    var fonte = fonteDe(a.url);
    var c = corPara(fonte);
    var letra = (a.titulo || fonte || '?').trim().charAt(0).toUpperCase();
    var icone = simboloDe(a.url);
    var medalha = icone
      ? '<span class="aw-at-medalha aw-at-icone" style="background:' + c + '22;color:' + c + '">' + icone + '</span>'
      : '<span class="aw-at-medalha" style="background:' + c + '22;color:' + c + '">' + esc(letra) + '</span>';
    // Por baixo do nome só interessa o domínio de fora: «Explorar / explorar»
    // era a mesma palavra escrita duas vezes.
    var legenda = ehDaCasa(a.url) ? '' : '<span class="aw-at-dom">' + esc(fonte) + '</span>';
    return '<div class="aw-at-item" data-i="' + i + '" title="' + esc(a.titulo) + ' — ' + esc(a.url) + '">' +
      '<a class="aw-at-alvo" href="' + esc(a.url) + '" aria-label="' + esc(a.titulo) + '"></a>' +
      (i < MAX_TECLAS ? '<span class="aw-at-tecla" title="' + esc(simboloAlt()) + ' + ' + (i + 1) + '">' + (i + 1) + '</span>' : '') +
      medalha +
      '<span class="aw-at-nome">' + esc(a.titulo) + '</span>' +
      legenda +
      '<button type="button" class="aw-at-menu" data-menu="' + i + '" aria-label="Opções de ' + esc(a.titulo) + '">⋯</button>' +
      '</div>';
  }

  function blocoHtml(lista) {
    return '<div class="aw-at-cab"><h2>Atalhos</h2></div>' +
      '<div class="aw-at-grelha">' +
      lista.map(mosaico).join('') +
      '<button type="button" class="aw-at-item aw-at-novo" data-novo title="Nome e endereço">' +
      '<span class="aw-at-medalha">+</span><span class="aw-at-nome">Novo atalho</span></button>' +
      '</div>';
  }

  function desenhar() {
    var alojam = document.querySelectorAll('[data-aw-atalhos]');
    var lista = ler();
    for (var i = 0; i < alojam.length; i++) {
      var el = alojam[i];
      el.classList.add('aw-at');
      el.innerHTML = blocoHtml(lista);
      if (el.getAttribute('data-aw-at-ligado') !== '1') {
        el.setAttribute('data-aw-at-ligado', '1');
        el.addEventListener('click', aoClicar);
      }
    }
  }

  function aoClicar(e) {
    var novo = e.target.closest ? e.target.closest('[data-novo]') : null;
    if (novo) { e.preventDefault(); editar(-1, novo.getBoundingClientRect()); return; }

    var menu = e.target.closest ? e.target.closest('[data-menu]') : null;
    if (menu) {
      e.preventDefault(); e.stopPropagation();
      opcoes(parseInt(menu.getAttribute('data-menu'), 10), menu.getBoundingClientRect());
      return;
    }

    var alvo = e.target.closest ? e.target.closest('.aw-at-alvo') : null;
    if (alvo) {
      // ⌘/Ctrl, Shift e meio-botão continuam a cargo do browser (separador novo).
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button > 1) return;
      e.preventDefault();
      abrir(alvo.getAttribute('href'));
    }
  }

  // ---------- cartão de edição ----------
  var pop = null, popOrigem = null;

  function garantirPop() {
    if (pop) return pop;
    pop = document.createElement('div');
    pop.className = 'aw-at-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Editar atalho');
    pop.innerHTML =
      '<h3 data-titulo>Novo atalho</h3>' +
      '<form>' +
      '<label class="aw-at-campo"><span>Nome</span><input type="text" data-nome maxlength="40" placeholder="Documentação"></label>' +
      '<label class="aw-at-campo"><span>Endereço</span><input type="text" data-url inputmode="url" placeholder="exemplo.com/pagina ou https://…"></label>' +
      '<div class="aw-at-aviso" data-aviso></div>' +
      '<div class="aw-at-linha">' +
      '<button type="button" class="aw-at-btn aw-at-btn-p" data-apagar>Remover</button>' +
      '<button type="button" class="aw-at-btn" data-cancelar>Cancelar</button>' +
      '<button type="submit" class="aw-at-btn aw-at-btn-a">Guardar</button>' +
      '</div></form>';
    document.body.appendChild(pop);

    pop.querySelector('form').addEventListener('submit', function (e) {
      e.preventDefault();
      gravarCartao();
    });
    pop.querySelector('[data-cancelar]').addEventListener('click', fecharPop);
    pop.querySelector('[data-apagar]').addEventListener('click', function () {
      if (popOrigem && popOrigem.indice >= 0) {
        var lista = ler();
        lista.splice(popOrigem.indice, 1);
        gravar(lista);
      }
      fecharPop();
    });
    pop.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.stopPropagation(); fecharPop(); }
    });
    return pop;
  }

  // posicionar preso à peça que o chamou, sem sair do ecrã. Os retângulos
  // chegam em píxeis de janela e o painel fixo vive em píxeis de layout: com a
  // escala das Definições é preciso dividir, como faz o menu de contexto.
  function colar(el, rect, folga) {
    var v = window.AwConfig && AwConfig.vidro ? AwConfig.vidro() : { w: innerWidth, h: innerHeight, z: 1 };
    var largura = el.offsetWidth, altura = el.offsetHeight;
    var x = Math.max(8, Math.min(rect.left / v.z, v.w - largura - 8));
    var y = rect.bottom / v.z + folga;
    if (y + altura > v.h - 8) y = Math.max(8, rect.top / v.z - altura - folga);
    el.style.left = Math.round(x) + 'px';
    el.style.top = Math.round(y) + 'px';
  }

  function editar(indice, rect) {
    var p = garantirPop();
    var lista = ler();
    var atual = indice >= 0 && indice < lista.length ? lista[indice] : null;
    popOrigem = { indice: atual ? indice : -1, rect: rect };
    p.querySelector('[data-titulo]').textContent = atual ? 'Editar atalho' : 'Novo atalho';
    p.querySelector('[data-nome]').value = atual ? atual.titulo : '';
    p.querySelector('[data-url]').value = atual ? atual.url : '';
    p.querySelector('[data-aviso]').textContent = '';
    p.querySelector('[data-apagar]').style.display = atual ? '' : 'none';
    p.setAttribute('data-abierto', '1');
    colar(p, rect, 8);
    var campo = p.querySelector(atual ? '[data-url]' : '[data-nome]');
    campo.focus();
    campo.select();
  }

  function gravarCartao() {
    var nome = pop.querySelector('[data-nome]').value.trim();
    var url = normalizarEndereco(pop.querySelector('[data-url]').value);
    var aviso = pop.querySelector('[data-aviso]');
    if (!url) { aviso.textContent = 'Falta o endereço.'; return; }
    if (!/^(https?:|mailto:|\/|#|[\w.-]+\.[a-z]{2,})/i.test(url)) {
      aviso.textContent = 'Não parece um endereço. Use exemplo.com/pagina ou https://…';
      return;
    }
    var lista = ler();
    var registo = { titulo: nome || fonteDe(url), url: url };
    if (popOrigem && popOrigem.indice >= 0) lista[popOrigem.indice] = registo;
    else lista.push(registo);
    gravar(lista);
    fecharPop();
  }

  function fecharPop() {
    if (!pop) return;
    pop.removeAttribute('data-abierto');
    popOrigem = null;
    var caixa = document.getElementById('home-input');
    if (caixa) caixa.focus();
  }

  // ---------- menu de opções ----------
  function opcoes(indice, rect) {
    var atalho = ler()[indice];
    if (!atalho) return;
    if (window.AwContext && AwContext.open) {
      var itens = AwContext.linkItems({
        url: atalho.url, title: atalho.titulo,
        openLabel: 'Abrir atalho', openFn: function () { abrir(atalho.url); }
      });
      // No menu raiz tudo o que tem legenda vive na barra de ícones: sem
      // ícone, a linha desaparecia do cartão e do modo coluna.
      itens.push({ label: 'Editar atalho', icon: 'pencil', run: function () { editar(indice, rect); } });
      AwContext.open(rect.left + 6, rect.bottom + 4, itens, AwContext.metaFor(atalho.url));
      return;
    }
    editar(indice, rect);
  }

  // ---------- lista de atalhos de teclado ----------
  var fundo = null;

  function linhasTeclas() {
    var ctrl = MAC ? '⌘K' : 'Ctrl K';
    return [
      [['/', ctrl], 'Foco na caixa de pesquisa'],
      [['↑', '↓'], 'Percorrer as sugestões'],
      [['Enter'], 'Pesquisar o texto escrito'],
      [[simboloAlt() + '1', '…', simboloAlt() + '9'], 'Abrir o atalho nessa posição'],
      [['?'], 'Mostrar esta lista'],
      [['Esc'], 'Fechar sugestões, edição e esta lista']
    ];
  }

  function garantirFundo() {
    if (fundo) return fundo;
    fundo = document.createElement('div');
    fundo.className = 'aw-at-fundo';
    fundo.setAttribute('role', 'dialog');
    fundo.setAttribute('aria-label', 'Atalhos de teclado');
    var linhas = linhasTeclas().map(function (l) {
      return '<div class="aw-at-tecla-linha"><span class="aw-at-teclas">' +
        l[0].map(function (t) { return '<span class="aw-at-kbd">' + esc(t) + '</span>'; }).join('') +
        '</span><span>' + esc(l[1]) + '</span></div>';
    }).join('');
    fundo.innerHTML = '<div class="aw-at-cartao"><header><h3>Atalhos de teclado</h3>' +
      '<span>nesta página</span></header>' + linhas +
      '<div class="aw-at-linha" style="margin-top:14px"><button type="button" class="aw-at-btn" data-fechar>Fechar</button></div></div>';
    fundo.addEventListener('click', function (e) {
      if (e.target === fundo || (e.target.closest && e.target.closest('[data-fechar]'))) fecharFundo();
    });
    document.body.appendChild(fundo);
    return fundo;
  }

  function abrirFundo() {
    var f = garantirFundo();
    f.setAttribute('data-abierto', '1');
    f.querySelector('[data-fechar]').focus();
  }

  function fecharFundo() {
    if (!fundo) return;
    fundo.removeAttribute('data-abierto');
    var caixa = document.getElementById('home-input');
    if (caixa) caixa.focus();
  }

  function fundoAberto() { return !!fundo && fundo.hasAttribute('data-abierto'); }
  function popAberto() { return !!pop && pop.hasAttribute('data-abierto'); }

  // ---------- teclado ----------
  document.addEventListener('keydown', function (e) {
    var alvo = e.target;
    var aEscrever = alvo && (alvo.tagName === 'INPUT' || alvo.tagName === 'TEXTAREA' || alvo.isContentEditable);

    if (e.key === 'Escape') {
      if (popAberto()) fecharPop();
      else if (fundoAberto()) fecharFundo();
      return;
    }

    if (aEscrever) return;

    if (e.key === '?' || (e.shiftKey && e.key === '/')) {
      e.preventDefault();
      if (fundoAberto()) fecharFundo(); else abrirFundo();
      return;
    }

    if (e.altKey && !e.ctrlKey && !e.metaKey && /^[1-9]$/.test(e.key)) {
      var lista = ler();
      var a = lista[parseInt(e.key, 10) - 1];
      if (a) { e.preventDefault(); abrir(a.url); }
    }
  });

  document.addEventListener('DOMContentLoaded', function () {
    injetarEstilo();
    desenhar();
  });
  // Outro separador mudou a lista.
  window.addEventListener('storage', function (e) { if (e.key === KEY) desenhar(); });

  window.AwAtalhos = {
    listar: ler,
    gravar: gravar,
    desenhar: desenhar,
    abrir: abrir,
    normalizarEndereco: normalizarEndereco,
    mostrarTeclas: abrirFundo,
    // A barra da página inicial tem um «+»: é o mesmo cartão de edição, colado
    // ao botão que o chamou.
    mostrarNovo: function (rect) { editar(-1, rect || { left: 0, top: 0, right: 0, bottom: 0 }); }
  };

  // Se o DOM já está lido (script no fim da página, ou iframe da pré-visualização),
  // o evento acima já passou.
  if (document.readyState !== 'loading') { injetarEstilo(); desenhar(); }
})();
