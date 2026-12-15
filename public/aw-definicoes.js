/* aw-definicoes.js — interface das Definições.

   Lê o catálogo do aw-config.js e desenha os painéis; não tem cores nem
   medidas próprias. Tudo o que aqui se muda é escrito no localStorage e
   aplicado na hora — nesta página e na pré-visualização, que é uma página
   real do Area Way carregada num iframe da mesma origem.
 */
(function () {
  'use strict';

  var C = window.AwConfig;
  if (!C) return;

  // ---------------------------------------------------------------------
  // Auxiliares

  function el(tag, cls, texto) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texto != null) n.textContent = texto;
    return n;
  }

  function ajuda(mae, texto) {
    mae.appendChild(el('div', 'df-hint', texto));
  }

  function atualizarContagem() {
    var n = C.contagem();
    var alvo = document.getElementById('df-ativas');
    if (alvo) alvo.textContent = n ? n + (n === 1 ? ' escolha ativa' : ' escolhas ativas') : 'tudo de fábrica';
    var botao = document.getElementById('df-repor-tudo');
    if (botao) botao.hidden = !n;
  }

  // ---------------------------------------------------------------------
  // Widgets do pop-up paralelo — escolhem-se arrastando para dentro do cartão,
  // que é desenhado pelo mesmo motor que o usa no menu de contexto.

  var TAMS = [['p', 'Peq.'], ['m', 'Médio'], ['g', 'Grande']];

  function painelWidgets(alvo) {
    var W = window.AwWidgets;
    if (!W) return;

    var bloco = el('div', 'df-bloco');
    bloco.appendChild(el('div', 'df-bloco-t', 'Pop-up paralelo do menu de contexto'));
    alvo.appendChild(bloco);

    var lista = el('div');       // tudo reescrito por `desenhar`
    bloco.appendChild(lista);
    var ultimo = null;           // o painel vivo, para lhe pararmos o relógio

    function gravar(novo) {
      var atual = C.widgets();
      C.porWidgets({
        ligado: 'ligado' in novo ? novo.ligado : atual.ligado,
        largura: 'largura' in novo ? novo.largura : atual.largura,
        itens: 'itens' in novo ? novo.itens : atual.itens
      });
      atualizarContagem();
      desenhar();
    }

    function desenhar() {
      var w = C.widgets();
      if (ultimo) {
        for (var q = 0; q < (ultimo._limpar || []).length; q++) {
          try { ultimo._limpar[q](); } catch (e) {}
        }
        ultimo = null;
      }
      lista.textContent = '';

      // 1 — Ligar. Só é possível em janelas largas, e diz-se o número real.
      var am = W.ambito();
      var filaL = el('div', 'df-fila');
      var txt = el('div', 'df-fila-t');
      txt.appendChild(el('div', 'df-fila-l', 'Mostrar ao lado do menu'));
      var nota = el('div', 'df-fila-s');
      nota.textContent = am.amplo
        ? 'Janela com ' + am.largo + ' px de largura: cabe ao lado do menu.'
        : 'Precisam de ' + am.minimo + ' px para caberem lado a lado com o menu. Esta janela tem ' + am.largo + ' px — alarga-a ou desce a escala para as poder ligar.';
      txt.appendChild(nota);
      var check = el('input', 'df-check');
      check.type = 'checkbox';
      check.checked = !!w.ligado;
      check.disabled = !am.amplo;
      check.setAttribute('aria-label', 'Mostrar o pop-up dos widgets ao lado do menu de contexto');
      check.addEventListener('change', function () { gravar({ ligado: check.checked }); });
      filaL.appendChild(txt);
      filaL.appendChild(check);
      lista.appendChild(filaL);

      // 2 — Largura do cartão.
      var filaW = el('div', 'df-fila');
      var txtW = el('div', 'df-fila-t');
      txtW.appendChild(el('div', 'df-fila-l', 'Largura do pop-up'));
      txtW.appendChild(el('div', 'df-fila-s', 'de fábrica: ' + C.WP_LARG_D + ' px'));
      var linha = el('div', 'df-linha-med');
      var range = el('input', 'df-range');
      range.type = 'range';
      range.min = String(C.WP_LARG[0]);
      range.max = String(C.WP_LARG[1]);
      range.step = '10';
      range.value = String(w.largura);
      range.setAttribute('aria-label', 'Largura do pop-up dos widgets');
      var num = el('span', 'df-num', w.largura + ' px');
      linha.appendChild(range);
      linha.appendChild(num);
      range.addEventListener('input', function () {
        num.textContent = range.value + ' px';
        gravar({ largura: Number(range.value) });
      });
      filaW.appendChild(txtW);
      filaW.appendChild(linha);
      lista.appendChild(filaW);

      // 3 — O cartão, ao vivo: é aqui que os widgets se largam.
      var caixa = el('div', 'df-wp-caixa');
      var painel = W.painel({ itens: w.itens, largo: w.largura, ctx: {}, editar: true, dentro: true });
      caixa.appendChild(painel);
      ligarSoltura(caixa, w, gravar);
      lista.appendChild(caixa);

      // 4 — A bandeja: o que ainda não foi escolhido.
      var sobram = W.CATALOGO.filter(function (c) {
        return !w.itens.some(function (it) { return it.id === c.id; });
      });
      var bandeja = el('div', 'df-wp-bandeja');
      bandeja.appendChild(el('div', 'df-wp-bandeja-t', sobram.length ? 'Arrasta para o cartão' : 'Estão todos no cartão'));
      for (var i = 0; i < sobram.length; i++) bandeja.appendChild(chip(W, sobram[i], gravar));
      lista.appendChild(bandeja);

      // 5 — Os escolhidos, com tamanho e saída.
      if (w.itens.length) {
        var linhas = el('div', 'df-wp-lista');
        for (var k = 0; k < w.itens.length; k++) linhas.appendChild(linhaWidget(W, w, w.itens[k], k, gravar));
        lista.appendChild(linhas);
      }

      ajuda(bloco, 'O que escolhes aqui aparece no segundo cartão, ao lado do menu de contexto, em janelas largas. ' +
        'Dentro do cartão de pré-visualização o espaço é estreito a mais, por isso lá só se vê o primeiro menu.');
    }

    desenhar();
    window.addEventListener('resize', desenhar);
    C.onChange(function (origem) {
      if (origem === 'tema' || origem === 'externo' || origem === 'modo') desenhar();
    });
    bloco._refazer = desenhar;
  }

  function chip(W, c, gravar) {
    var b = el('button', 'df-wp-chip', c.l);
    b.type = 'button';
    b.draggable = true;
    b.title = c.d;
    b.setAttribute('data-wp-id', c.id);
    b.addEventListener('dragstart', function (e) {
      e.dataTransfer.setData('text/plain', c.id);
      e.dataTransfer.effectAllowed = 'copy';
    });
    // No telemóvel não se arrasta com o dedo: o toque faz o mesmo.
    b.addEventListener('click', function () {
      var w = C.widgets();
      gravar({ itens: w.itens.concat([{ id: c.id, tam: 'm' }]) });
    });
    return b;
  }

  function linhaWidget(W, w, it, indice, gravar) {
    var c = W.busca(it.id);
    if (!c) return el('div');
    var fila = el('div', 'df-fila');
    var txt = el('div', 'df-fila-t');
    txt.appendChild(el('div', 'df-fila-l', c.l));
    txt.appendChild(el('div', 'df-fila-s', c.d));
    fila.appendChild(txt);

    var botes = el('div', 'df-wp-tams');
    for (var i = 0; i < TAMS.length; i++) {
      (function (par) {
        var b = el('button', 'df-wp-tam' + (it.tam === par[0] ? ' df-wp-tam-a' : ''), par[1]);
        b.type = 'button';
        b.setAttribute('aria-pressed', it.tam === par[0] ? 'true' : 'false');
        b.addEventListener('click', function () {
          var novos = w.itens.map(function (x, k) { return k === indice ? { id: x.id, tam: par[0] } : x; });
          gravar({ itens: novos });
        });
        botes.appendChild(b);
      })(TAMS[i]);
    }
    fila.appendChild(botes);

    var fora = el('button', 'df-rep', '×');
    fora.type = 'button';
    fora.title = 'Tirar do pop-up';
    fora.setAttribute('aria-label', 'Tirar ' + c.l + ' do pop-up');
    fora.addEventListener('click', function () {
      gravar({ itens: w.itens.filter(function (x, k) { return k !== indice; }) });
    });
    fila.appendChild(fora);
    return fila;
  }

  // Soltura: a caixa aceita o que vem da bandeja (copia) e o que vem de dentro
  // (muda de ordem).
  function ligarSoltura(caixa, w, gravar) {
    caixa.addEventListener('dragover', function (e) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      caixa.classList.add('df-wp-caixa-fora');
    });
    caixa.addEventListener('dragleave', function () {
      caixa.classList.remove('df-wp-caixa-fora');
    });
    caixa.addEventListener('drop', function (e) {
      e.preventDefault();
      caixa.classList.remove('df-wp-caixa-fora');
      var id = e.dataTransfer.getData('text/plain');
      var c = window.AwWidgets.busca(id);
      if (!c) return;
      var atuais = C.widgets().itens;
      var jaDentro = atuais.some(function (x) { return x.id === id; });
      var novos = atuais.filter(function (x) { return x.id !== id; });
      if (jaDentro) {
        var posto = postoNoArrasto(caixa, e.clientY);
        novos.splice(Math.min(posto, novos.length), 0, { id: id, tam: (encontra(atuais, id) || {}).tam || 'm' });
      } else {
        novos.push({ id: id, tam: 'm' });
      }
      gravar({ itens: novos });
    });
  }

  function encontra(itens, id) {
    for (var i = 0; i < itens.length; i++) if (itens[i].id === id) return itens[i];
    return null;
  }

  // Onde é que o bloco do meio do arrasto caiu: por cima ou por baixo.
  function postoNoArrasto(caixa, y) {
    var blocos = caixa.querySelectorAll('.awwp-bloco');
    var n = 0;
    for (var i = 0; i < blocos.length; i++) {
      var r = blocos[i].getBoundingClientRect();
      if (y > r.top + r.height / 2) n = i + 1;
    }
    return n;
  }

  // ---------------------------------------------------------------------
  // Separaturas

  function ligarSeparaturas(barra, paineis, classe, depois) {
    function mostrar(id) {
      var i;
      var botes = barra.querySelectorAll('.' + classe);
      for (i = 0; i < botes.length; i++) {
        botes[i].setAttribute('aria-selected', botes[i].getAttribute('data-p') === id ? 'true' : 'false');
      }
      for (i = 0; i < paineis.length; i++) paineis[i].hidden = paineis[i].getAttribute('data-p') !== id;
      if (depois) depois(id);
    }
    barra.addEventListener('click', function (e) {
      var b = e.target.closest('.' + classe);
      if (b) mostrar(b.getAttribute('data-p'));
    });
    mostrar(barra.firstElementChild.getAttribute('data-p'));
    return mostrar;
  }

  // ---------------------------------------------------------------------
  // Pré-visualização — iframe de uma página real

  function botãoDeICone(nome, título, alternável) {
    var b = el('button', 'df-ib');
    b.type = 'button';
    var svg = C.icone(nome);
    if (svg) b.appendChild(svg);
    else b.textContent = título;
    b.setAttribute('aria-label', título);
    if (alternável) b.setAttribute('aria-pressed', 'false');
    // A medalha lê a etiqueta no momento: um botão que muda de estado muda
    // também de nome, e a dica tem de dizer o que acontece ao carregar agora.
    C.ligarDica(b, function () { return b.getAttribute('aria-label'); });
    return b;
  }

  // O tema — claro e escuro — mora na barra de cima, ao lado do aparelho e do
  // cheio: é uma escolha sobre o que se vê, não uma ferramenta de edição. O
  // icone é o tema que está posto (lua no escuro, sol no claro) e a medalha diz
  // os dois, para não haver adivinha. Pinta-se ao carregar e sempre que o tema
  // muda em qualquer lado — aqui, na pré-visualização, ou noutra separadora.
  function pintarTema() {
    if (!botãoTema) return;
    var claro = C.tema() === 'light';
    botãoTema.textContent = '';
    var ic = C.icone(claro ? 'sol' : 'lua');
    if (ic) { ic.setAttribute('aria-hidden', 'true'); botãoTema.appendChild(ic); }
    else botãoTema.textContent = claro ? 'Sol' : 'Lua';
    botãoTema.setAttribute('aria-pressed', claro ? 'true' : 'false');
    botãoTema.setAttribute('aria-label', 'Tema ' + (claro ? 'claro' : 'escuro') +
      ' — mudar para ' + (claro ? 'escuro' : 'claro'));
  }

  function ligarPrevisualizacao() {
    var quadro = document.getElementById('df-quadro');
    var selector = document.getElementById('df-pagina');
    if (!quadro || !selector) return;
    quadro.src = selector.value;
    selector.addEventListener('change', function () { quadro.src = selector.value; });

    var seta = C.icone('chevron', 'df-select-seta');
    if (seta && selector.parentNode) {
      var involucro = el('span', 'df-select-caixa');
      selector.parentNode.insertBefore(involucro, selector);
      involucro.appendChild(selector);
      involucro.appendChild(seta);
    }

    var ações = document.getElementById('df-quadro-acoes');
    if (ações) {
      // O tema vai no princípio da fila de acções, antes do recarregar: é o
      // interruptor de claro/escuro que a barra do editor tinha e que passou
      // para aqui. Troca o tema da sala inteira e, pelo `storage`, o da
      // pré-visualização — a mesma cor para todos, como em qualquer página.
      botãoTema = botãoDeICone('lua', 'Tema', true);
      botãoTema.addEventListener('click', function () {
        C.definirTema(C.tema() === 'light' ? '' : 'light');
      });
      ações.insertBefore(botãoTema, ações.firstChild);
      pintarTema();

      var rec = botãoDeICone('recarregar', 'Recarregar esta página');
      rec.addEventListener('click', function () { quadro.src = selector.value; });
      ações.appendChild(rec);

      var im = botãoDeICone('imersivo', 'Pré-visualização a cheio', true);
      im.addEventListener('click', function () { pôrImersivo(!activa); });
      ações.appendChild(im);
      botãoImersivo = im;
    }
    pôrImersivo(!!sala.im, false);

    // O aparelho mostrado, na barra de cima. Antes eram quatro ou cinco icones
    // lado a lado; agora é um só botão que diz o aparelho em uso e abre um menu
    // com as opções. Escolher um encolhe o quadro para a largura desse aparelho e
    // faz o motor escrever as famílias separadas no ramo dele. Não é uma
    // ferramenta de edição — é uma escolha sobre o que se está a ver, por isso
    // vive ao lado do selector de página e não na barra do editor.
    var botõesModo = [];
    var caixaModos = document.getElementById('df-modos');
    var botãoModo = null, menuModo = null, modoAberto = false;
    if (caixaModos) {
      botãoModo = el('button', 'df-modo-btn');
      botãoModo.type = 'button';
      botãoModo.setAttribute('aria-haspopup', 'true');
      botãoModo.setAttribute('aria-expanded', 'false');
      C.ligarDica(botãoModo, function () { return botãoModo.getAttribute('aria-label'); });
      botãoModo.addEventListener('click', function (ev) {
        ev.stopPropagation();          // senão o `click` do documento fecha-o já
        pôrMenu(!modoAberto);          // aberto, e nunca se conseguia escolher
      });
      caixaModos.appendChild(botãoModo);

      menuModo = el('div', 'df-modo-menu');
      menuModo.setAttribute('role', 'menu');
      menuModo.setAttribute('aria-label', 'Aparelho mostrado na pré-visualização');
      caixaModos.appendChild(menuModo);

      var juntarModo = function (id, ic, nome, diz) {
        var b = el('button', 'df-modo-op');
        b.type = 'button';
        b.setAttribute('role', 'menuitemradio');
        b.title = diz;
        var svg = C.icone(ic);
        if (svg) { svg.setAttribute('aria-hidden', 'true'); b.appendChild(svg); }
        var txt = el('span', null, nome);
        b.appendChild(txt);
        var nota = el('em');
        b.appendChild(nota);
        var ok = C.icone('aplicar', 'df-modo-ok');
        if (ok) { ok.setAttribute('aria-hidden', 'true'); b.appendChild(ok); }
        b.addEventListener('click', function () { C.porModoAtual(id); pôrMenu(false); });
        menuModo.appendChild(b);
        botõesModo.push({ id: id, ic: ic, nome: nome, diz: diz, nó: b, txt: txt, nota: nota });
      };
      for (var k = 0; k < C.MODOS.length; k++) {
        (function (md) {
          juntarModo(md.id, md.id, md.l, md.d + (md.larg
            ? ' A pré-visualização encolhe para os ' + md.larg + ' px deste aparelho.'
            : ' A pré-visualização ocupa a sala toda.'));
        })(C.MODOS[k]);
      }
      juntarModo('', 'modos', 'Automático',
        'Deixar a largura desta janela escolher o aparelho. A pré-visualização ocupa a sala toda.');
    }

    function pôrMenu(aberto) {
      if (!menuModo) return;
      modoAberto = !!aberto;
      menuModo.setAttribute('data-aberto', modoAberto ? '1' : '0');
      botãoModo.setAttribute('aria-expanded', modoAberto ? 'true' : 'false');
      if (modoAberto) apertarMenu();
    }

    // O menu não sai da janela: se a barra de cima estiver encostada à borda
    // direita, abre para a esquerda.
    function apertarMenu() {
      menuModo.style.left = '0'; menuModo.style.right = 'auto';
      if (menuModo.getBoundingClientRect().right > window.innerWidth - 8) {
        menuModo.style.left = 'auto'; menuModo.style.right = '0';
      }
      if (menuModo.getBoundingClientRect().left < 8) {
        menuModo.style.left = '0'; menuModo.style.right = 'auto';
      }
    }

    // Fechar ao carregar fora, como qualquer menu.
    document.addEventListener('click', function () { if (modoAberto) pôrMenu(false); });

    // O estado premido, a etiqueta do botão e o nome em automático dependem do
    // que está guardado e, em automático, da largura da janela: pintam-se sempre
    // que o quadro se pinta, que é quando qualquer das duas coisas muda.
    function pintarModos() {
      if (!botãoModo) return;
      var escolhido = C.modoEscolhido(), atual = null;
      for (var i = 0; i < botõesModo.length; i++) {
        var e = botõesModo[i];
        var ligado = escolhido ? escolhido === e.id : e.id === '';
        e.nó.setAttribute('aria-checked', ligado ? 'true' : 'false');
        e.nota.textContent = (e.id === '' && ligado)
          ? ' — agora ' + C.modo(C.modoDetetado()).l : '';
        if (ligado) atual = e;
      }
      var nome = atual ? atual.nome : 'Automático';
      if (atual && atual.id === '') nome = 'Automático · ' + C.modo(C.modoDetetado()).l;
      botãoModo.textContent = '';
      var ic = C.icone(atual ? atual.ic : 'modos');
      if (ic) { ic.setAttribute('aria-hidden', 'true'); botãoModo.appendChild(ic); }
      botãoModo.appendChild(el('span', null, nome));
      var seta = C.icone('chevron', 'df-modo-seta');
      if (seta) { seta.setAttribute('aria-hidden', 'true'); botãoModo.appendChild(seta); }
      botãoModo.setAttribute('aria-label', 'Aparelho mostrado: ' + nome + '. Tocar para mudar.');
    }

    // A pré-visualização mostra o aparelho escolhido: com o modo forçado, o
    // quadro encolhe para a largura dele (768 px no tablet, 390 px no telemóvel)
    // e fica ao centro da caixa. Sem isto, editar o modo telemóvel era editar
    // posições por cima de um desenho de ecrã largo — a página desenhava-se como
    // computador e as posições guardavam-se como telemóvel. Em «Automático» o
    // quadro fica a cheio, como sempre ficou: o aparelho é o que a janela diz.
    function modoDoQuadro() {
      var forçado = C.modoEscolhido();
      var def = forçado ? C.modo(forçado) : null;
      quadro.style.width = def && def.larg ? def.larg + 'px' : '';
      quadro.style.maxWidth = '100%';
      quadro.style.marginLeft = def && def.larg ? 'auto' : '';
      quadro.style.marginRight = def && def.larg ? 'auto' : '';
      pintarModos();
      // O quadro é mais estreito do que a sala. Sem lhe dizer em que aparelho
      // estamos, ele media a largura dele e escolhia outro modo — e as posições
      // que a pessoa arrastava iam parar ao ramo errado.
      C.dizerModo();
    }
    quadro.addEventListener('load', modoDoQuadro);
    window.addEventListener('resize', modoDoQuadro);
    C.onChange(function (origem) {
      if (origem === 'tema' || origem === 'externo') pintarTema();
      if (origem === 'modo' || origem === 'externo') modoDoQuadro();
    });
    modoDoQuadro();

    // Esc fecha primeiro o que estiver por cima: o menu do aparelho; se não
    // houver menu, devolve a sala do cheio. Só chega aqui quando o foco é da
    // sala: dentro da pré-visualização a tecla pertence à página que ela mostra.
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (modoAberto) { pôrMenu(false); return; }
      if (activa) pôrImersivo(false);
    });
  }

  // ---------------------------------------------------------------------
  // O modo cheio da pré-visualização

  var activa = false;
  var botãoImersivo = null;
  var botãoTema = null;

  function pôrImersivo(ligado, gravar) {
    activa = !!ligado;
    document.body.classList.toggle('df-imersiva', activa);
    if (botãoImersivo) {
      botãoImersivo.setAttribute('aria-pressed', activa ? 'true' : 'false');
      botãoImersivo.setAttribute('aria-label', activa ?
        'Sair da pré-visualização a cheio' : 'Pré-visualização a cheio');
      var svg = C.icone(activa ? 'fora-de-imersao' : 'imersivo');
      // Sem desenho o botão fica com o nome escrito: um quadrado vazio não diz
      // nada e a pessoa não pode adivinhar o que o devolve à sala.
      if (svg) {
        botãoImersivo.textContent = '';
        botãoImersivo.appendChild(svg);
      } else {
        botãoImersivo.textContent = activa ? 'Sair do cheio' : 'Modo cheio';
      }
    }
    sala.im = activa;
    if (gravar !== false) gravarSala();
  }

  // ---------------------------------------------------------------------
  // A sala moldável
  //
  // O tamanho do quadro e a largura da coluna das listas não são escolhas de
  // personalização: são o lugar onde cada pessoa trabalha. Vivem em `aw-sala`,
  // chave à parte do `aw-ui`, porque «Repor tudo» apaga o que se escolheu para
  // as páginas e não tem nada a ver com a geometria da ferramenta.
  //
  // O `cabo` é o mesmo do editor do vidro. Aqui devolve píxeles da folha sem
  // correcção nenhuma, porque o `html{zoom:1}` desta página faz `escala()` dar
  // 1; dentro da pré-visualização dá a escala de toda a interface.

  var CHAVE_SALA = 'aw-sala';

  function lerSala() {
    try {
      var v = JSON.parse(localStorage.getItem(CHAVE_SALA) || '{}');
      return v && typeof v === 'object' ? v : {};
    } catch (e) { return {}; }
  }

  var sala = lerSala();

  function gravarSala() {
    try { localStorage.setItem(CHAVE_SALA, JSON.stringify(sala)); } catch (e) {}
  }

  function apertar(v, mínimo, máximo) {
    return Math.round(Math.max(mínimo, Math.min(máximo, v)));
  }

  // O separador entre as listas e a pré-visualização: vertical, no meio do
  // caminho, e com setas para quem não usa ponteiro.
  function ligarSeparador(app, aside) {
    var nó = el('button', 'df-split');
    nó.type = 'button';
    nó.setAttribute('aria-label', 'Largura da pré-visualização');
    nó.appendChild(el('span'));
    aside.appendChild(nó);
    C.ligarDica(nó, 'Arrasta para alargar ou estrecar a pré-visualização');

    function actuais() {
      return sala.col || aside.getBoundingClientRect().width;
    }
    function pôr(px) {
      var v = apertar(px, 260, Math.max(300, window.innerWidth - 420));
      sala.col = v;
      app.style.setProperty('--df-col', v + 'px');
      gravarSala();
    }

    var base = 0;
    C.cabo(nó, function () {
      base = actuais();
    }, function (dx) {
      pôr(base - dx);   // puxar para a esquerda alarga o quadro
    });
    nó.addEventListener('keydown', function (e) {
      var passo = e.shiftKey ? 60 : 20;
      if (e.key === 'ArrowLeft') { pôr(actuais() + passo); e.preventDefault(); }
      else if (e.key === 'ArrowRight') { pôr(actuais() - passo); e.preventDefault(); }
    });
    if (sala.col) app.style.setProperty('--df-col', sala.col + 'px');
  }

  // A altura do quadro puxa-se pela beira de baixo da caixa. Em modo cheio há
  // uma segunda medida, porque a altura de fábrica do cheio é a janela e não faz
  // sentido herdar os 340 px da coluna estreita.
  function ligarAltura(quadro) {
    var nó = document.getElementById('df-puxa-altura');
    if (!nó) return;

    function cheio() {
      return document.body.classList.contains('df-imersiva');
    }
    function actuais() {
      return (cheio() ? sala.altIm : sala.alt) || quadro.getBoundingClientRect().height;
    }
    function pôr(px) {
      var v = apertar(px, 200, Math.max(260, window.innerHeight - (cheio() ? 80 : 140)));
      if (cheio()) sala.altIm = v; else sala.alt = v;
      quadro.style.setProperty(cheio() ? '--df-alt-im' : '--df-alt', v + 'px');
      gravarSala();
    }

    var base = 0;
    C.cabo(nó, function () {
      base = actuais();
    }, function (dx, dy) {
      pôr(base + dy);
    });
    nó.addEventListener('keydown', function (e) {
      var passo = e.shiftKey ? 60 : 20;
      if (e.key === 'ArrowDown') { pôr(actuais() + passo); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { pôr(actuais() - passo); e.preventDefault(); }
    });

    if (sala.alt) quadro.style.setProperty('--df-alt', sala.alt + 'px');
    if (sala.altIm) quadro.style.setProperty('--df-alt-im', sala.altIm + 'px');
  }

  // ---------------------------------------------------------------------
  // O modo de edição da pré-visualização. Liga-se por omissão e fica ligado:
  // é nela que tudo se personaliza, não há mais filas de peças no painel. O
  // aviso vai em cada mensagem porque ao trocar de página no selector o
  // documento do iframe é outro, e o modo vivia dentro do antigo.

  function ligarEdiçãoDoVidro() {
    var quadro = document.getElementById('df-quadro');
    if (!quadro) return;
    function mandar() {
      try {
        quadro.contentWindow.postMessage({ aw: 'aw-layout-edit', on: true }, window.location.origin);
      } catch (e) {}
    }
    quadro.addEventListener('load', mandar);
    mandar();
  }

  // ---------------------------------------------------------------------
  // Montagem

  function montar() {
    var raiz = document.getElementById('df-app');
    if (!raiz) return;

    var titulos = { personalizar: 'Personalizar', pesquisa: 'Pesquisa', dados: 'Dados', atalhos: 'Atalhos', sobre: 'Sobre' };
    var barra = el('div', 'df-tabs');
    barra.setAttribute('role', 'tablist');
    var ordem = ['personalizar', 'pesquisa', 'dados', 'atalhos', 'sobre'];
    var i;
    for (i = 0; i < ordem.length; i++) {
      var b = el('button', 'df-tab', titulos[ordem[i]]);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('data-p', ordem[i]);
      barra.appendChild(b);
    }

    var pPerson = el('section', 'df-painel');
    pPerson.setAttribute('data-p', 'personalizar');
    var pPesquisa = el('section', 'df-painel');
    pPesquisa.setAttribute('data-p', 'pesquisa');
    var pDados = el('section', 'df-painel');
    pDados.setAttribute('data-p', 'dados');
    var pAtalhos = el('section', 'df-painel');
    pAtalhos.setAttribute('data-p', 'atalhos');
    var pSobre = el('section', 'df-painel');
    pSobre.setAttribute('data-p', 'sobre');

    // Personalizar já não tem folha: o que aqui vive é a barra de estado, e o
    // trabalho todo é a pré-visualização, que nesta separatura ocupa a sala.
    var barraCfg = document.getElementById('df-barra-cfg');
    if (barraCfg) {
      barraCfg.hidden = false;
      pPerson.appendChild(barraCfg);
    }

    // Pesquisa/Dados/Atalhos/Sobre já existem no HTML como texto e botões reais;
    // mudamos apenas os nós para dentro da separatura correspondente.
    [['df-pesquisa', pPesquisa], ['df-dados', pDados], ['df-atalhos', pAtalhos], ['df-sobre', pSobre]].forEach(function (par) {
      var n = document.getElementById(par[0]);
      if (n) par[1].appendChild(n);
    });
    painelWidgets(pDados);

    var app = el('div', 'df-cols');
    var coluna = el('div', 'df-col-painel');
    var aside = el('div', 'df-col-quadro');
    coluna.appendChild(barra);
    coluna.appendChild(pPerson);
    coluna.appendChild(pPesquisa);
    coluna.appendChild(pDados);
    coluna.appendChild(pAtalhos);
    coluna.appendChild(pSobre);
    aside.appendChild(document.getElementById('df-quadro-caixa'));
    app.appendChild(coluna);
    app.appendChild(aside);
    raiz.appendChild(app);

    ligarSeparaturas(barra, [pPerson, pPesquisa, pDados, pAtalhos, pSobre], 'df-tab', function (id) {
      // Em Personalizar não há lista ao lado do quadro: este atributo é o que
      // faz a pré-visualização ocupar a sala toda.
      app.setAttribute('data-p', id);
    });
    ligarSeparador(app, aside);
    ligarAltura(document.getElementById('df-quadro'));
    ligarEdiçãoDoVidro();

    // Uma escolha feita dentro da pré-visualização chega aqui como mudança de
    // fora. O único sítio do painel que lê o armazenamento é a barra de estado,
    // por isso basta contar.
    C.onChange(atualizarContagem);

    document.getElementById('df-repor-tudo').addEventListener('click', function () {
      if (!confirm('Apagar todas as escolhas de personalização? Cores, medidas e imagens voltam ao valor de fábrica.')) return;
      C.reporTudo();
      location.reload();
    });

    ligarPrevisualizacao();
    atualizarContagem();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar);
  else montar();
})();
