/* aw-widgets.js — o pop-up paralelo do menu de contexto.

   Ao lado do cartão do menu pode abrir um segundo cartão com widgets: coisas
   medidas no momento (relógio, páginas guardadas, o elemento sob o cursor, os
   separadores da pesquisa em curso). Não há números inventados: um widget que
   não tenha de onde tirar um valor diz isso mesmo, em vez de o simular.

   Só aparece em janelas largas — são precisos 900 px de largura de conteúdo
   para os dois cartões caberem lado a lado, que é como o utilizador escolheu.
   Em janelas estreitas o menu continua igual e as Definições explicam porquê.

   A escolha, a ordem e o tamanho dos widgets fazem-se arrastando nas
   Definições > Personalizar > Dimensões; aqui só se obedecem às escolhas.

   Depende de aw-config.js (estado e escala) e usa aw-tabs.js / aw-context.js
   quando existem. Carregar depois de ambos.
 */
(function () {
  'use strict';

  var C = window.AwConfig;
  var MINIMO_ECRAN = 900;   // px de conteúdo para os dois cartões cabirem lado a lado
  var VANO = 8;             // ar entre o menu e o pop-up

  var CSS = [
    '.awwp{--ctx-bg:var(--aw-ctx-bg,#262b45);--ctx-row:var(--aw-ctx-row,#313752);',
    '--ctx-row-hi:var(--aw-ctx-row-hi,#3d4463);--ctx-fg:var(--aw-ctx-fg,#f5f6fa);',
    '--ctx-mut:#9aa2c0;position:fixed;z-index:11001;',
    'max-height:calc(var(--aw-vh,100vh) - 16px);overflow-y:auto;padding:10px;',
    'background:var(--ctx-bg);border-radius:16px;color:var(--ctx-fg);',
    'font-family:var(--font,system-ui);user-select:none;',
    'box-shadow:0 28px 60px -22px rgba(0,0,0,.8),0 0 0 1px rgba(0,0,0,.25)}',
    '[data-theme=light] .awwp{--ctx-bg:var(--aw-ctx-bg,#fff);--ctx-row:var(--aw-ctx-row,#f1f2f7);',
    '--ctx-row-hi:var(--aw-ctx-row-hi,#e4e6f0);--ctx-fg:var(--aw-ctx-fg,#0a0a0d);--ctx-mut:#6b6d80;',
    'box-shadow:0 18px 44px -20px rgba(10,10,13,.38),0 0 0 1px rgba(10,10,13,.08)}',
    '.awwp-bloco+.awwp-bloco{margin-top:8px}',
    '.awwp-tit{font-size:10.5px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;',
    'color:var(--ctx-mut);padding:2px 4px 6px}',
    '.awwp-linha{display:block;padding:8px 10px;border-radius:10px;background:var(--ctx-row);',
    'font-size:12.5px;line-height:1.35;cursor:pointer;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}',
    '.awwp-linha+.awwp-linha{margin-top:4px}',
    '.awwp-linha:hover{background:var(--ctx-row-hi)}',
    '.awwp-linha b{font-weight:600}',
    '.awwp-linha i{font-style:normal;color:var(--ctx-mut);font-size:11px}',
    '.awwp-hora{font-family:var(--mono,ui-monospace,monospace);font-size:24px;letter-spacing:-.02em;padding:4px 4px 0}',
    '.awwp-hora.peq{font-size:17px}',
    '.awwp-hora.gr{font-size:30px}',
    '.awwp-data{font-size:12px;color:var(--ctx-mut);padding:2px 4px 4px}',
    '.awwp-valor{font-size:12px;padding:5px 4px 0;display:flex;justify-content:space-between;gap:10px}',
    '.awwp-valor span:last-child{font-family:var(--mono,ui-monospace,monospace);font-size:11.5px}',
    '.awwp-nada{font-size:11.5px;color:var(--ctx-mut);padding:6px 4px;line-height:1.45}',
    '.awwp-grip{position:absolute;top:0;bottom:0;width:10px;cursor:col-resize}',
    '.awwp-grip:after{content:"";position:absolute;top:50%;left:4px;width:2px;height:26px;',
    'transform:translateY(-50%);border-radius:2px;background:var(--ctx-row-hi)}',
    '.awwp-ed{outline:1px dashed rgba(154,162,192,.5);outline-offset:-1px}',
    '.awwp-dentro{position:static;max-height:none;overflow:visible}'
  ].join('');

  function estilo() {
    if (document.getElementById('awwp-style')) return;
    var s = document.createElement('style');
    s.id = 'awwp-style';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  function div(cls, texto) {
    var d = document.createElement('div');
    if (cls) d.className = cls;
    if (texto != null) d.textContent = texto;
    return d;
  }

  function limpa(s) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  }

  // Uma linha escolhida é uma escolha feita: o menu fecha-se, como fecharia se
  // a opção estivesse no próprio cartão.
  function fecharMenu() {
    if (window.AwContext) window.AwContext.close();
  }

  // ---------------------------------------------------------------------
  // Widgets — cada um lê valores reais no momento em que é desenhado.
  //   pinta(alvo, tam, ctx) devolve opcionalmente uma função de limpeza
  //   (o relógio marca o tempo enquanto o cartão está aberto).

  var LINHAS = { p: 3, m: 6, g: 12 };

  var CATALOGO = [
    {
      id: 'relogio',
      l: 'Relógio e data',
      d: 'A hora do teu sistema, a andar. Pequeno só a hora; médio com a data; grande com segundos e fuso.',
      pinta: function (alvo, tam) {
        var hora = div('awwp-hora' + (tam === 'p' ? ' peq' : tam === 'g' ? ' gr' : ''));
        var data = div('awwp-data');
        alvo.appendChild(hora);
        if (tam !== 'p') alvo.appendChild(data);
        var pinta = function () {
          var d = new Date();
          var hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
          hora.textContent = tam === 'g' ? hm + ':' + String(d.getSeconds()).padStart(2, '0') : hm;
          if (tam !== 'p') {
            var texto = d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
            if (tam === 'g') {
              try { texto += ' · ' + Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) {}
            }
            data.textContent = limpa(texto);
          }
        };
        pinta();
        var tempo = setInterval(pinta, tam === 'g' ? 1000 : 15000);
        return function () { clearInterval(tempo); };
      }
    },
    {
      id: 'guardados',
      l: 'Páginas guardadas',
      d: 'As páginas guardadas neste browser, da mais recente para a mais antiga. Um clique abre-as no separador atual.',
      pinta: function (alvo, tam) {
        var tabs = window.AwTabs;
        if (!tabs) { alvo.appendChild(div('awwp-nada', 'Sem aw-tabs.js nesta página: não há guardados para ler.')); return; }
        var itens = tabs.getAll();
        if (!itens.length) { alvo.appendChild(div('awwp-nada', 'Ainda não guardaste nenhuma página.')); return; }
        var n = Math.min(itens.length, LINHAS[tam] || 6);
        for (var i = 0; i < n; i++) {
          (function (it) {
            var linha = div('awwp-linha');
            var t = document.createElement('b');
            t.textContent = limpa(it.title || it.url).slice(0, 60);
            linha.appendChild(t);
            if (tam !== 'p' && it.domain) {
              var dom = document.createElement('i');
              dom.textContent = ' · ' + it.domain;
              linha.appendChild(dom);
            }
            linha.title = it.url;
            linha.addEventListener('click', function () {
              if (window.AwBrowser) AwBrowser.open(it.url);
              else location.assign(it.url);
              fecharMenu();
            });
            alvo.appendChild(linha);
          })(itens[i]);
        }
        var falta = itens.length - n;
        if (falta > 0) alvo.appendChild(div('awwp-nada', '+' + falta + ' guardada' + (falta === 1 ? '' : 's') + ' de fora neste tamanho.'));
      }
    },
    {
      id: 'alvo',
      l: 'Sob o cursor',
      d: 'O elemento onde o menu foi aberto, medido à mão: etiqueta, tamanho, posição e endereço.',
      pinta: function (alvo, tam, ctx) {
        var no = ctx && ctx.node;
        if (!no || no.nodeType !== 1) {
          alvo.appendChild(div('awwp-nada', 'Só tem dados quando o menu abre sobre uma coisa. Aqui nas Definições não há nada sob o cursor, por isso não mostra valores inventados.'));
          return;
        }
        var r = no.getBoundingClientRect();
        var z = C ? C.escala() : 1;
        var linhas = [['etiqueta', no.tagName.toLowerCase()]];
        if (tam !== 'p') { linhas.push(['largura', Math.round(r.width / z) + ' px'], ['altura', Math.round(r.height / z) + ' px']); }
        if (tam === 'g') {
          linhas.push(['posição', Math.round(r.left / z) + ', ' + Math.round(r.top / z)]);
          var v = C ? C.vidro() : { w: window.innerWidth, h: window.innerHeight };
          linhas.push(['janela', Math.round(v.w) + ' × ' + Math.round(v.h)]);
        }
        for (var i = 0; i < linhas.length; i++) {
          var l = div('awwp-valor');
          l.appendChild(div(null, linhas[i][0]));
          l.appendChild(div(null, linhas[i][1]));
          alvo.appendChild(l);
        }
        var endereco = no.tagName === 'A' ? no.href : no.tagName === 'IMG' ? no.src : '';
        if (tam !== 'p' && endereco) {
          var e = div('awwp-linha');
          var b = document.createElement('b');
          b.textContent = limpa(endereco.replace(/^https?:\/\//, '')).slice(0, 48);
          e.appendChild(b);
          e.title = endereco;
          e.addEventListener('click', function () {
            if (window.AwBrowser) AwBrowser.open(endereco);
            else location.assign(endereco);
            fecharMenu();
          });
          alvo.appendChild(e);
        }
      }
    },
    {
      id: 'filtros',
      l: 'Separadores da pesquisa',
      d: 'Os separadores que a página de resultados tem agora, com o em uso marcado. Trocam o tipo de resultado.',
      pinta: function (alvo, tam) {
        var abas = [].slice.call(document.querySelectorAll('.g-tab[data-tab]'));
        if (!abas.length) {
          alvo.appendChild(div('awwp-nada', 'Esta página não tem separadores de pesquisa — o widget só mostra o que existe à volta.'));
          return;
        }
        var n = Math.min(abas.length, LINHAS[tam] || 6);
        for (var i = 0; i < n; i++) {
          (function (a) {
            var linha = div('awwp-linha');
            var b = document.createElement('b');
            b.textContent = limpa(a.textContent);
            linha.appendChild(b);
            if (a.classList.contains('g-tab-a')) {
              var ativo = document.createElement('i');
              ativo.textContent = ' · em uso';
              linha.appendChild(ativo);
            }
            linha.addEventListener('click', function () {
              a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
              fecharMenu();
            });
            alvo.appendChild(linha);
          })(abas[i]);
        }
      }
    }
  ];

  function busca(id) {
    for (var i = 0; i < CATALOGO.length; i++) if (CATALOGO[i].id === id) return CATALOGO[i];
    return null;
  }

  // ---------------------------------------------------------------------
  // Painel — o mesmo desenhador serve o menu de contexto e a caixa das
  // Definições, por isso o que se arma lá é exatamente o que aparece aqui.

  var aberto = null;   // { raiz } enquanto o pop-up paralelo está em cena
  var motivo = '';     // por que não apareceu, para as Definições o poderem dizer

  function painel(opts) {
    estilo();
    var raiz = div('awwp');
    var limpar = [];
    var itens = opts.itens || [];
    raiz.style.width = opts.largo + 'px';

    if (!itens.length) {
      raiz.appendChild(div('awwp-nada', 'Sem widgets escolhidos. Arrasta um para aqui nas Definições > Dimensões.'));
    }
    for (var i = 0; i < itens.length; i++) {
      var w = busca(itens[i].id);
      if (!w) continue;
      var bloco = div('awwp-bloco');
      // `data-wp` é o que permite às Definições pôr controlos em cada bloco
      // sem este ficheiro saber nada da interface de edição.
      bloco.setAttribute('data-wp', w.id);
      bloco.appendChild(div('awwp-tit', w.l));
      var corpo = div();
      bloco.appendChild(corpo);
      var arruma = w.pinta(corpo, itens[i].tam || 'm', opts.ctx || {});
      if (typeof arruma === 'function') limpar.push(arruma);
      // Em edição o bloco é arrastável, para se poder mudar a ordem a meio do
      // cartão; fora dela não se mexe em nada.
      if (opts.editar) {
        bloco.draggable = true;
        bloco.addEventListener('dragstart', function (e) {
          e.dataTransfer.setData('text/plain', w.id);
          e.dataTransfer.effectAllowed = 'move';
        });
      }
      raiz.appendChild(bloco);
    }
    if (opts.editar) raiz.classList.add('awwp-ed');
    // Nas Definições o cartão não flutua: vive dentro da caixa de edição.
    if (opts.dentro) raiz.classList.add('awwp-dentro');
    raiz._limpar = limpar;
    return raiz;
  }

  function esconder() {
    if (!aberto) return;
    for (var i = 0; i < (aberto.raiz._limpar || []).length; i++) {
      try { aberto.raiz._limpar[i](); } catch (e) {}
    }
    if (aberto.grip) aberto.grip.soltar();
    aberto.raiz.remove();
    aberto = null;
  }

  function ambito() {
    var v = C ? C.vidro() : { w: window.innerWidth };
    return { amplo: v.w >= MINIMO_ECRAN, largo: Math.round(v.w), minimo: MINIMO_ECRAN };
  }

  // ---------------------------------------------------------------------
  // Ao lado do menu de contexto

  function juntoDe(cartao, ctx) {
    esconder();
    motivo = '';
    if (!C) { motivo = 'sem-config'; return false; }
    var w = C.widgets();
    if (!w.ligado) { motivo = 'desligado'; return false; }
    if (!w.itens.length) { motivo = 'vazio'; return false; }
    if (!ambito().amplo) { motivo = 'estreito'; return false; }

    var v = C.vidro();
    var raiz = painel({ itens: w.itens, largo: w.largura, ctx: ctx });
    document.body.appendChild(raiz);

    // O cartão do menu já está colocado em píxeis de layout; `offsetLeft` é do
    // mesmo registo, por isso as contas são diretas. Fica à direita quando
    // cabe; se não couber, vai para a esquerda do menu.
    var direita = cartao.offsetLeft + cartao.offsetWidth + VANO + w.largura <= v.w - 8;
    var x = direita ? cartao.offsetLeft + cartao.offsetWidth + VANO
                    : cartao.offsetLeft - w.largura - VANO;
    if (x < 8) { esconderRaiz(raiz); motivo = 'sem-lado'; return false; }
    var topo = cartao.offsetTop;
    if (topo + raiz.offsetHeight > v.h - 8) topo = Math.max(8, v.h - raiz.offsetHeight - 8);
    raiz.style.top = topo + 'px';
    raiz.style.left = x + 'px';

    aberto = { raiz: raiz, grip: agarrar(raiz, x, direita, v) };
    return true;
  }

  function esconderRaiz(raiz) {
    for (var i = 0; i < (raiz._limpar || []).length; i++) {
      try { raiz._limpar[i](); } catch (e) {}
    }
    raiz.remove();
  }

  // A pega fica no lado de fora do par: à direita quando o pop-up está à
  // direita do menu, à esquerda quando está à esquerda. O lado encostado ao
  // menu é que não se mexe, por isso a barra nunca se afasta do sítio de onde
  // saiu. Arrastar altera a largura; ao largar, a escolha fica guardada.
  function agarrar(raiz, x, direita, v) {
    var pega = div('awwp-grip');
    if (direita) pega.style.right = '0'; else pega.style.left = '0';
    raiz.appendChild(pega);

    var encostado = direita ? x : x + raiz.offsetWidth;
    var z = C.escala();
    var x0 = 0, larg0 = raiz.offsetWidth, arrastando = false;

    function mudar(nova) {
      nova = Math.max(C.WP_LARG[0], Math.min(C.WP_LARG[1], nova));
      raiz.style.width = nova + 'px';
      var left = direita ? encostado : encostado - nova;
      raiz.style.left = Math.max(8, Math.min(left, v.w - nova - 8)) + 'px';
    }
    function emCima(e) {
      if (!arrastando) return;
      mudar(larg0 + (e.clientX - x0) / z * (direita ? 1 : -1));
    }
    function largar() {
      if (!arrastando) return;
      arrastando = false;
      window.removeEventListener('mousemove', emCima, true);
      window.removeEventListener('mouseup', largar, true);
      C.porWidgets({ largura: parseFloat(raiz.style.width) || larg0 });
    }
    pega.addEventListener('mousedown', function (e) {
      e.preventDefault();
      e.stopPropagation();
      arrastando = true;
      x0 = e.clientX;
      larg0 = raiz.offsetWidth;
      encostado = direita ? x : x + larg0;
      window.addEventListener('mousemove', emCima, true);
      window.addEventListener('mouseup', largar, true);
    });
    return { soltar: function () {
      window.removeEventListener('mousemove', emCima, true);
      window.removeEventListener('mouseup', largar, true);
    } };
  }

  window.AwWidgets = {
    CATALOGO: CATALOGO,
    painel: painel,
    juntoDe: juntoDe,
    esconder: esconder,
    ambito: ambito,
    motivo: function () { return motivo; },
    MINIMO_ECRAN: MINIMO_ECRAN,
    busca: busca
  };
})();
