/* aw-layout.js — põe as peças da moldura onde a pessoa escolher.

   O modelo (que peças existem, em que bordas podem viver, o que se guarda) está
   todo no aw-config.js. Este ficheiro é o único que mexe no DOM das páginas:
   recolhe as peças que a página tem, monta as quatro barras à volta da coluna
   principal e coloca cada peça na borda e no lugar que estiver guardado.

   Arrastar acontece só na pré-visualização das Definições, que é uma página
   real do Area Way carregada num iframe da mesma origem: quando o modo de
   edição está ligado, as peças ficam arrastáveis e um largar escreve no mesmo
   `localStorage`; as outras páginas e o painel das Definições ficam a sabê-lo
   pelo evento «storage». Nas páginas normais nada se arrasta — cumpre-se o que
   foi guardado.
 */
(function () {
  'use strict';

  var C = window.AwConfig;
  if (!C || !C.PCAS) return;

  var root = document.documentElement;

  // Onde cada peça está no markup. O motor procura primeiro dentro da barra
  // lateral (quando a página a tem) e depois no resto do shell: é assim que a
  // página de resultados, que não tem barra, também tem logótipo, relógio,
  // separadores guardados e interruptor de tema.
  var SELEÇÕES = {
    logotipo: '.aw-logo',
    relogio: '.aw-clock',
    pesquisar: '.aw-nav-item[href="index.html"],.aw-nav-item[href="/"],.aw-nav-item[href="./"]',
    explorar: '.aw-nav-item[href="explorar.html"],.aw-nav-item[href="/explorar"],.aw-nav-item[href="./explorar.html"]',
    guardados: '.aw-nav-item[href="guardados.html"],.aw-nav-item[href="/guardados"],.aw-nav-item[href="./guardados.html"]',
    definicoes: '.aw-nav-item[href="definicoes.html"],.aw-nav-item[href="/definicoes"],.aw-nav-item[href="./definicoes.html"]',
    abas: '[data-aw-tabs]',
    tema: '.aw-theme-toggle'
  };

  // Onde cada página guarda o canto superior direito, que é a borda de cima.
  var CANTO = ['.home-topbar', '.g-hdr-right', '.aw-hdr'];

  var shell = null, main = null, linhas = null;
  var PEÇAS = {}, REGIÕES = {};
  var editar = false;
  var pronto = false;

  function éPeca(nó) {
    return !!(nó && nó.nodeType === 1 && nó.hasAttribute && nó.hasAttribute('data-aw-peca'));
  }

  function pecaDe(nó) {
    while (nó && nó !== shell) {
      if (éPeca(nó)) return nó;
      nó = nó.parentNode;
    }
    return null;
  }

  function barraDe(nó) {
    while (nó && nó !== shell) {
      if (nó.classList && nó.classList.contains('aw-bar')) return nó;
      nó = nó.parentNode;
    }
    return null;
  }

  function novaBarra(borda) {
    var b = document.createElement('div');
    b.className = 'aw-bar aw-bar-' + borda;
    b.setAttribute('data-aw-borda', borda);
    REGIÕES[borda] = b;
    return b;
  }

  // ---------------------------------------------------------------------
  // Montar o shell: barra de cima, depois as linhas (barra esquerda, coluna,
  // barra direita) e barra de baixo. A coluna principal é a mesma que já está
  // na página — só muda de pai — por isso todo o conteúdo e todos os ouvintes
  // de eventos ficam intactos.
  function montar() {
    shell = document.querySelector('.aw-shell');
    main = shell ? shell.querySelector('.aw-main') : null;
    if (!shell || !main) return false;

    var nav = shell.querySelector('.aw-sidebar');
    var i, id, alvo;
    var nomes = Object.keys(SELEÇÕES);
    for (i = 0; i < nomes.length; i++) {
      id = nomes[i];
      alvo = (nav ? nav.querySelector(SELEÇÕES[id]) : null) || shell.querySelector(SELEÇÕES[id]);
      if (!alvo && nav) {
        var navegações = nav.querySelectorAll('.aw-nav-item');
        var rótulos = { pesquisar: 'Pesquisar', explorar: 'Explorar', guardados: 'Guardados', definicoes: 'Definições' };
        var j;
        for (j = 0; j < navegações.length; j++) {
          if ((navegações[j].textContent || '').trim() === rótulos[id]) { alvo = navegações[j]; break; }
        }
      }
      if (alvo) PEÇAS[id] = alvo;
    }
    if (nav && nav.parentNode) nav.parentNode.removeChild(nav);

    var cima = novaBarra('cima');
    var baixo = novaBarra('baixo');
    novaBarra('esquerda');
    novaBarra('direita');

    linhas = document.createElement('div');
    linhas.className = 'aw-rows';
    shell.insertBefore(linhas, main);
    linhas.appendChild(REGIÕES.esquerda);
    linhas.appendChild(main);
    linhas.appendChild(REGIÕES.direita);

    // A borda de cima não é uma faixa vazia ao largo da página. Cada página já
    // tem um canto superior direito — o cabeçalho, a barra de topo da página
    // inicial, o lado direito do cabeçalho de resultados — e era ali que os
    // separadores guardados e o interruptor do tema sempre viveram. Posta lá
    // dentro, a borda não come altura nenhuma; sem canto, fica no topo do
    // shell e encolhe para a direita, que é o preço mais baixo que há.
    var canto = null;
    for (i = 0; i < CANTO.length && !canto; i++) canto = main.querySelector(CANTO[i]);
    if (canto) canto.appendChild(cima);
    else shell.insertBefore(cima, linhas);
    shell.appendChild(baixo);

    shell.setAttribute('data-aw-layout', '1');
    return true;
  }

  // ---------------------------------------------------------------------
  // Colocar as peças
  function colocar() {
    if (!pronto) return;
    var L = C.layout(), i, id, el, borda, símbolo, svg, novo;
    var b;
    for (b in REGIÕES) if (Object.prototype.hasOwnProperty.call(REGIÕES, b)) REGIÕES[b].textContent = '';

    for (i = 0; i < L.ordem.length; i++) {
      id = L.ordem[i];
      el = PEÇAS[id];
      if (!el) continue;
      borda = L.borda[id];
      if (id === 'pesquisar' || id === 'explorar' || id === 'guardados' || id === 'definicoes') {
        borda = 'esquerda';
      }
      el.classList.add('aw-peca');
      el.setAttribute('data-aw-peca', id);
      el.setAttribute('data-aw-borda', borda);
      REGIÕES[borda].appendChild(el);

      // Rótulo: só `textContent`, nunca marcação escrita pela pessoa.
      var texto = el.querySelector('span');
      if (texto && L.rotulo[id] && texto.textContent !== L.rotulo[id]) texto.textContent = L.rotulo[id];

      // Símbolo: o desenho vem do catálogo do motor, que é código nosso.
      if (L.simbolo[id]) {
        svg = el.querySelector('svg');
        if (!svg || svg.getAttribute('data-aw-s') !== L.simbolo[id].id) {
          novo = C.svgDe(L.simbolo[id]);
          if (novo) {
            novo.setAttribute('data-aw-s', L.simbolo[id].id);
            if (svg && svg.parentNode === el) el.replaceChild(novo, svg);
            else el.insertBefore(novo, el.firstChild);
          }
        }
      }
    }
    medir();
  }

  // As barras de cima e de baixo tiram altura às laterais e à coluna. Medimos
  // as que estão de facto desenhadas, em píxeis de layout (o «zoom» do CSS
  // amplia o que já está desenhado, por isso há que dividir pela escala). Não
  // basta perguntar se têm peças: no modo de arrasto uma barra vazia também se
  // mostra, porque é para ela que se arrasta. Uma barra metida no cabeçalho da
  // página não tira altura a ninguém — o lugar dela é dentro de uma linha que
  // já existia — por isso só contam as que são filho directo do shell.
  function medir() {
    var z = C.escala();
    var alta = function (b) {
      var el = REGIÕES[b];
      if (!el || el.parentNode !== shell) return 0;
      if (getComputedStyle(el).display === 'none') return 0;
      return Math.round(el.getBoundingClientRect().height / z);
    };
    root.style.setProperty('--aw-cima', alta('cima') + 'px');
    root.style.setProperty('--aw-baixo', alta('baixo') + 'px');
  }

  // ---------------------------------------------------------------------
  // Modo de edição — ligado pelo painel das Definições através de mensagem.
  function modoEdição(ligado) {
    editar = !!ligado;
    if (!pronto) return;
    var id;
    for (id in PEÇAS) if (Object.prototype.hasOwnProperty.call(PEÇAS, id)) {
      PEÇAS[id].draggable = editar;
      if (editar) {
        PEÇAS[id].setAttribute('tabindex', '0');
        PEÇAS[id].title = C.peca(id) ? C.peca(id).d : '';
      } else {
        PEÇAS[id].removeAttribute('tabindex');
        PEÇAS[id].removeAttribute('title');
      }
    }
    if (editar) shell.setAttribute('data-aw-edit', '1');
    else {
      shell.removeAttribute('data-aw-edit');
      limparRealce();
    }
    // O modo de arrasto muda o que está desenhado — barras vazias e o mosaico
    // voltam a ver-se — por isso a altura que elas comem às laterais é outra.
    medir();
  }

  function limparRealce() {
    var b;
    for (b in REGIÕES) if (Object.prototype.hasOwnProperty.call(REGIÕES, b)) {
      REGIÕES[b].classList.remove('aw-bar-fora');
    }
    var marcadas = shell.querySelectorAll('.aw-peca-a');
    for (var i = 0; i < marcadas.length; i++) marcadas[i].classList.remove('aw-peca-a');
  }

  // Em que lugar da barra cai o ponteiro: compara-se com o meio de cada peça.
  // A dirección lê-se no estilo computado, porque no telemóvel as barras
  // laterais também correm na horizontal.
  function indiceNa(barra, id, e) {
    var vertical = getComputedStyle(barra).flexDirection === 'column';
    var pos = vertical ? e.clientY : e.clientX;
    var filhos = barra.children, k = 0, i, r, meio;
    var arrasto = -1;
    for (i = 0; i < filhos.length; i++) {
      if (filhos[i].getAttribute('data-aw-peca') === id) arrasto = i;
      r = filhos[i].getBoundingClientRect();
      meio = vertical ? r.top + r.height / 2 : r.left + r.width / 2;
      if (pos > meio) k = i + 1;
    }
    // A lista de destino não inclui a peça que se arrasta: se ela ficava
    // antes do ponto de largada, o índice desloca-se um para trás.
    if (arrasto >= 0 && k > arrasto) k -= 1;
    return k;
  }

  // `id` a null limpa o contorno: é o que o editor da pré-visualização pede
  // quando fecha o cartão, para a peça voltar a ficar como as outras.
  function selecionar(id) {
    if (!shell) return;
    var i, nós = shell.querySelectorAll('.aw-peca-selecionada');
    for (i = 0; i < nós.length; i++) nós[i].classList.remove('aw-peca-selecionada');
    var el = id ? PEÇAS[id] : null;
    if (el) el.classList.add('aw-peca-selecionada');
  }

  function ligarEventos() {
    shell.addEventListener('dragstart', function (e) {
      if (!editar) return;
      var p = pecaDe(e.target);
      if (!p) { e.preventDefault(); return; }
      var id = p.getAttribute('data-aw-peca');
      try {
        e.dataTransfer.setData('text/plain', id);
        e.dataTransfer.effectAllowed = 'move';
      } catch (err) {}
      p.classList.add('aw-peca-a');
    });

    shell.addEventListener('dragend', function () {
      limparRealce();
    });

    shell.addEventListener('dragover', function (e) {
      if (!editar) return;
      var b = barraDe(e.target);
      if (!b) return;
      e.preventDefault();
      try { e.dataTransfer.dropEffect = 'move'; } catch (err) {}
      var i;
      for (i in REGIÕES) if (Object.prototype.hasOwnProperty.call(REGIÕES, i)) REGIÕES[i].classList.remove('aw-bar-fora');
      b.classList.add('aw-bar-fora');
    });

    shell.addEventListener('dragleave', function (e) {
      var b = barraDe(e.target);
      if (b) b.classList.remove('aw-bar-fora');
    });

    shell.addEventListener('drop', function (e) {
      if (!editar) return;
      var b = barraDe(e.target);
      if (!b) return;
      e.preventDefault();
      var id = '';
      try { id = e.dataTransfer.getData('text/plain'); } catch (err) {}
      if (!C.peca(id)) { limparRealce(); return; }
      C.moverPeca(id, b.getAttribute('data-aw-borda'), indiceNa(b, id, e));
      limparRealce();
      selecionar(id);
    });

    // Um toque (ou clique) escolhe a peça: o cartão dela abre-se ao lado,
    // dentro desta página, que é onde ela está desenhada.
    shell.addEventListener('click', function (e) {
      if (!editar) return;
      var p = pecaDe(e.target);
      if (!p) return;
      e.preventDefault();
      e.stopPropagation();
      selecionar(p.getAttribute('data-aw-peca'));
    });

    // O mesmo que o rato, feito no teclado: «Tab» chega a uma peça — no modo de
    // arrasto ela recebe «tabindex» —, ← → mudam-lhe o lugar na barra e ↑ ↓
    // passam-na para a barra seguinte, que é a ordem esquerda, cima, direita,
    // baixo. Enter abre o cartão dela; Esc fecha-o, e isso já é do editor.
    shell.addEventListener('keydown', function (e) {
      if (!editar) return;
      var p = pecaDe(e.target);
      if (!p) return;
      var id = p.getAttribute('data-aw-peca');
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        selecionar(id);
        return;
      }
      var L = C.layout(), fila, k, para;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        fila = L.ordem.filter(function (x) { return L.borda[x] === L.borda[id]; });
        k = fila.indexOf(id) + (e.key === 'ArrowRight' ? 1 : -1);
        if (k < 0 || k >= fila.length) return;
        e.preventDefault();
        C.moverPeca(id, L.borda[id], k);
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        para = C.BORDAS[(C.BORDAS.indexOf(L.borda[id]) +
          (e.key === 'ArrowDown' ? 1 : -1) + C.BORDAS.length) % C.BORDAS.length];
        e.preventDefault();
        C.moverPeca(id, para, 999);
      } else {
        return;
      }
      if (PEÇAS[id]) PEÇAS[id].focus();
      selecionar(id);
    });
  }

  // ---------------------------------------------------------------------
  // Mensagem do painel das Definições (mesma origem): diz-lhe que esta página
  // está a servir de mesa de trabalho.
  window.addEventListener('message', function (e) {
    if (!e.data || e.origin !== window.location.origin) return;
    if (e.data.aw === 'aw-layout-edit') modoEdição(e.data.on);
  });

  function criarNavegaçãoMóvel() {
    if (!shell || document.querySelector('.aw-mobile-nav')) return;
    var limpar = location.pathname && !location.pathname.endsWith('.html') &&
      location.pathname !== '/';
    var links = [
      { id: 'pesquisar', label: 'Pesquisar', href: limpar ? '/' : 'index.html',
        svg: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3" stroke-linecap="round"/>' },
      { id: 'explorar', label: 'Explorar', href: limpar ? '/explorar' : 'explorar.html',
        svg: '<path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8L12 2z" stroke-linejoin="round"/>' },
      { id: 'guardados', label: 'Guardados', href: limpar ? '/guardados' : 'guardados.html',
        svg: '<path d="M6 3h12v18l-6-4-6 4V3z" stroke-linejoin="round"/>' },
      { id: 'definicoes', label: 'Definições', href: limpar ? '/definicoes' : 'definicoes.html',
        svg: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33-1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" stroke-linejoin="round"/>' }
    ];
    var nav = document.createElement('nav');
    nav.className = 'aw-mobile-nav';
    nav.setAttribute('aria-label', 'Navegação principal');
    for (var i = 0; i < links.length; i++) {
      var link = document.createElement('a');
      link.className = 'aw-mobile-nav-item';
      link.setAttribute('data-aw-mobile-nav', links[i].id);
      link.href = links[i].href;
      link.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + links[i].svg +
        '</svg><span>' + links[i].label + '</span>';
      nav.appendChild(link);
    }
    shell.appendChild(nav);
  }

  function arranque() {
    pronto = montar();
    if (!pronto) return;
    criarNavegaçãoMóvel();
    colocar();
    root.classList.add('aw-layout-ready');
    ligarEventos();
    // Se o painel ligou o modo de arrasto antes de a página estar montada, a
    // mensagem ficou guardada em `editar`; é agora que se pôe na vista, e o
    // próprio modo de arrasto volta a medir as barras que mostra.
    modoEdição(editar);
    window.addEventListener('resize', medir);
    C.onChange(function () { colocar(); });
  }

  // O editor que se desenha dentro da pré-visualização (aw-editor.js) serve-se
  // daqui: ao abrir o cartão de uma peça quer que ela fique marcada aqui — o
  // click chega ao editor antes de chegar aqui, porque ele o intercepta à
  // entrada.
  window.AwLayout = { selecionar: selecionar };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arranque);
  else arranque();
})();
