/* aw-blocos.js — os botões que a pessoa cria.
 *
 * Um bloco é um botão novo: nome, icone do catálogo e uma ação. As ações são uma
 * lista fechada (abrir uma página, abrir numa janela, pesquisar, copiar, mudar o
 * tema, escrever num token, esconder um elemento) mais duas abertas para quem
 * quiser ir além: um campo de código próprio, escrito pela pessoa neste browser,
 * e um programa de pilhas de blocos ao jeito do Scratch — chapéus que dizem
 * quando corre, repetições, esperas e mensagens entre pilhas. Os dois correm com
 * tudo o que a página vê, como um marcador de código qualquer.
 *
 * Os blocos vivem numa barra real, injetada na página, com `id="aw-blocos"`. Por
 * ter um id, o modo livre consegue agarrá-la e levá-la para onde a pessoa
 * quiser, sem precisar de código nenhum só para isso.
 *
 * Nada aqui vem da rede e nenhum texto escrito pela pessoa entra em `innerHTML`:
 * nomes vão por `textContent` e icones só saem do catálogo do motor.
 */
(function () {
  'use strict';

  var C = window.AwConfig;
  if (!C) return;

  var ID = 'aw-blocos';
  var barra = null, avisoNó = null, avisoTimer = 0, escondidos = {};

  var CSS = [
    '.aw-blocos{position:fixed;left:12px;bottom:12px;z-index:2147482990;display:flex;flex-wrap:wrap;gap:6px;',
    'align-items:center;max-width:min(460px,calc(100vw - 24px));padding:7px;background:var(--bg-elevated);',
    'border:1px solid var(--border);border-radius:var(--r-lg);box-shadow:0 12px 32px rgba(0,0,0,.3);',
    'font-family:var(--font);color:var(--text)}',
    '.aw-blocos button{display:inline-flex;align-items:center;gap:6px;padding:6px 10px;background:var(--bg-card);',
    'border:1px solid var(--border-btn);border-radius:var(--r);color:var(--text);font-family:inherit;',
    'font-size:12.5px;line-height:1.2;cursor:pointer;transition:background .15s,border-color .15s}',
    '.aw-blocos button:hover{background:var(--bg-hover);border-color:var(--plasma-1)}',
    '.aw-blocos button:focus-visible{outline:2px solid var(--plasma-1);outline-offset:2px}',
    '.aw-blocos button svg{width:15px;height:15px;flex-shrink:0;fill:none;stroke:currentColor;stroke-width:1.6;',
    'stroke-linecap:round;stroke-linejoin:round}',
    '.aw-blocos-aviso{flex-basis:100%;margin:0;font-size:11.5px;line-height:1.4;color:var(--text-secondary)}',
    '.aw-blocos-vazio{margin:0;font-size:11.5px;color:var(--text-secondary)}',
    /* O botão por cima do qual outro está a ser arrastado: é ali que ele vai
       cair, e vê-se antes de soltar. */
    '.aw-blocos button[data-sobre="1"]{border-color:var(--plasma-1);outline:2px dashed var(--plasma-1);',
    'outline-offset:2px}',
    'html[data-aw-blocos-modo="1"] .aw-blocos{outline:1px dashed var(--plasma-1);outline-offset:3px}',
    '.aw-blocos-escondido{display:none !important}'
  ].join('\n');

  // Um aviso a sério, no sítio onde a pessoa acabou de carregar: um clique que
  // não fez nada e não disse nada é o pior dos dois mundos.
  function aviso(texto) {
    if (!barra) return;
    if (!avisoNó) {
      avisoNó = document.createElement('p');
      avisoNó.className = 'aw-blocos-aviso';
      avisoNó.setAttribute('role', 'status');
      barra.appendChild(avisoNó);
    }
    avisoNó.textContent = texto;
    window.clearTimeout(avisoTimer);
    avisoTimer = window.setTimeout(function () {
      if (avisoNó && avisoNó.parentNode) avisoNó.parentNode.removeChild(avisoNó);
      avisoNó = null;
    }, 5000);
  }

  // ---------------------------------------------------------------------
  // As ações

  function abrirPagina(url) {
    if (window.AwBrowser && window.AwBrowser.open) { window.AwBrowser.open(url); return; }
    location.assign(url);
  }

  function abrirJanela(url) {
    var w = null;
    try { w = window.open(url, '_blank', 'noopener'); } catch (e) { w = null; }
    if (!w) aviso('O browser bloqueou a janela nova. Deixa-a aparecer para este endereço.');
  }

  function copiar(texto) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(texto).then(function () {
        aviso('Copiado: ' + texto.slice(0, 60));
      }, function () {
        aviso('O browser não deixou copiar.');
      });
      return;
    }
    aviso('Este browser não dá área de transferência à página.');
  }

  function esconder(sel) {
    var nó = null;
    try { nó = document.querySelector(sel); } catch (e) { nó = null; }
    if (!nó) { aviso('Não achei esse elemento nesta página.'); return; }
    escondidos[sel] = !escondidos[sel];
    nó.classList.toggle('aw-blocos-escondido', !!escondidos[sel]);
  }

  // O que um programa escrito ou empilhado recebe como `Aw`. A página é o
  // documento, porque é assim que a pessoa escreve — `Aw.página.body` — e o
  // endereço vai à parte, em `Aw.endereço`, para não haver dois sentidos na
  // mesma palavra. `Aw.document` e `Aw.window` são o mesmo objeto com os nomes
  // do browser: o código que alguém já tem escrito usa-os, e obrigar a traduzir
  // nomes para o guardar seria uma barreira sem razão.
  function fazerAw() {
    return {
      config: C,
      aviso: aviso,
      página: document,
      documento: document,
      document: document,
      janela: window,
      window: window,
      endereço: window.location.pathname
    };
  }

  // O corpo corre dentro de uma função `async`, por isso também serve código que
  // use `await` — sem isto um `await` no meio do texto era um erro de sintaxe e a
  // pessoa ficava a olhar para um aviso sem perceber porquê. Um `return` no fim
  // continua a valer: devolve da função, não da página.
  function correrCódigo(codigo, Aw) {
    // O texto é da pessoa, guardado no armazenamento deste browser. Corre com
    // o que a página vê — é o mesmo alcance de um marcador de código, e é por
    // isso que o editor avisa antes de se guardar um.
    try {
      var p = new Function('Aw', 'return (async function(){\n' + codigo + '\n})()')(Aw);
      if (p && typeof p.then === 'function') {
        p.then(null, function (e) {
          aviso('O código deste bloco rebentou: ' + String(e && e.message || e).slice(0, 120));
        });
      }
    } catch (e) {
      aviso('O código deste bloco rebentou: ' + String(e && e.message || e).slice(0, 120));
    }
  }

  // ---------------------------------------------------------------------
  // Programas: pilhas de blocos, ao jeito do Scratch
  //
  // Cada pilha tem um chapéu — «quando inicia» corre ao carregar no botão,
  // «quando receberes a mensagem X» corre quando outra pilha difundir X — e uma
  // lista de blocos que corre por ordem. Não há aqui código gerado: é um
  // intérprete pequeno que faz o que cada bloco diz, por isso um bloco que não
  // existe não rebenta, diz que não existe.

  var ouvintes = {};   // 'id do botão|mensagem' -> pilha à espera dela

  function esperar(s) {
    return new Promise(function (r) { window.setTimeout(r, Math.max(0, Number(s) || 0) * 1000); });
  }

  function nóDe(sel) {
    try { return sel ? document.querySelector(sel) : null; } catch (e) { return null; }
  }

  function correrLista(lista, Aw) {
    var p = Promise.resolve();
    for (var i = 0; i < (lista || []).length; i++) {
      p = (function (b, antes) {
        return antes.then(function () { return correrBloco(b, Aw); });
      })(lista[i], p);
    }
    return p;
  }

  function correrBloco(b, Aw) {
    if (!b || typeof b !== 'object') return Promise.resolve();
    switch (b.t) {
      case 'aviso':
        aviso(String(b.texto == null ? '' : b.texto));
        return Promise.resolve();
      case 'espera':
        return esperar(b.s);
      case 'repete': {
        var n = Math.max(0, Math.min(1000, Math.round(Number(b.n) || 0)));
        var p = Promise.resolve();
        for (var i = 0; i < n; i++) p = p.then(function () { return correrLista(b.dentro, Aw); });
        return p;
      }
      case 'estilo': {
        var alvo = nóDe(b.alvo);
        if (!alvo) { aviso('O bloco de estilo não achou «' + (b.alvo || '') + '» nesta página.'); return Promise.resolve(); }
        alvo.style.setProperty(String(b.prop || ''), String(b.valor == null ? '' : b.valor));
        return Promise.resolve();
      }
      case 'criar': {
        var tag = String(b.etiqueta || '').trim().toLowerCase();
        if (!/^[a-z][a-z0-9-]{0,30}$/.test(tag)) {
          aviso('O bloco de criar precisa de uma etiqueta simples, como «h1» ou «div».');
          return Promise.resolve();
        }
        var novo = document.createElement(tag);
        novo.textContent = String(b.texto == null ? '' : b.texto);
        if (b.css) novo.style.cssText = String(b.css);
        document.body.appendChild(novo);
        return Promise.resolve();
      }
      case 'esconder':
        if (!b.alvo) { aviso('O bloco de esconder não diz que elemento esconde.'); return Promise.resolve(); }
        esconder(b.alvo);
        return Promise.resolve();
      case 'tema':
        C.definirTema(C.tema() === 'light' ? 'dark' : 'light');
        return Promise.resolve();
      case 'token':
        if (!b.alvo) { aviso('O bloco de token não diz em que token escreve.'); return Promise.resolve(); }
        if (b.valor === '' || b.valor == null) C.repor(b.alvo); else C.definir(b.alvo, b.valor);
        return Promise.resolve();
      case 'copiar':
        if (!b.texto) { aviso('O bloco de copiar não tem texto.'); return Promise.resolve(); }
        copiar(b.texto);
        return Promise.resolve();
      case 'pesquisar':
        if (!b.texto) { aviso('O bloco de pesquisar não tem termo.'); return Promise.resolve(); }
        window.location.href = 'aw-search.html?q=' + encodeURIComponent(b.texto);
        return Promise.resolve();
      case 'abrir': {
        var u = C.urlSegura(b.alvo);
        if (!u) { aviso('O endereço deste bloco não é um http(s) válido.'); return Promise.resolve(); }
        if (b.onde === 'janela') abrirJanela(u); else abrirPagina(u);
        return Promise.resolve();
      }
      case 'difunde': {
        var msg = String(b.msg == null ? '' : b.msg);
        var chamadas = [], k;
        for (k in ouvintes) {
          if (Object.prototype.hasOwnProperty.call(ouvintes, k) && k.slice(k.indexOf('|') + 1) === msg) {
            chamadas.push(ouvintes[k]);
          }
        }
        if (!chamadas.length) { aviso('Nenhuma pilha está à espera da mensagem «' + msg + '».'); return Promise.resolve(); }
        return Promise.all(chamadas.map(function (pilha) { return correrPilha(pilha, Aw); }));
      }
      case 'codigo':
        if (b.codigo) correrCódigo(b.codigo, Aw);
        return Promise.resolve();
      default:
        aviso('Bloco desconhecido no programa: ' + b.t);
        return Promise.resolve();
    }
  }

  function correrPilha(pilha, Aw) {
    return correrLista(pilha && pilha.blocos, Aw).catch(function (e) {
      aviso('Uma pilha do programa rebentou: ' + String(e && e.message || e).slice(0, 120));
    });
  }

  function correrPrograma(it) {
    var pilhas = it.pilhas || [];
    if (!pilhas.length) { aviso('Este programa ainda não tem pilhas: junta-lhe blocos no editor.'); return; }
    var Aw = fazerAw();
    var k;
    for (k in ouvintes) {
      if (Object.prototype.hasOwnProperty.call(ouvintes, k) && k.indexOf(it.id + '|') === 0) delete ouvintes[k];
    }
    var corridas = [];
    for (var i = 0; i < pilhas.length; i++) {
      var p = pilhas[i];
      if (p.quando === 'mensagem') {
        if (p.msg) ouvintes[it.id + '|' + p.msg] = p;
      } else {
        corridas.push(correrPilha(p, Aw));
      }
    }
    if (!corridas.length && !Object.keys(ouvintes).some(function (x) { return x.indexOf(it.id + '|') === 0; })) {
      aviso('Nenhuma pilha deste programa começa com «quando inicia».');
    }
  }

  function executar(it) {
    if (!it) return;
    switch (it.tipo) {
      case 'painel':
      case 'janela': {
        var u = C.urlSegura(it.alvo);
        if (!u) { aviso('O endereço deste bloco não é um http(s) válido.'); return; }
        if (it.tipo === 'painel') abrirPagina(u); else abrirJanela(u);
        return;
      }
      case 'pesquisar':
        if (!it.alvo) { aviso('Este bloco não tem termo de pesquisa.'); return; }
        window.location.href = 'aw-search.html?q=' + encodeURIComponent(it.alvo);
        return;
      case 'copiar':
        if (!it.alvo) { aviso('Este bloco não tem texto para copiar.'); return; }
        copiar(it.alvo);
        return;
      case 'tema':
        C.definirTema(C.tema() === 'light' ? 'dark' : 'light');
        return;
      case 'token':
        if (!it.alvo) { aviso('Este bloco não diz em que token escreve.'); return; }
        if (it.valor === '') C.repor(it.alvo); else C.definir(it.alvo, it.valor);
        return;
      case 'esconder':
        if (!it.alvo) { aviso('Este bloco não diz que elemento esconde.'); return; }
        esconder(it.alvo);
        return;
      case 'codigo':
        if (!it.alvo) { aviso('Este bloco não tem código.'); return; }
        correrCódigo(it.alvo, fazerAw());
        return;
      case 'programa':
        correrPrograma(it);
        return;
      default:
        aviso('Ação desconhecida: ' + it.tipo);
    }
  }

  // ---------------------------------------------------------------------
  // A barra

  var arrastado = null;   // o id do botão que está a meio de um arrasto

  // Arrastar para trocar a ordem é um gesto da aba Blocos do editor, e só dela:
  // é aí que o `html` tem `data-aw-blocos-modo="1"`. Fora disso o arrasto nativo
  // é cancelado — com ele ligado, o modo livre perdia o gesto a meio (o browser
  // roubava o ponteiro para o arrasto de HTML5 e o elemento ficava movido no
  // ecrã sem nunca ser guardado) e numa página a sério o botão é para carregar.
  function emModoDeOrdem() {
    return document.documentElement.getAttribute('data-aw-blocos-modo') === '1';
  }

  function botãoDe(it) {
    var b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('data-bloco', it.id);
    var ic = C.icone(it.icone || 'marca');
    if (ic) { ic.setAttribute('aria-hidden', 'true'); b.appendChild(ic); }
    var nome = C.textoLimpo(it.nome, 26);
    b.appendChild(document.createTextNode(nome || 'sem nome'));
    b.setAttribute('aria-label', nome ? nome + ' — ' + descriçãoDe(it) : descriçãoDe(it));
    C.ligarDica(b, function () { return descriçãoDe(it); });
    b.addEventListener('click', function (e) {
      // Dentro do vidro, o clique pertence ao editor: ali a barra é matéria-prima
      // para arrastar e editar, não um botão a funcionar. Testar faz-se pelo
      // «Testar» da aba Blocos, que chama `executar` a sério.
      if (document.querySelector('[data-aw-edit]')) { e.preventDefault(); return; }
      executar(it);
    });
    // Na aba Blocos os botões também se movem à mão: arrastar um para cima de
    // outro troca-lhes a ordem na barra — o mesmo que as setas da lista, mas ao
    // olho. Soltar num vão da barra atira-o para o fim.
    b.draggable = true;
    b.addEventListener('dragstart', function (e) {
      if (!emModoDeOrdem()) { e.preventDefault(); return; }
      arrastado = it.id;
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', it.id); } catch (err) {}
    });
    b.addEventListener('dragover', function (e) {
      if (!arrastado || arrastado === it.id) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      b.setAttribute('data-sobre', '1');
    });
    b.addEventListener('dragleave', function () { b.removeAttribute('data-sobre'); });
    b.addEventListener('drop', function (e) {
      b.removeAttribute('data-sobre');
      if (!arrastado || arrastado === it.id) return;
      e.preventDefault();
      moverBlocoPara(arrastado, it.id);
    });
    b.addEventListener('dragend', function () {
      arrastado = null;
      b.removeAttribute('data-sobre');
    });
    return b;
  }

  // Põe o botão `de` no lugar do botão `para`, como as setas da lista.
  function moverBlocoPara(de, para) {
    var itens = C.blocos().itens, iDe = -1, iPara = -1, k;
    for (k = 0; k < itens.length; k++) {
      if (itens[k].id === de) iDe = k;
      if (itens[k].id === para) iPara = k;
    }
    if (iDe < 0 || iPara < 0 || iDe === iPara) return;
    var t = itens.splice(iDe, 1)[0];
    itens.splice(iPara, 0, t);
    C.porBlocos(itens);
  }

  function descriçãoDe(it) {
    switch (it.tipo) {
      case 'painel': return 'Abrir página: ' + (it.alvo || '—');
      case 'janela': return 'Abrir numa janela nova: ' + (it.alvo || '—');
      case 'pesquisar': return 'Pesquisar: ' + (it.alvo || '—');
      case 'copiar': return 'Copiar: ' + (it.alvo || '—');
      case 'tema': return 'Alternar o tema claro/escuro';
      case 'token': return 'Escrever ' + (it.valor || '(repõe)') + ' em ' + (it.alvo || '—');
      case 'esconder': return 'Esconder ou mostrar ' + (it.alvo || '—') + ' até recarregar';
      case 'codigo': return 'Correr o código deste bloco';
      case 'programa': {
        var n = (it.pilhas || []).length;
        return 'Correr o programa: ' + (n === 1 ? '1 pilha de blocos' : n + ' pilhas de blocos');
      }
      default: return 'Bloco sem ação';
    }
  }

  function desenhar() {
    var itens = C.blocos().itens;
    if (!itens.length) {
      if (barra && barra.parentNode) barra.parentNode.removeChild(barra);
      barra = null; avisoNó = null;
      return;
    }
    if (!barra) {
      barra = document.createElement('div');
      barra.id = ID;
      barra.className = 'aw-blocos';
      barra.setAttribute('role', 'toolbar');
      barra.setAttribute('aria-label', 'Botões criados por ti');
      // Soltar num vão da barra leva o botão para o fim: é o sítio onde ele
      // ficaria à mão, e não obriga a acertar noutro botão.
      barra.addEventListener('dragover', function (e) {
        if (!arrastado || e.target !== barra) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
      });
      barra.addEventListener('drop', function (e) {
        if (!arrastado || e.target !== barra) return;
        e.preventDefault();
        var itens = C.blocos().itens, k, de = -1;
        for (k = 0; k < itens.length; k++) if (itens[k].id === arrastado) de = k;
        if (de >= 0) {
          var t = itens.splice(de, 1)[0];
          itens.push(t);
          C.porBlocos(itens);
        }
      });
      document.body.appendChild(barra);
    }
    // O aviso vive dentro da barra: reconstruir os botões não o pode apagar sem
    // razão, mas também não pode ficar a falar de um bloco que já não existe.
    var avisoAtual = avisoNó;
    barra.textContent = '';
    avisoNó = null;
    for (var i = 0; i < itens.length; i++) barra.appendChild(botãoDe(itens[i]));
    if (avisoAtual) {
      barra.appendChild(avisoAtual);
      avisoNó = avisoAtual;
    }
  }

  function arrancar() {
    var estilo = document.createElement('style');
    estilo.id = 'aw-blocos-css';
    estilo.textContent = CSS;
    (document.head || document.documentElement).appendChild(estilo);
    desenhar();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arrancar);
  else arrancar();

  C.onChange(function () { desenhar(); });

  window.AwBlocos = {
    ID: ID,
    desenhar: desenhar,
    executar: executar,
    aviso: aviso,
    descrição: descriçãoDe,
    barra: function () { return barra; }
  };
})();
