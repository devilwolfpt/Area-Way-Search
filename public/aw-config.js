/* aw-config.js — motor de personalização do Area Way.

   Guarda as escolhas do utilizador (cores, medidas, imagens) no localStorage
   e escreve-as como variáveis CSS no <html>, antes de a página ser pintada.
   Todas as páginas do Area Way — e todos os painéis desenhados por JS, que já
   consomem essas variáveis — passam a usar o que aqui se escolher.

   Carregar o mais cedo possível no <head> (a vermelho), senão o tema e as
   cores aplicam-se depois da primeira pintura e vê-se um salto.

   Limitação honesta: as páginas externas abrem diretamente no separador atual,
   fora do Area Way, por isso não lêem este localStorage nem recebem as cores
   personalizadas. A personalização aplica-se ao Area Way, não à web.
 */
(function () {
  'use strict';

  var CFG_KEY = 'aw-ui';
  var THEME_KEY = 'aw-theme';
  var MSG = 'aw-config';
  var root = document.documentElement;

  // ---------------------------------------------------------------------
  // Catálogo — uma linha por coisa personalizável.
  //   t: 'cor' (valores próprios por tema) | 'medida' | 'lista' | 'imagem'
  //   d: [escuro, claro] para 'cor'; valor único para os outros
  //   a: canal alfa de fábrica, quando a cor original é translúcida
  // `chao: true` marca as superfícies a que a Solidez das superfícies pode dar
  // um mínimo de opacidade. Só fazem sentido as que são pintadas por baixo do
  // texto; contornos e acentos ficam de fora de propósito. O fundo da página
  // também fica de fora: ele É o chão sobre que as outras se compõem.
  var TOKENS = [
    // Fundo
    { v: '--bg', t: 'cor', g: 'fundo', l: 'Fundo da página', d: ['#0a0a0d', '#f6f6f8'] },
    { v: '--bg-side', t: 'cor', g: 'fundo', l: 'Barra lateral', d: ['#0a0a0d', '#f6f6f8'], chao: true },
    { v: '--bg-card', t: 'cor', g: 'fundo', l: 'Cartões e painéis', d: ['#0d0e12', '#fbfbfc'], chao: true },
    { v: '--bg-block', t: 'cor', g: 'fundo', l: 'Blocos da página de resultados',
      d: ['#0d0e12', '#fbfbfc'], a: [0.7, 0.8], chao: true },

    { v: '--bg-hover', t: 'cor', g: 'fundo', l: 'Fundo ao passar o rato',
      d: ['#ffffff', '#ececef'], a: [0.06, 1], chao: true },
    { v: '--bg-img', t: 'imagem', g: 'fundo', l: 'Imagem de fundo', sub: 'Ficheiro do disco, endereço do ficheiro ou procura na net; fica por cima da cor de fundo.' },

    // Texto
    { v: '--text', t: 'cor', g: 'texto', l: 'Texto principal', d: ['#f2f2f4', '#0a0a0d'] },
    { v: '--text-secondary', t: 'cor', g: 'texto', l: 'Texto secundário', d: ['#8b8c94', '#63646c'] },
    { v: '--text-tertiary', t: 'cor', g: 'texto', l: 'Legendas e texto esbatido', d: ['#5a5b63', '#9b9ca3'] },

    // Barra de pesquisa
    { v: '--panel-solid', t: 'cor', g: 'barra', l: 'Interior da barra de pesquisa', d: ['#0f0f13', '#ffffff'], chao: true },
    { v: '--bg-input', t: 'cor', g: 'barra', l: 'Caixas de texto e campos',
      d: ['#ffffff', '#eef0f2'], a: [0.06, 1], chao: true },

    // Resultados
    { v: '--link', t: 'cor', g: 'resultados', l: 'Título de cada resultado', d: ['#f2f2f4', '#0a0a0d'] },
    { v: '--link-hover', t: 'cor', g: 'resultados', l: 'Título ao passar o rato', d: ['#ffffff', '#000000'] },
    { v: '--text-url', t: 'cor', g: 'resultados', l: 'Morada por baixo do título', d: ['#5a5b63', '#9b9ca3'] },

    // Botões e acentos
    { v: '--plasma-1', t: 'cor', g: 'acentos', l: 'Acento (botões, foco, ligações)', d: ['#3aa4ff', '#3aa4ff'] },
    { v: '--plasma-2', t: 'cor', g: 'acentos', l: 'Acento do degradê', d: ['#b06bff', '#b06bff'] },
    { v: '--plasma-3', t: 'cor', g: 'acentos', l: 'Acento secundário', d: ['#ffb43e', '#ffb43e'] },

    // Contornos
    { v: '--border', t: 'cor', g: 'contornos', l: 'Contornos', d: ['#ffffff', '#0a0a0d'], a: [0.1, 0.09] },
    { v: '--border-soft', t: 'cor', g: 'contornos', l: 'Divisores suaves', d: ['#ffffff', '#0a0a0d'], a: [0.07, 0.06] },

    // Menus
    { v: '--bg-elevated', t: 'cor', g: 'menus', l: 'Fundo dos menus e pop-ups', d: ['#111217', '#ffffff'], chao: true },
    { v: '--aw-ctx-bg', t: 'cor', g: 'menus', l: 'Cartão do menu de contexto', d: ['#262b45', '#ffffff'], chao: true },
    { v: '--aw-ctx-row', t: 'cor', g: 'menus', l: 'Linha do menu de contexto', d: ['#313752', '#f1f2f7'], chao: true },
    { v: '--aw-ctx-row-hi', t: 'cor', g: 'menus', l: 'Linha destacada do menu', d: ['#3d4463', '#e4e6f0'], chao: true },
    { v: '--aw-ctx-fg', t: 'cor', g: 'menus', l: 'Texto do menu de contexto', d: ['#f5f6fa', '#0a0a0d'] },

    // Logótipo
    { v: 'logotipo', t: 'imagem', g: 'fundo', l: 'Logótipo (URL de imagem)',
      sub: 'Troca o símbolo do canto por uma imagem tua; o favicon fica igual.' },

    // Medidas
    { v: '--aw-zoom', t: 'medida', g: 'escala', l: 'Escala de toda a interface',
      min: 0.75, max: 1.5, step: 0.05, d: 1, u: '', pct: true },
    { v: '--aw-solidez', t: 'medida', g: 'solidez', l: 'Solidez das superfícies',
      min: 0, max: 1, step: 0.05, d: 0, u: '', pct: true },
    { v: '--r', t: 'medida', g: 'forma', l: 'Raio dos cantos pequenos', min: 0, max: 20, step: 1, d: 10, u: 'px' },
    { v: '--r-lg', t: 'medida', g: 'forma', l: 'Raio dos cantos grandes', min: 0, max: 32, step: 1, d: 16, u: 'px' },
    { v: '--content', t: 'medida', g: 'forma', l: 'Largura máxima das linhas', min: 760, max: 1800, step: 20, d: 1180, u: 'px' },
    { v: '--tap', t: 'medida', g: 'forma', l: 'Alvo mínimo de toque', min: 36, max: 64, step: 2, d: 44, u: 'px' },

    // Letra
    { v: '--font', t: 'lista', g: 'letra', l: 'Tipo de letra', d: "'Inter',-apple-system,BlinkMacSystemFont,'Helvetica Neue',Arial,sans-serif",
      opts: [
        ["'Inter',-apple-system,BlinkMacSystemFont,'Helvetica Neue',Arial,sans-serif", 'Inter (padrão)'],
        ["'Space Grotesk','Inter',sans-serif", 'Space Grotesk'],
        ["'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace", 'JetBrains Mono'],
        ["ui-rounded,system-ui,'Segoe UI',Verdana,sans-serif", 'Arredondada do sistema'],
        ["Georgia,'Times New Roman',serif", 'Georgia (serifa)']
      ] }
  ];

  var GRUPOS = [
    { id: 'fundo', l: 'Fundo e imagens' },
    { id: 'texto', l: 'Texto' },
    { id: 'barra', l: 'Barra de pesquisa' },
    { id: 'resultados', l: 'Resultados' },
    { id: 'acentos', l: 'Botões e acentos' },
    { id: 'contornos', l: 'Contornos' },
    { id: 'menus', l: 'Menus' },
    { id: 'escala', l: 'Escala' },
    { id: 'forma', l: 'Formas e larguras' },
    { id: 'letra', l: 'Tipo de letra' }
  ];

  var listeners = [];

  // ---------------------------------------------------------------------
  // Leitura/escrita

  function lerBruto() {
    try {
      var o = JSON.parse(localStorage.getItem(CFG_KEY) || '{}');
      return (o && typeof o === 'object') ? o : {};
    } catch (e) { return {}; }
  }

  // O texto que a pessoa escreve num rótulo é seu, mas nunca vai para o ecrã
  // por `innerHTML`: só `textContent`. Ainda assim limpamos o que não é texto
  // — ângulos agudos e caracteres de controlo são apagados, espaços seguidos
  // viram um só — para que o que se guarda se leia igual em qualquer lado.
  function textoLimpo(s, max) {
    var t = String(s == null ? '' : s).replace(/[<>\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
    return t.slice(0, max || 22);
  }

  // Devolve false quando o browser recusa a escrita — é o que acontece a uma
  // imagem em base64 maior do que o armazenamento local aguenta. Sem isto a
  // escolha ficava aplicada no ecrã e perdida ao recarregar, sem dizer nada.
  function escreverBruto(o) {
    try { localStorage.setItem(CFG_KEY, JSON.stringify(o)); return true; }
    catch (e) { return false; }
  }

  function tema() {
    return root.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  }

  // ---------------------------------------------------------------------
  // Os três modos da aplicação: computador, tablet e telemóvel.
  //
  // Uma posição que fica bem num ecrã largo desforma-se num telemóvel — foi o
  // que se viu — por isso as famílias que guardam *posições* passam a ter um
  // ramo por modo. As cores, as imagens e a letra não: são a mesma identidade em
  // qualquer aparelho e viajam sempre para os três.
  //
  // O ramo do computador fica ao nível de cima do `aw-ui`, onde estas escolhas
  // já viviam. Não é preguiça: tudo o que se fez até hoje foi feito num
  // computador, por isso é esse o valor que o computador deve ter, e assim nada
  // se perde nem há migração que possa correr mal.
  //
  // Os limites batem certo com os que as folhas de estilo já usam: a barra
  // lateral recolhe aos 860 px (`shared.css`) e a sala das Definições passa a
  // uma coluna aos 1100 px, por isso o modo muda perto do sítio onde a própria
  // página já muda de desenho.

  var MODOS = [
    { id: 'pc', l: 'Computador', min: 1100, larg: 0,
      d: 'Janela com 1100 px de largura ou mais.' },
    { id: 'tablet', l: 'Tablet', min: 700, larg: 768,
      d: 'Janela entre 700 e 1099 px de largura.' },
    { id: 'telemovel', l: 'Telemóvel', min: 0, larg: 390,
      d: 'Janela com menos de 700 px de largura.' }
  ];

  // `porModo` é o valor de fábrica da família: verdadeiro nas que guardam
  // posições, falso nas outras. Quem usa pode trocá-las uma a uma no painel
  // «Modos», e só a diferença face a isto é que se guarda.
  var FAMÍLIAS = [
    { id: 'layout', l: 'Posição das peças', i: 'pegar', porModo: true,
      d: 'Logótipo, relógio, navegação, separadores e tema: em que borda ficam e por que ordem.' },
    { id: 'livre', l: 'Elementos movidos à mão', i: 'mover', porModo: true,
      d: 'O que arrastaste e esticaste em cada página.' },
    { id: 'apagados', l: 'Elementos apagados', i: 'remover', porModo: true,
      d: 'O que escondeste em cada página.' },
    { id: 'blocos', l: 'Botões criados', i: 'blocos', porModo: true,
      d: 'A barra de botões novos, com as ações e os programas deles.' },
    { id: 'widgets', l: 'Painel de widgets', i: 'painel', porModo: false,
      d: 'Se está ligado, a largura dele e os widgets escolhidos.' },
    { id: 'medida', l: 'Medidas', i: 'medidas', porModo: false,
      d: 'Escala, solidez, cantos, largura das linhas e alvo de toque.' }
  ];

  // O último modo que esta janela aplicou. Serve só para não repetir trabalho
  // quando a janela muda de tamanho sem mudar de aparelho.
  var últimoModo = '';

  function modo(id) {
    for (var i = 0; i < MODOS.length; i++) if (MODOS[i].id === id) return MODOS[i];
    return null;
  }

  function família(id) {
    for (var i = 0; i < FAMÍLIAS.length; i++) if (FAMÍLIAS[i].id === id) return FAMÍLIAS[i];
    return null;
  }

  function famíliaPorModoDados(o, id) {
    var def = família(id);
    if (!def) return false;
    var p = o.porModo;
    return (p && typeof p[id] === 'boolean') ? p[id] : def.porModo;
  }

  function famíliaPorModo(id) {
    return famíliaPorModoDados(lerBruto(), id);
  }

  function porFamíliaModo(id, separado) {
    var def = família(id);
    if (!def) return false;
    var o = lerBruto();
    if (separado === def.porModo) {
      if (o.porModo) { delete o.porModo[id]; if (!Object.keys(o.porModo).length) delete o.porModo; }
    } else {
      o.porModo = o.porModo || {};
      o.porModo[id] = !!separado;
    }
    var ok = escreverBruto(o);
    aplicar();
    avisar('modo');
    return ok;
  }

  // O modo que a pessoa escolheu ('' quando quer que a janela decida). Fica
  // guardado porque é uma escolha sobre a aplicação toda, não sobre a edição:
  // quem a põe em «Telemóvel» quer ver o telemóvel também fora das Definições.
  function modoEscolhidoDados(o) {
    var m = o.modo;
    return modo(m) ? m : '';
  }

  function modoEscolhido() { return modoEscolhidoDados(lerBruto()); }

  // A largura é a da janela em píxeis CSS, sem dividir pela escala: a escala é
  // uma escolha sobre o tamanho das coisas, não sobre o aparelho em que se está,
  // e um zoom de 150% não transforma um computador num telemóvel.
  //
  // Uma página emoldurada pela sala das Definições é a excepção: ela não é uma
  // janela, é a representação da janela de quem a emoldura, e o quadro é sempre
  // mais estreito do que a sala. Sem o modo herdado, um computador com a janela
  // a 1101 px desenhava o modo tablet dentro da pré-visualização e as posições
  // iam parar ao ramo errado.
  var herdado = '';

  function modoDetetado() {
    if (herdado) return herdado;
    var w = window.innerWidth;
    for (var i = 0; i < MODOS.length; i++) if (w >= MODOS[i].min) return MODOS[i].id;
    return MODOS[MODOS.length - 1].id;
  }

  function modoAtual() { return modoEscolhido() || modoDetetado(); }

  function porModoAtual(id) {
    if (id != null && id !== '' && !modo(id)) return false;
    var o = lerBruto();
    if (!id) delete o.modo; else o.modo = id;
    var ok = escreverBruto(o);
    aplicar();
    avisar('modo');
    return ok;
  }

  // O ramo do estado onde uma família vive neste momento. A ler, um ramo que
  // não exista é um objeto vazio (é o estado de fábrica); a escrever, cria-se.
  function ramoLeitura(o, fam) {
    if (!famíliaPorModoDados(o, fam)) return o;
    var id = modoEscolhidoDados(o) || modoDetetado();
    if (id === 'pc') return o;
    var r = o.modos && o.modos[id];
    return (r && typeof r === 'object') ? r : {};
  }

  function ramoEscrita(o, fam) {
    if (!famíliaPorModoDados(o, fam)) return o;
    var id = modoEscolhidoDados(o) || modoDetetado();
    if (id === 'pc') return o;
    o.modos = o.modos || {};
    if (!o.modos[id] || typeof o.modos[id] !== 'object') o.modos[id] = {};
    return o.modos[id];
  }

  // Estado normalizado: `{ cor: {dark:{}, light:{}}, medida:{}, imagem:{},
  // lista:{}, widgets:{}, layout:{}, livre:{}, blocos:{} }` — já resolvido para
  // o modo em que se está. As cores, as imagens e a lista são sempre as mesmas
  // nos três modos; o resto vem do ramo que a família tiver.
  function cfg() {
    var o = lerBruto();
    return {
      cor: o.cor || {},
      imagem: o.imagem || {},
      lista: o.lista || {},
      medida: ramoLeitura(o, 'medida').medida || {},
      widgets: ramoLeitura(o, 'widgets').widgets || {},
      layout: ramoLeitura(o, 'layout').layout || {},
      livre: ramoLeitura(o, 'livre').livre || {},
      apagados: ramoLeitura(o, 'apagados').apagados || {},
      blocos: ramoLeitura(o, 'blocos').blocos || {}
    };
  }

  // Os widgets do pop-up paralelo vivem fora do catálogo de tokens: não são uma
  // cor nem uma medida, são uma lista escolhida pelo utilizador. Vêm sempre
  // normalizados, para os painéis não terem de adivinhar o que está guardado.
  var WP_LARG = [180, 420];
  var WP_LARG_D = 240;

  function widgets() {
    var w = cfg().widgets || {};
    var itens = Array.isArray(w.itens) ? w.itens : [];
    var limpos = [];
    for (var i = 0; i < itens.length; i++) {
      var it = itens[i];
      if (!it || typeof it.id !== 'string') continue;
      limpos.push({ id: it.id, tam: it.tam === 'p' || it.tam === 'g' ? it.tam : 'm' });
    }
    var larg = Number(w.largura);
    if (!(larg >= WP_LARG[0] && larg <= WP_LARG[1])) larg = WP_LARG_D;
    return { ligado: !!w.ligado, largura: larg, itens: limpos };
  }

  function porWidgets(novo) {
    var o = lerBruto();
    var ramo = ramoEscrita(o, 'widgets');
    var atual = ramo.widgets || {};
    var ligado = novo && 'ligado' in novo ? !!novo.ligado : !!atual.ligado;
    var larg = novo && novo.largura != null ? Number(novo.largura) : Number(atual.largura);
    if (!(larg >= WP_LARG[0] && larg <= WP_LARG[1])) larg = WP_LARG_D;
    var itens = (novo && 'itens' in novo ? novo.itens : atual.itens) || [];

    // Guardam-se só as diferenças face a fábrica, como nas outras secções.
    var w = {};
    if (ligado) w.ligado = true;
    if (larg !== WP_LARG_D) w.largura = Math.round(larg);
    if (itens.length) w.itens = itens;
    if (Object.keys(w).length) ramo.widgets = w; else delete ramo.widgets;
    escreverBruto(podar(o));
    avisar('widgets');
  }

  function porVar(v) {
    for (var i = 0; i < TOKENS.length; i++) if (TOKENS[i].v === v) return TOKENS[i];
    return null;
  }

  // ---------------------------------------------------------------------
  // O que a pessoa moveu ou apagou à mão, e os botões que criou.
  //
  // Ficam dentro do `aw-ui`, ao contrário do `aw-vidro` (as caixas do editor) e
  // do `aw-sala` (as medidas da sala das Definições): estas são escolhas sobre
  // as páginas, por isso «Repor tudo» também as apaga e a contagem da barra de
  // estado as conta. Quem as desenha são o `aw-livre.js` e o `aw-blocos.js`;
  // daqui só sai o estado, sempre normalizado — nada do que vem do
  // armazenamento é tratado como código ou como HTML.

  // Um elemento identifica-se pelo seletor real, o mesmo que o inspetor mostra
  // (`selOf`). Um id numérico de sessão não sobrevive a um recarregar.
  function limparLivre(lista) {
    var limpos = [], i;
    for (i = 0; i < (lista || []).length; i++) {
      var e = lista[i];
      if (!e || typeof e.s !== 'string' || !e.s) continue;
      var x = Math.round(Number(e.x) || 0), y = Math.round(Number(e.y) || 0);
      var w = Number(e.w) > 0 ? Math.round(Number(e.w)) : 0;
      var h = Number(e.h) > 0 ? Math.round(Number(e.h)) : 0;
      if (!x && !y && !w && !h) continue;
      limpos.push({ s: e.s.slice(0, 300), x: x, y: y, w: w, h: h });
    }
    return limpos;
  }

  function livre() {
    var l = cfg().livre || {}, fora = {}, pag;
    for (pag in l) {
      if (!Object.prototype.hasOwnProperty.call(l, pag)) continue;
      var limpos = limparLivre(Array.isArray(l[pag]) ? l[pag] : []);
      if (limpos.length) fora[pag] = limpos;
    }
    return fora;
  }

  // `lista` é a lista toda daquela página — quem chama acrescenta, muda ou tira,
  // e aqui guarda-se só o que resta, para não ficarem páginas vazias a ocupar
  // espaço no armazenamento.
  function porLivre(pag, lista) {
    if (typeof pag !== 'string' || !pag) return false;
    var o = lerBruto();
    var ramo = ramoEscrita(o, 'livre');
    var limpos = limparLivre(lista);
    ramo.livre = ramo.livre || {};
    if (limpos.length) ramo.livre[pag] = limpos; else delete ramo.livre[pag];
    if (!Object.keys(ramo.livre).length) delete ramo.livre;
    var ok = escreverBruto(podar(o));
    avisar('livre');
    return ok;
  }

  // Os elementos que a pessoa apagou. Ficam ao lado dos movidos, pelo seletor
  // real e por página: apagar é uma escolha sobre a página como outra qualquer,
  // por isso «Repor tudo» também a desfaz e a contagem também a conta.
  function limparApagados(lista) {
    var limpos = [], vistos = {}, i;
    for (i = 0; i < (lista || []).length; i++) {
      var s = lista[i];
      if (typeof s !== 'string' || !s) continue;
      s = s.slice(0, 300);
      if (vistos[s]) continue;
      vistos[s] = true;
      limpos.push(s);
    }
    return limpos;
  }

  function apagados() {
    var a = cfg().apagados || {}, fora = {}, pag;
    for (pag in a) {
      if (!Object.prototype.hasOwnProperty.call(a, pag)) continue;
      var limpos = limparApagados(Array.isArray(a[pag]) ? a[pag] : []);
      if (limpos.length) fora[pag] = limpos;
    }
    return fora;
  }

  function porApagados(pag, lista) {
    if (typeof pag !== 'string' || !pag) return false;
    var o = lerBruto();
    var ramo = ramoEscrita(o, 'apagados');
    var limpos = limparApagados(lista);
    ramo.apagados = ramo.apagados || {};
    if (limpos.length) ramo.apagados[pag] = limpos; else delete ramo.apagados[pag];
    if (!Object.keys(ramo.apagados).length) delete ramo.apagados;
    var ok = escreverBruto(podar(o));
    avisar('apagados');
    return ok;
  }

  // As ações de um bloco são uma lista fechada. Não há «correr o texto que está
  // guardado» senão no tipo `codigo`, e esse é escrito pela própria pessoa neste
  // browser — o motor nunca o recebe de fora.
  var BLOCO_TIPOS = ['painel', 'janela', 'pesquisar', 'copiar', 'tema', 'token', 'esconder', 'codigo', 'programa'];

  function iconeExiste(nome) {
    return typeof nome === 'string' && !!nome &&
      (Object.prototype.hasOwnProperty.call(ICONES, nome) || !!porSimbolo(nome));
  }

  // O programa de pilhas: guarda-se só o que o intérprete do aw-blocos conhece,
  // com os tipos certos e os comprimentos presos. É conteúdo da pessoa que corre
  // no browser dela — como o código próprio — mas um JSON vindo de outro sítio
  // não pode meter aqui o que o intérprete não sabe ler.
  //
  // O teto do código é largo de propósito: cortar um programa a meio não é uma
  // limpeza, é estragá-lo — um script com uma folha de estilos dentro passa
  // facilmente os dez mil caracteres e tem de caber inteiro. O que o prende é o
  // armazenamento do browser, não nós; por isso o número é grande mas não é
  // infinito, e o editor diz qual é.
  var CÓDIGO_MÁX = 100000;
  var CSS_MÁX = 20000;

  function textoDe(v, n) {
    if (typeof v === 'string') return v.slice(0, n);
    if (typeof v === 'number' && isFinite(v)) return String(v).slice(0, n);
    return '';
  }

  function númeroDe(v) {
    var n = Number(v);
    return isFinite(n) ? n : 0;
  }

  function limparBlocoDePilha(b, fundo) {
    if (!b || typeof b !== 'object' || typeof b.t !== 'string') return null;
    var o = { t: b.t.slice(0, 20) };
    o.texto = textoDe(b.texto, 500);
    o.alvo = textoDe(b.alvo, 2000);
    o.prop = textoDe(b.prop, 60);
    o.valor = textoDe(b.valor, 500);
    o.etiqueta = textoDe(b.etiqueta, 30);
    o.css = textoDe(b.css, CSS_MÁX);
    o.msg = textoDe(b.msg, 40);
    o.codigo = textoDe(b.codigo, CÓDIGO_MÁX);
    o.onde = b.onde === 'janela' ? 'janela' : 'painel';
    o.s = númeroDe(b.s);
    o.n = númeroDe(b.n);
    if (b.t === 'repete') o.dentro = limparPilhaBlocos(b.dentro, fundo + 1);
    return o;
  }

  function limparPilhaBlocos(lista, fundo) {
    var out = [];
    if (!Array.isArray(lista) || fundo > 4) return out;
    for (var i = 0; i < lista.length && out.length < 200; i++) {
      var o = limparBlocoDePilha(lista[i], fundo);
      if (o) out.push(o);
    }
    return out;
  }

  function limparPilhas(lista) {
    var out = [];
    if (!Array.isArray(lista)) return out;
    for (var i = 0; i < lista.length && out.length < 20; i++) {
      var p = lista[i];
      if (!p || typeof p !== 'object') continue;
      out.push({
        quando: p.quando === 'mensagem' ? 'mensagem' : 'inicia',
        msg: textoDe(p.msg, 40),
        blocos: limparPilhaBlocos(p.blocos, 0)
      });
    }
    return out;
  }

  function limparBlocos(lista) {
    var limpos = [], i;
    for (i = 0; i < (lista || []).length; i++) {
      var it = lista[i];
      if (!it || typeof it !== 'object') continue;
      if (BLOCO_TIPOS.indexOf(it.tipo) < 0) continue;
      var limpo = {
        id: typeof it.id === 'string' && it.id ? it.id.slice(0, 40) : 'bloco-' + (i + 1),
        nome: textoLimpo(it.nome, 26),
        icone: iconeExiste(it.icone) ? it.icone : '',
        tipo: it.tipo,
        alvo: typeof it.alvo === 'string' ? it.alvo.slice(0, it.tipo === 'codigo' ? CÓDIGO_MÁX : 2000) : '',
        valor: typeof it.valor === 'string' ? it.valor.slice(0, 200) : ''
      };
      if (it.tipo === 'programa') limpo.pilhas = limparPilhas(it.pilhas);
      limpos.push(limpo);
    }
    return limpos;
  }

  function blocos() {
    var b = cfg().blocos || {};
    return { itens: limparBlocos(Array.isArray(b.itens) ? b.itens : []) };
  }

  function porBlocos(itens) {
    var o = lerBruto();
    var ramo = ramoEscrita(o, 'blocos');
    var limpos = limparBlocos(itens);
    if (limpos.length) ramo.blocos = { itens: limpos }; else delete ramo.blocos;
    var ok = escreverBruto(podar(o));
    avisar('blocos');
    return ok;
  }

  // ---------------------------------------------------------------------
  // Arrastar e soltar — as peças do shell e a borda onde cada uma vive.
  //
  // O desenho fica noutro ficheiro (aw-layout.js), que é o único que mexe no
  // DOM das páginas; daqui só sai o estado: a ordem das peças e, por peça, a
  // borda, o rótulo e o símbolo escolhidos. Guardam-se apenas as diferenças
  // face a fábrica, como nas cores e nas medidas.

  var BORDAS = ['esquerda', 'cima', 'direita', 'baixo'];
  var BORDA_L = { esquerda: 'Esquerda', cima: 'Cima', direita: 'Direita', baixo: 'Baixo' };

  // Os símbolos são traçados aqui à mão (o motor não vai buscar icones a lado
  // nenhum) e só se aplicam às peças que são ícone + rótulo. O `d` de cada
  // peça aponta para o símbolo de fábrica, para que «alterado» se compare com
  // o que a página mostra quando ninguém mudou nada.
  var SIMBOLOS = [
    { id: 'lupa', l: 'Lupa', d: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3" stroke-linecap="round"/></svg>' },
    { id: 'estrela', l: 'Estrela', d: '<svg viewBox="0 0 24 24"><path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8L12 2z" stroke-linejoin="round"/></svg>' },
    { id: 'marcador', l: 'Marcador', d: '<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4V3z" stroke-linejoin="round"/></svg>' },
    { id: 'engrenagem', l: 'Engrenagem', d: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" stroke-linejoin="round"/></svg>' },
    { id: 'casa', l: 'Casa', d: '<svg viewBox="0 0 24 24"><path d="M3 11l9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10" stroke-linejoin="round"/></svg>' },
    { id: 'grelha', l: 'Grelha', d: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>' },
    { id: 'globo', l: 'Globo', d: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.7 3.8 9S14.5 18.4 12 21c-2.5-2.6-3.8-5.7-3.8-9S9.5 5.6 12 3z"/></svg>' },
    { id: 'relogio', l: 'Relógio', d: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2" stroke-linecap="round"/></svg>' },
    { id: 'raio', l: 'Raio', d: '<svg viewBox="0 0 24 24"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" stroke-linejoin="round"/></svg>' },
    { id: 'coracao', l: 'Coração', d: '<svg viewBox="0 0 24 24"><path d="M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.6l-1-1a5.5 5.5 0 00-7.8 7.8l8.8 8.6 8.8-8.6a5.5 5.5 0 000-7.8z" stroke-linejoin="round"/></svg>' },
    { id: 'lua', l: 'Lua', d: '<svg viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" stroke-linejoin="round"/></svg>' },
    { id: 'sol', l: 'Sol', d: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1" stroke-linecap="round"/></svg>' }
  ];

  function porSimbolo(id) {
    for (var i = 0; i < SIMBOLOS.length; i++) if (SIMBOLOS[i].id === id) return SIMBOLOS[i];
    return null;
  }

  // Devolve o elemento <svg> desenhado a partir do texto do catálogo. Só
  // `insertAdjacentHTML` é que insere marcação aqui, e só com o conteúdo das
  // constantes em cima — nenhum texto escrito pela pessoa passa por isto.
  function svgDe(def, classe) {
    var tmp = document.createElement('div');
    tmp.innerHTML = def.d;
    var svg = tmp.firstElementChild;
    if (svg && classe) svg.setAttribute('class', classe);
    return svg;
  }

  // ---------------------------------------------------------------------
  // Os icones da ferramenta.
  //
  // Traçados à mão aqui, no mesmo traço dos símbolos das peças: 24×24, stroke de
  // 1.6 com ponta redonda e `currentColor`, por isso seguem o tema e a cor do
  // texto sem nenhuma regra em cima. Não há biblioteca nem CDN: a ferramenta
  // trabalha com a net cortada e cada forma é nossa.
  // O nome de cada um é a função do controlo, não a descrição da forma.
  var ICONES = {
    pintar: '<path d="M12 3c0 0 6 6.2 6 10.1a6 6 0 0 1-12 0C6 9.2 12 3 12 3z"/>',
    letra: '<path d="M5 7.5V5h14v2.5M12 5v15M9 20h6"/>',
    medidas: '<rect x="3" y="8" width="18" height="8" rx="1.5"/><path d="M7.5 8v2.6M12 8v3.4M16.5 8v2.6"/>',
    imagens: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.6" cy="10" r="1.4"/>' +
      '<path d="M4 17.4l4.6-4.6 3 3 4-4 4.4 4.4"/>',
    marca: '<rect x="3" y="6" width="18" height="12" rx="3"/><circle cx="9" cy="12" r="2.4"/>' +
      '<path d="M14.4 10.6H18M14.4 13.4H18"/>',
    escala: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
    solidez: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" stroke="none"/>',
    cantos: '<rect x="4" y="4" width="16" height="16" rx="2.5"/>',
    'cantos-grandes': '<rect x="4" y="4" width="16" height="16" rx="7"/>',
    largura: '<path d="M4 5v14M20 5v14M7.6 12h8.8M7.6 12l2.3-2.3M7.6 12l2.3 2.3' +
      'M16.4 12l-2.3-2.3M16.4 12l-2.3 2.3"/>',
    toque: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/>',
    menos: '<path d="M5 12h14"/>',
    mais: '<path d="M12 5v14M5 12h14"/>',
    aplicar: '<path d="M20 6L9 17l-5-5"/>',
    remover: '<path d="M3 6h18M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6' +
      'M8.5 6V4a1.5 1.5 0 0 1 1.5-1.5h4A1.5 1.5 0 0 1 15.5 4v2"/>',
    disco: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
    repor: '<path d="M1 4v6h6"/><path d="M3.5 15a9 9 0 1 0 2.1-9.4L1 10"/>',
    recarregar: '<path d="M23 4v6h-6"/><path d="M20.5 15a9 9 0 1 1-2.1-9.4L23 10"/>',
    fechar: '<path d="M18 6L6 18M6 6l12 12"/>',
    pegar: '<path d="M9 6h.01M9 12h.01M9 18h.01M15 6h.01M15 12h.01M15 18h.01" stroke-width="2.6"/>',
    pontos: '<path d="M5.5 12h.01M12 12h.01M18.5 12h.01" stroke-width="2.8"/>',
    alargar: '<path d="M21 15v6h-6M21 21L13 13"/>',
    auto: '<circle cx="12" cy="12" r="6.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
    imersivo: '<path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3' +
      'M16 21h3a2 2 0 0 0 2-2v-3"/>',
    'fora-de-imersao': '<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>',
    chevron: '<path d="M6 9l6 6 6-6"/>',
    'seta-cima': '<path d="M12 19V5M5.5 11.5L12 5l6.5 6.5"/>',
    'seta-baixo': '<path d="M12 5v14M5.5 12.5L12 19l6.5-6.5"/>',
    blocos: '<rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/>' +
      '<rect x="3" y="14" width="7" height="7" rx="1.4"/><path d="M14 17.5h7M17.5 14v7"/>',
    painel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
    janela: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/>',
    mover: '<path d="M12 4v16M4 12h16"/><path d="M12 4l-2.4 2.4M12 4l2.4 2.4M12 20l-2.4-2.4M12 20l2.4-2.4' +
      'M4 12l2.4-2.4M4 12l2.4 2.4M20 12l-2.4-2.4M20 12l-2.4 2.4"/>',
    codigo: '<path d="M9.5 8.5L6 12l3.5 3.5M14.5 8.5L18 12l-3.5 3.5"/>',
    olho: '<path d="M2.5 12S6 6.5 12 6.5 21.5 12 21.5 12 18 17.5 12 17.5 2.5 12 2.5 12z"/>' +
      '<circle cx="12" cy="12" r="2.6"/>',
    copiar: '<rect x="9" y="9" width="12" height="12" rx="2"/>' +
      '<path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
    apontar: '<path d="M5.5 3.2l13.2 6.9-5.9 1.6-1.7 5.9L5.5 3.2z"/>',
    pc: '<rect x="2.5" y="4.5" width="19" height="12" rx="2"/><path d="M8.5 20.5h7M12 16.5v4"/>',
    tablet: '<rect x="5" y="2.5" width="14" height="19" rx="2.2"/><path d="M10.6 18.4h2.8"/>',
    telemovel: '<rect x="7.5" y="2.5" width="9" height="19" rx="2.2"/><path d="M11 18.4h2"/>',
    modos: '<rect x="2" y="5" width="13" height="9.5" rx="1.8"/><path d="M5.5 18h6M8.5 14.5V18"/>' +
      '<rect x="16.5" y="9" width="5.5" height="12.5" rx="1.4"/><path d="M18.6 19h1.3"/>',
    partilhar: '<circle cx="6.5" cy="12" r="2.8"/><circle cx="17.5" cy="6.2" r="2.8"/>' +
      '<circle cx="17.5" cy="17.8" r="2.8"/><path d="M9 10.7l6-3.2M9 13.3l6 3.2"/>'
  };

  // O <svg> do icone, ou null quando o nome não existe. Aceita também os ids dos
  // símbolos das peças (lupa, globo, lua, sol…), para o tema e a procura na net
  // não desenharem outra vez uma forma que já há.
  function icone(nome, classe) {
    var marca = Object.prototype.hasOwnProperty.call(ICONES, nome) ? ICONES[nome] : null;
    var tmp = document.createElement('div');
    if (marca) {
      tmp.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"' +
        ' stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + marca + '</svg>';
    } else {
      var def = porSimbolo(nome);
      if (!def) return null;
      tmp.innerHTML = def.d;
      var s = tmp.firstElementChild;
      if (s) {
        s.setAttribute('fill', 'none');
        s.setAttribute('stroke', 'currentColor');
        s.setAttribute('stroke-width', '1.6');
        s.setAttribute('stroke-linecap', 'round');
        s.setAttribute('stroke-linejoin', 'round');
        s.setAttribute('aria-hidden', 'true');
      }
    }
    var svg = tmp.firstElementChild;
    if (svg && classe) svg.setAttribute('class', classe);
    return svg;
  }

  // ---------------------------------------------------------------------
  // A medalha com o nome do controlo.
  //
  // As filas da ferramenta deixaram de ter a legenda escrita ao lado do deslize:
  // o nome vive no `aria-label`, que o leitor de ecrã lê sempre, e nesta medalha,
  // que aparece quando o ponteiro pára em cima ou quando se chega por teclado. É
  // desenhada por nós e não o `title` do browser porque tem de levar as cores do
  // tema escolhido, e o CSS injeta-se à parte: a página de pesquisa não carrega
  // a folha comum das outras quatro.
  var CSS_FERRAMENTA = [
    '.aw-dica{position:fixed;z-index:2147483600;display:none;pointer-events:none;padding:5px 9px;',
    'background:var(--bg-elevated);border:1px solid var(--border);border-radius:var(--r);color:var(--text);',
    'font-family:var(--font);font-size:11.5px;line-height:1.35;white-space:nowrap;max-width:min(340px,92vw);',
    'overflow:hidden;text-overflow:ellipsis;box-shadow:0 8px 22px rgba(0,0,0,.35)}',
    '.aw-dica[data-v="1"]{display:block}',
    '[data-aw-arrasto] *{user-select:none}'
  ].join('\n');

  var camadaDica = null, timerDica = null;

  function mostrarDica(alvo, texto) {
    if (!alvo || !texto) return;
    if (!camadaDica) {
      var estilo = document.createElement('style');
      estilo.id = 'aw-ferramenta-css';
      estilo.textContent = CSS_FERRAMENTA;
      document.head.appendChild(estilo);
      camadaDica = document.createElement('div');
      camadaDica.className = 'aw-dica';
      camadaDica.setAttribute('aria-hidden', 'true');
      document.body.appendChild(camadaDica);
    }
    camadaDica.textContent = texto;
    camadaDica.setAttribute('data-v', '1');
    var r = alvo.getBoundingClientRect();
    // Põe-se por cima, que é onde o ponteiro não a tapa; se não couber, vai para
    // baixo. Nunca se escreve fora da janela, mesmo dentro do iframe estreito.
    var cima = r.top - camadaDica.offsetHeight - 8;
    if (cima < 4) cima = r.bottom + 8;
    var esq = r.left + r.width / 2 - camadaDica.offsetWidth / 2;
    camadaDica.style.left = Math.max(4, Math.min(esq, window.innerWidth - camadaDica.offsetWidth - 4)) + 'px';
    camadaDica.style.top = Math.max(4, Math.min(cima, window.innerHeight - camadaDica.offsetHeight - 4)) + 'px';
  }

  function esconderDica() {
    window.clearTimeout(timerDica);
    if (camadaDica) camadaDica.setAttribute('data-v', '0');
  }

  // `texto` pode ser uma função: é assim que um controlo cujo nome muda (o tema,
  // por exemplo) fica ligado uma só vez em vez de acumular ouvintes novos a cada
  // desenho.
  function ligarDica(nó, texto) {
    if (!nó || !texto) return nó;
    var ler = typeof texto === 'function' ? texto : function () { return texto; };
    var abrir = function (atraso) {
      window.clearTimeout(timerDica);
      timerDica = window.setTimeout(function () { mostrarDica(nó, ler()); }, atraso);
    };
    nó.addEventListener('pointerenter', function () { abrir(320); });
    nó.addEventListener('pointerleave', esconderDica);
    nó.addEventListener('focus', function () { abrir(0); });
    nó.addEventListener('blur', esconderDica);
    // Num ecrã táctil não há ponteiro que pare em cima: a medalha vem com o
    // toque, um pouco mais devagar para não saltar em cada carregar normal.
    nó.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'mouse') abrir(450); });
    nó.addEventListener('pointerup', esconderDica);
    return nó;
  }

  // ---------------------------------------------------------------------
  // O gesto de puxar, um só para as duas salas.
  //
  // A regra das unidades é a mesma em qualquer documento: as caixas que se medem
  // são visuais e o `zoom` da página multiplica-as, por isso tudo se divide por
  // `escala()` — que vale 1 na sala das Definições, onde a escala está desligada
  // por escolha, e vale o que a folha disser dentro da pré-visualização.
  // `começar` lê o estado no instante do toque, `mover` recebe os passos em
  // unidades da folha, `acabar` guarda.
  function cabo(nó, começar, mover, acabar) {
    var activo = false, z = 1, x0 = 0, y0 = 0;
    nó.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      activo = true;
      z = escala() || 1;
      x0 = e.clientX / z;
      y0 = e.clientY / z;
      nó.setAttribute('data-a', '1');
      root.setAttribute('data-aw-arrasto', '1');
      esconderDica();
      if (começar) começar();
      try { nó.setPointerCapture(e.pointerId); } catch (err) {}
    });
    nó.addEventListener('pointermove', function (e) {
      if (!activo) return;
      mover((e.clientX / z) - x0, (e.clientY / z) - y0);
    });
    var soltar = function (e) {
      if (!activo) return;
      activo = false;
      nó.removeAttribute('data-a');
      root.removeAttribute('data-aw-arrasto');
      try { nó.releasePointerCapture(e.pointerId); } catch (err) {}
      if (acabar) acabar();
    };
    nó.addEventListener('pointerup', soltar);
    nó.addEventListener('pointercancel', soltar);
    return nó;
  }

  var PAGINAS = ['index.html', 'explorar.html', 'guardados.html', 'definicoes.html', 'aw-search.html'];
  var COM_NAV = ['index.html', 'explorar.html', 'guardados.html', 'definicoes.html'];

  // As peças são o que está sempre presente ao redor das páginas: a moldura,
  // não o conteúdo. Cada uma diz em que páginas existe (`p`) — o painel das
  // Definições mostra isso em vez de prometer uma peça que a página não tem.
  var PCAS = [
    { id: 'logotipo', l: 'Logótipo', b: 'esquerda', p: PAGINAS, d: 'A marca, que leva ao início.' },
    { id: 'relogio', l: 'Relógio', b: 'esquerda', p: PAGINAS, d: 'A hora local, no canto.' },
    { id: 'pesquisar', l: 'Pesquisar', b: 'esquerda', p: COM_NAV, s: 'lupa', d: 'Ícone de navegação para a página de início.' },
    { id: 'explorar', l: 'Explorar', b: 'esquerda', p: COM_NAV, s: 'estrela', d: 'Ícone de navegação para o Explorar.' },
    { id: 'guardados', l: 'Guardados', b: 'esquerda', p: COM_NAV, s: 'marcador', d: 'Ícone de navegação para os itens guardados.' },
    { id: 'definicoes', l: 'Definições', b: 'esquerda', p: COM_NAV, s: 'engrenagem', d: 'Ícone de navegação para as Definições.' },
    { id: 'abas', l: 'Separadores guardados', b: 'cima', p: PAGINAS, d: 'O mosaico das últimas páginas guardadas.' },
    { id: 'tema', l: 'Interruptor do tema', b: 'cima', p: PAGINAS, d: 'Escuro e claro, num clique.' }
  ];

  function peca(id) {
    for (var i = 0; i < PCAS.length; i++) if (PCAS[i].id === id) return PCAS[i];
    return null;
  }

  function ordemPadrao() {
    var s = '';
    for (var i = 0; i < PCAS.length; i++) s += PCAS[i].id + (i + 1 < PCAS.length ? ',' : '');
    return s.split(',');
  }

  // Estado sempre completo: uma peça desconhecida desaparece (era de outra
  // versão desta lista) e uma que falte vem para o fim, na borda de fábrica.
  // Os rótulos nunca são limpos ao ler: só `porLayout()` limpa, para que o que
  // está guardado seja sempre o que se escreveu outra vez.
  function layout() {
    var L = cfg().layout || {};
    var guardadaB = L.borda || {}, guardadaR = L.rotulo || {}, guardadaS = L.simbolo || {};
    var ordem = [], vistos = {}, i;
    var bruta = Array.isArray(L.ordem) ? L.ordem : [];
    for (i = 0; i < bruta.length; i++) {
      if (peca(bruta[i]) && !vistos[bruta[i]]) { ordem.push(bruta[i]); vistos[bruta[i]] = true; }
    }
    for (i = 0; i < PCAS.length; i++) {
      if (!vistos[PCAS[i].id]) { ordem.push(PCAS[i].id); vistos[PCAS[i].id] = true; }
    }
    var bordas = {}, rotulos = {}, simbolos = {};
    for (i = 0; i < ordem.length; i++) {
      var id = ordem[i], tok = peca(id);
      bordas[id] = BORDAS.indexOf(guardadaB[id]) >= 0 ? guardadaB[id] : tok.b;
      rotulos[id] = typeof guardadaR[id] === 'string' && guardadaR[id] ? guardadaR[id] : tok.l;
      simbolos[id] = porSimbolo(guardadaS[id]) || porSimbolo(tok.s);
    }
    return { ordem: ordem, borda: bordas, rotulo: rotulos, simbolo: simbolos };
  }

  // Escreve o layout completo devolvendo só o que difere de fábrica.
  function porLayout(novo) {
    var o = lerBruto();
    var ramo = ramoEscrita(o, 'layout');
    var ordem = [], borda = {}, rotulo = {}, simbolo = {}, i;
    var vistos = {};
    for (i = 0; i < (novo.ordem || []).length; i++) {
      var id = novo.ordem[i], tok = peca(id);
      if (!tok || vistos[id]) continue;
      vistos[id] = true;
      ordem.push(id);
      var b = (novo.borda || {})[id];
      if (b && b !== tok.b) borda[id] = b;
      var r = (novo.rotulo || {})[id];
      r = textoLimpo(r, 22);
      if (r && r !== tok.l) rotulo[id] = r;
      var s = (novo.simbolo || {})[id];
      if (s && porSimbolo(s) && s !== tok.s) simbolo[id] = s;
    }
    for (i = 0; i < PCAS.length; i++) if (!vistos[PCAS[i].id]) ordem.push(PCAS[i].id);

    // Forma canónica: as peças agrupadas por borda, cada borda com a sequência
    // que lhe deram. O que se vê é só isso — a interligação entre bordas não
    // significa nada e não tinha de ficar guardada, porque encheria o estado de
    // diferenças que nenhuma pessoa consegue encontrar nem repor. Funciona com o
    // catálogo tal como está escrito em cima, que já vem agrupado por borda.
    var porBorda = {}, canónica = [], id2, b2;
    for (i = 0; i < ordem.length; i++) {
      id2 = ordem[i];
      b2 = borda[id2] || peca(id2).b;
      (porBorda[b2] = porBorda[b2] || []).push(id2);
    }
    for (i = 0; i < BORDAS.length; i++) canónica = canónica.concat(porBorda[BORDAS[i]] || []);
    ordem = canónica;

    var L = {};
    if (ordem.join(',') !== ordemPadrao().join(',')) L.ordem = ordem;
    if (Object.keys(borda).length) L.borda = borda;
    if (Object.keys(rotulo).length) L.rotulo = rotulo;
    if (Object.keys(simbolo).length) L.simbolo = simbolo;
    if (Object.keys(L).length) ramo.layout = L; else delete ramo.layout;
    var guardado = escreverBruto(podar(o));
    aplicar();
    avisar('layout');
    return guardado;
  }

  // Devolver uma peça ao estado de fábrica: a borda, o rótulo e o símbolo
  // apagados, e o lugar na ordem retomado à volta de quem lá ficava — sem
  // desmandar a ordem que a pessoa pôs nas outras peças.
  function reporPeca(id) {
    if (!peca(id)) return true;
    var atual = layout();
    var sem = atual.ordem.filter(function (x) { return x !== id; });
    var base = ordemPadrao();
    var depois = null, i;
    for (i = base.indexOf(id) + 1; i < base.length; i++) {
      if (sem.indexOf(base[i]) >= 0) { depois = base[i]; break; }
    }
    var ordem = [];
    for (i = 0; i < sem.length; i++) {
      if (sem[i] === depois) ordem.push(id);
      ordem.push(sem[i]);
    }
    if (ordem.indexOf(id) < 0) ordem.push(id);

    var borda = {}, rotulo = {}, simbolo = {};
    for (i = 0; i < atual.ordem.length; i++) {
      var p = atual.ordem[i];
      if (p === id) continue;
      if (atual.borda[p] !== peca(p).b) borda[p] = atual.borda[p];
      if (atual.rotulo[p] !== peca(p).l) rotulo[p] = atual.rotulo[p];
      if (atual.simbolo[p] && atual.simbolo[p].id !== peca(p).s) simbolo[p] = atual.simbolo[p].id;
    }
    return porLayout({ ordem: ordem, borda: borda, rotulo: rotulo, simbolo: simbolo });
  }

  function padrao(tok, th) {
    if (tok.t === 'cor') return tok.d[th === 'light' ? 1 : 0];
    return tok.d;
  }

  function alfaPadrao(tok, th) {
    if (!tok.a) return 1;
    return tok.a[th === 'light' ? 1 : 0];
  }

  // Valor efectivamente em uso (o que a página mostra), para a interface poder
  // apresentar o estado correcto seja qual for o tema activo.
  function valor(v) {
    var tok = porVar(v);
    if (!tok) return null;
    var th = tema(), c = cfg();
    if (tok.t === 'cor') {
      var guardado = (c.cor[th] || {})[v];
      return guardado == null ? corCompleta(tok, th) : guardado;
    }
    if (tok.t === 'imagem') return c.imagem[v] == null ? '' : c.imagem[v];
    if (tok.t === 'lista') return c.lista[v] == null ? tok.d : c.lista[v];
    var m = c.medida[v];
    return m == null ? tok.d : m;
  }

  // A cor de fábrica de um token translúcido é devolvida em rgba(), para que a
  // interface mostre o alfa real em vez de uma cor opaca que a página não usa.
  function corCompleta(tok, th) {
    var a = alfaPadrao(tok, th);
    if (a >= 1) return padrao(tok, th);
    return paraRgba(padrao(tok, th), a);
  }

  // ---------------------------------------------------------------------
  // Cores: hex <-> rgba

  function paraRgb(cor) {
    var s = String(cor).trim();
    var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
    if (m) {
      var h = m[1];
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      var n = parseInt(h, 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
    }
    var r = /^rgba?\(([^)]+)\)$/i.exec(s);
    if (r) {
      var p = r[1].split(/[,\s/]+/).filter(function (x) { return x !== ''; });
      if (p.length >= 3) return [num(p[0]), num(p[1]), num(p[2]), p.length > 3 ? parseFloat(p[3]) : 1];
    }
    return null;
  }

  function num(x) {
    if (/%$/.test(x)) return Math.round(parseFloat(x) * 2.55);
    return Math.round(parseFloat(x));
  }

  function two(n) {
    var s = Math.max(0, Math.min(255, n)).toString(16);
    return s.length < 2 ? '0' + s : s;
  }

  function paraHex(cor) {
    var rgb = paraRgb(cor);
    if (!rgb) return null;
    return '#' + two(rgb[0]) + two(rgb[1]) + two(rgb[2]);
  }

  function paraRgba(cor, alfa) {
    var h = paraHex(cor);
    if (!h) return null;
    if (alfa >= 1) return h;
    var rgb = paraRgb(h);
    return 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + (Math.round(alfa * 100) / 100) + ')';
  }

  // A cor que uma tinta translúcida teria se o chão estivesse logo por baixo.
  function sobreChao(tinta, chao, a) {
    return 'rgb(' + Math.round(a * tinta[0] + (1 - a) * chao[0]) + ',' +
      Math.round(a * tinta[1] + (1 - a) * chao[1]) + ',' +
      Math.round(a * tinta[2] + (1 - a) * chao[2]) + ')';
  }

  // O chão das superfícies: a cor de fundo do tema, sem transparência nenhuma.
  function chaoDe(c, th) {
    var guardado = (c.cor[th] || {})['--bg'];
    return paraHex(guardado == null ? corCompleta(porVar('--bg'), th) : guardado) || '#000000';
  }

  // A Solidez não levanta a tinta: levanta o chão. Uma superfície translúcida
  // passa a pintar-se com a cor que teria sobre o fundo do tema e com o mínimo
  // de opacidade pedido. Assim, com uma imagem por baixo, o painel escurece
  // para a cor do interface em vez de ficar um véu da cor dele próprio — que
  // era o que acontecia quando só se subia o alfa.
  function soalho(cor, solidez, chao) {
    var rgb = paraRgb(cor);
    if (!rgb) return cor;
    var a = rgb[3] == null ? 1 : rgb[3];
    if (a >= solidez) return cor;
    var c = paraRgb(chao) || [0, 0, 0, 1];
    var tinta = sobreChao(rgb, c, a);
    var base = paraRgb(tinta);
    return 'rgba(' + base[0] + ',' + base[1] + ',' + base[2] + ',' +
      (Math.round(solidez * 100) / 100) + ')';
  }

  // Devolve `{hex, alfa}` a partir do que está guardado (ou de fábrica).
  // Toda a superfície que a Solidez pode piso ter tem deslize de transparência,
  // mesmo que de fábrica seja opaca: é assim que se manda a imagem de fundo
  // aparecer por baixo de um cartão sem sair do interface.
  function decompor(v) {
    var tok = porVar(v), th = tema();
    var actual = valor(v);
    var rgb = paraRgb(actual);
    if (!rgb) return { hex: '#000000', alfa: 1, opaca: true };
    return { hex: paraHex(actual), alfa: rgb[3] == null ? 1 : Math.round(rgb[3] * 100) / 100,
      opaca: !tok.a && !tok.chao };
  }

  // ---------------------------------------------------------------------
  // Imagens: só deixamos passar URLs que o CSS aguenta sem rebentar a regra.

  function urlSegura(u) {
    var s = String(u || '').trim();
    if (!s) return '';
    if (!/^(https?:\/\/[^\s"'\\]+|data:image\/[a-z+]+;base64,[a-z0-9+/=]+)$/i.test(s)) return null;
    return s.replace(/\\/g, '%5C').replace(/"/g, '%22');
  }

  // ---------------------------------------------------------------------
  // Vidro (viewport) em píxeis de layout.
  //
  // O «zoom» do CSS amplia o que já está desenhado: as unidades vw/vh e as
  // coordenadas dos eventos continuam em píxeis de janela, enquanto os
  // elementos fixos se medem em píxeis de layout. Sem esta conversão, um menu
  // colocado a 150 % cairia fora do ecrã.
  // Quantas vezes este documento está realmente ampliado. Lê-se da folha e não
  // da escolha guardada, porque há documentos fora do desenho: a sala das
  // Definições tem a escala desligada — a escala é uma escolha sobre as páginas,
  // não sobre a ferramenta que as desenha. Uma sala que se amplia a si mesma
  // empurra a pré-visualização para fora do ecrã.
  function escala() {
    var z = NaN;
    try { z = Number(window.getComputedStyle(root).zoom); } catch (e) {}
    if (!(z > 0)) z = Number(cfg().medida && cfg().medida['--aw-zoom']);
    return z > 0 ? z : 1;
  }

  function medirVidro() {
    var z = escala();
    root.style.setProperty('--aw-vw', (window.innerWidth / z) + 'px');
    root.style.setProperty('--aw-vh', (window.innerHeight / z) + 'px');
  }

  function vidro() {
    return { w: window.innerWidth / escala(), h: window.innerHeight / escala(), z: escala() };
  }

  window.addEventListener('resize', medirVidro);

  // Uma janela que passa um destes limites mudou de aparelho — e com o aparelho
  // muda o ramo do estado que se lê. Sem isto a página ficava com as posições do
  // modo anterior até alguém mexer numa cor.
  window.addEventListener('resize', function () {
    if (modoAtual() === últimoModo) return;
    aplicar();
    avisar('modo');
  });

  // ---------------------------------------------------------------------
  // Aplicação

  function aplicar() {
    var st = root.style, i, tok, c = cfg(), th = tema();
    // O modo em uso fica à vista no <html>: as folhas de estilo e os painéis
    // desenhados por JS podem precisar de saber em que aparelho se está sem
    // voltar a medir a janela.
    var m = modoAtual();
    root.setAttribute('data-aw-modo', m);
    últimoModo = m;
    var solidez = Number(c.medida['--aw-solidez']);
    if (!(solidez > 0)) solidez = 0;
    var chao = solidez > 0 ? chaoDe(c, th) : null;

    for (i = 0; i < TOKENS.length; i++) st.removeProperty(TOKENS[i].v);

    for (i = 0; i < TOKENS.length; i++) {
      tok = TOKENS[i];
      if (tok.t === 'cor') {
        var cor = (c.cor[th] || {})[tok.v];
        var tem = cor != null && paraRgb(cor);
        if (tem && solidez > 0 && tok.chao) cor = soalho(cor, solidez, chao);
        if (tem) st.setProperty(tok.v, cor);
        // Sem escolha da pessoa mas com solidez a pedir-se, é o valor de
        // fábrica que se levanta — senão o piso só bateria nas cores alteradas.
        else if (solidez > 0 && tok.chao) st.setProperty(tok.v, soalho(corCompleta(tok, th), solidez, chao));
      } else if (tok.t === 'medida') {
        var m = c.medida[tok.v];
        if (m != null) st.setProperty(tok.v, String(m) + (tok.u || ''));
      } else if (tok.t === 'lista') {
        var li = c.lista[tok.v];
        if (li) st.setProperty(tok.v, li);
      }
    }

    var fundo = urlSegura(c.imagem['--bg-img']);
    if (fundo) st.setProperty('--bg-img', 'url("' + fundo + '")');

    var zoom = c.medida['--aw-zoom'];
    st.setProperty('--aw-zoom', zoom == null ? '1' : String(zoom));
    medirVidro();

    aplicarLogotipo(c.imagem['logotipo']);
  }

  function aplicarLogotipo(u) {
    var limpa = urlSegura(u);
    if (!limpa) return;
    var por = function () {
      var imgs = document.querySelectorAll('.aw-logo img');
      for (var i = 0; i < imgs.length; i++) {
        imgs[i].src = limpa;
        imgs[i].removeAttribute('srcset');
      }
      var fav = document.querySelector('link[rel="icon"]');
      if (fav) fav.href = limpa;
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', por);
    else por();
  }

  // Muda uma coisa de uma peça de cada vez. Quem edita — o painel das
  // Definições ou o modo de arrasto dentro da pré-visualização — não tem de
  // reconstruir o estado todo: passa a peça, o campo e o valor novo. O campo
  // «ordem» serve os arrastos que só trocam de lugar dentro da mesma borda.
  function porPeca(id, campo, novo, ordemForcada) {
    var atual = layout(), i;
    if (!peca(id)) return false;
    var borda = {}, rotulo = {}, simbolo = {};
    for (i = 0; i < atual.ordem.length; i++) {
      var p = atual.ordem[i];
      borda[p] = atual.borda[p];
      rotulo[p] = atual.rotulo[p];
      simbolo[p] = atual.simbolo[p] ? atual.simbolo[p].id : '';
    }
    if (campo === 'borda') {
      if (BORDAS.indexOf(novo) < 0) return false;
      borda[id] = novo;
    } else if (campo === 'rotulo') {
      rotulo[id] = novo;
    } else if (campo === 'simbolo') {
      if (!porSimbolo(novo)) return false;
      simbolo[id] = novo;
    } else if (campo !== 'ordem') {
      return false;
    }
    return porLayout({ ordem: ordemForcada || atual.ordem, borda: borda, rotulo: rotulo, simbolo: simbolo });
  }

  // A ordem global é a lista de todas as peças; cada borda mostra as que lhe
  // pertencem, pela ordem que têm nessa lista global. Por isso «pôr no lugar k
  // da borda» se traduz em «inserir mesmo antes da peça que ia a seguir k»,
  // seja qual for o lugar que essa peça ocupa na lista toda.
  function lugarNaBorda(id, bordaAlvo, indice, atual) {
    var sem = atual.ordem.filter(function (x) { return x !== id; });
    var noAlvo = sem.filter(function (x) { return atual.borda[x] === bordaAlvo; });
    var antes = indice >= 0 && indice < noAlvo.length ? noAlvo[indice] : null;
    var ordem = [];
    for (var i = 0; i < sem.length; i++) {
      if (antes && sem[i] === antes) ordem.push(id);
      ordem.push(sem[i]);
    }
    if (ordem.indexOf(id) < 0) ordem.push(id);
    return ordem;
  }

  function moverPeca(id, bordaAlvo, indice) {
    var atual = layout();
    if (!peca(id) || BORDAS.indexOf(bordaAlvo) < 0) return false;
    return porPeca(id, 'borda', bordaAlvo, lugarNaBorda(id, bordaAlvo, indice, atual));
  }

  // Mudar de borda sem perder o lugar que a peça tinha na fila de origem: a
  // peça passa para o fim da nova borda.
  function paraBorda(id, bordaAlvo) {
    return moverPeca(id, bordaAlvo, 999);
  }

  // ↑ e ↓ do painel: mesmo sítio, outro lugar entre os vizinhos da borda.
  // Constrói a lista nova a partir da antiga, com o id tirado e metido em
  // `pos` — assim funciona tanto a descer (antes de) como a subir (depois de).
  function trocarOrdem(id, passo) {
    var atual = layout();
    if (!peca(id)) return false;
    var naBorda = atual.ordem.filter(function (x) { return atual.borda[x] === atual.borda[id]; });
    var antes = naBorda.indexOf(id);
    var depois = Math.max(0, Math.min(naBorda.length - 1, antes + passo));
    if (depois === antes) return true;
    var sem = atual.ordem.filter(function (x) { return x !== id; });
    var k = sem.indexOf(naBorda[depois]);
    var ordem = sem.slice();
    ordem.splice(depois > antes ? k + 1 : k, 0, id);
    return porPeca(id, 'ordem', null, ordem);
  }

  // ---------------------------------------------------------------------
  // Alterações

  // Cada estado que sai leva um número que só cresce, e quem recebe ignora tudo o
  // que for mais velho do que o último que aplicou. Sem isto, duas escritas
  // seguidas — o que um arrasto faz a cada píxel — chegavam à pré-visualização
  // pela ordem em que foram postas na fila, e era a mais antiga a ficar por
  // último no `localStorage`, que é o mesmo dos dois lados: a escolha acabada de
  // fazer desaparecia sem que ninguém a tivesse apagado.
  function versão() {
    var v = Date.now() * 1000 + (seq = (seq + 1) % 1000);
    if (v <= vistoV) v = vistoV + 1;
    vistoV = v;
    return v;
  }

  function avisar(origem, v) {
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](origem); } catch (e) {}
    }
    // O estado anda por mensagem, e nos dois sentidos: entre a pré-visualização
    // e o painel das Definições o evento `storage` não chega (medido: uma escrita
    // dentro do iframe não disparava qualquer storage no pai), por isso quem
    // está emoldurado também fala com quem o emoldura.
    var dados = { aw: MSG, cfg: localStorage.getItem(CFG_KEY) || '{}', tema: tema(),
      modo: modoDetetado(), v: v || versão() };
    eco = dados.cfg + '|' + dados.tema;
    var alvos = [], f;
    var frames = document.querySelectorAll('iframe');
    for (f = 0; f < frames.length; f++) alvos.push(frames[f].contentWindow);
    if (window.parent !== window) alvos.push(window.parent);
    for (f = 0; f < alvos.length; f++) {
      try { alvos[f].postMessage(dados, window.location.origin); } catch (e) {}
    }
  }

  // Diz aos documentos emoldurados em que aparelho se está, sem avisar os
  // ouvintes daqui: quem chama só quer passar a palavra lá para dentro, não
  // voltar a desenhar esta página. Usa-se quando o quadro acaba de carregar e
  // quando a janela muda de tamanho — as duas alturas em que o documento de
  // dentro ficaria a medir a largura dele, que não é a da janela de ninguém.
  function dizerModo() {
    var dados = { aw: MSG, cfg: localStorage.getItem(CFG_KEY) || '{}', tema: tema(),
      modo: modoDetetado(), v: versão() };
    var frames = document.querySelectorAll('iframe'), f;
    for (f = 0; f < frames.length; f++) {
      try { frames[f].contentWindow.postMessage(dados, window.location.origin); } catch (e) {}
    }
  }

  function definir(v, novo) {
    var tok = porVar(v);
    if (!tok) return;
    var o = lerBruto();
    // As cores, as imagens e a letra são dos três modos: ficam sempre ao nível de
    // cima. As medidas podem estar separadas por modo, e aí vão para o ramo.
    o.cor = o.cor || {}; o.imagem = o.imagem || {}; o.lista = o.lista || {};
    var th = tema();

    if (tok.t === 'cor') {
      o.cor[th] = o.cor[th] || {};
      if (novo == null || novo === '' || novo === padrao(tok, th)) delete o.cor[th][v];
      else o.cor[th][v] = novo;
    } else if (tok.t === 'imagem') {
      if (!novo) delete o.imagem[v]; else o.imagem[v] = novo;
    } else if (tok.t === 'lista') {
      if (!novo || novo === tok.d) delete o.lista[v]; else o.lista[v] = novo;
    } else {
      var ramo = ramoEscrita(o, 'medida');
      ramo.medida = ramo.medida || {};
      if (novo == null || novo === '' || Number(novo) === Number(tok.d)) delete ramo.medida[v];
      else ramo.medida[v] = Number(novo);
    }
    podar(o);
    var guardado = escreverBruto(o);
    // Se o browser recusou a escrita, aplicar() releu o que está guardado: o
    // ecrã volta ao estado verdadeiro em vez de ficar com uma escolha que não existe.
    aplicar();
    avisar(v);
    return guardado;
  }

  // Define cor a partir de hex + alfa, guardando apenas o que difere de fábrica.
  function definirCor(v, hex, alfa) {
    var tok = porVar(v);
    if (!tok || tok.t !== 'cor') return;
    var th = tema();
    var completa = paraRgba(hex, alfa == null ? 1 : alfa);
    var o = lerBruto();
    o.cor = o.cor || {}; o.cor[th] = o.cor[th] || {};
    if (completa === corCompleta(tok, th)) delete o.cor[th][v];
    else o.cor[th][v] = completa;
    podar(o);
    escreverBruto(o);
    aplicar();
    avisar(v);
  }

  // Um grupo que ficou sem diferenças já não é uma diferença: sem isto, repor a
  // última cor deixava `{"cor":{"light":{}}}` agarrado ao armazenamento. Só as
  // cores têm o segundo nível (por tema); nos outros grupos o valor é a própria
  // diferença, e perder-se-ia uma medida `0` se aqui se cortasse pelo vazio.
  // Os ramos dos modos podam-se da mesma maneira, e um ramo que ficou vazio
  // desaparece — senão `aw-ui` enchia-se de `{"modos":{"tablet":{}}}`.
  function podarRamo(r) {
    var grupos = ['cor', 'imagem', 'lista', 'medida'], i, k;
    for (i = 0; i < grupos.length; i++) {
      var g = r[grupos[i]];
      if (!g) continue;
      for (k in g) if (g[k] && typeof g[k] === 'object' && !Object.keys(g[k]).length) delete g[k];
      if (!Object.keys(g).length) delete r[grupos[i]];
    }
    return r;
  }

  function podar(o) {
    podarRamo(o);
    if (o.modos) {
      for (var m in o.modos) {
        if (!Object.prototype.hasOwnProperty.call(o.modos, m)) continue;
        if (!modo(m)) { delete o.modos[m]; continue; }
        podarRamo(o.modos[m]);
        if (!Object.keys(o.modos[m]).length) delete o.modos[m];
      }
      if (!Object.keys(o.modos).length) delete o.modos;
    }
    return o;
  }

  function repor(v) {
    var tok = porVar(v);
    if (!tok) return;
    var o = lerBruto();
    if (tok.t === 'cor') { o.cor = o.cor || {}; if (o.cor[tema()]) delete o.cor[tema()][v]; }
    else if (tok.t === 'imagem') { o.imagem = o.imagem || {}; delete o.imagem[v]; }
    else if (tok.t === 'lista') { o.lista = o.lista || {}; delete o.lista[v]; }
    else { var ramo = ramoEscrita(o, 'medida'); ramo.medida = ramo.medida || {}; delete ramo.medida[v]; }
    podar(o);
    escreverBruto(o);
    aplicar();
    avisar(v);
  }

  function reporTudo() {
    try { localStorage.removeItem(CFG_KEY); } catch (e) {}
    aplicar();
    avisar('*');
  }

  // ---------------------------------------------------------------------
  // Tema claro/escuro — era de cada página; passa a ser daqui, para as cores
  // por tema serem lidas com o tema já certo.

  function definirTema(id) {
    var novo = id === 'light' ? 'light' : '';
    if (novo) root.setAttribute('data-theme', 'light');
    else root.removeAttribute('data-theme');
    try { localStorage.setItem(THEME_KEY, novo); } catch (e) {}
    aplicar();
    avisar('tema');
  }

  // ---------------------------------------------------------------------
  // Sincronia entre páginas e com a pré-visualização

  // O último estado que este documento emitiu ou aplicou. É com ele que se
  // compara o que chega, e não com o `localStorage`: os dois lados vêem o mesmo
  // armazenamento, por isso uma cor mudança dentro da pré-visualização já lá
  // estava quando a mensagem chegou ao painel — medida pelo armazenamento, o
  // painel nunca se mexia.
  var eco = '';
  var seq = 0, vistoV = 0, vistoModoV = 0;

  window.addEventListener('storage', function (e) {
    if (e.key !== CFG_KEY && e.key !== THEME_KEY) return;
    var guardado = '';
    try { guardado = localStorage.getItem(CFG_KEY) || '{}'; } catch (err) {}
    if (guardado + '|' + tema() === eco) return;
    aplicar();
    avisar('externo');
  });

  window.addEventListener('message', function (e) {
    if (!e.data || e.data.aw !== MSG) return;
    if (e.origin !== window.location.origin) return;
    // O modo vem antes do estado e tem a sua própria guarda: uma janela que
    // passa de 1101 px para 1099 px muda de aparelho sem mudar uma única cor, e
    // a mensagem traria o mesmo `cfg` de sempre — a guarda do eco deitaria o modo
    // fora e a pré-visualização ficava no aparelho antigo.
    if (window.parent !== window && typeof e.data.modo === 'string') {
      var idm = modo(e.data.modo) ? e.data.modo : '';
      var vm = Number(e.data.v) || 0;
      if (idm !== herdado && (!vm || vm > vistoModoV)) {
        if (vm) vistoModoV = vm;
        herdado = idm;
        aplicar();
        avisar('modo');
      }
    }
    // O estado viaja como texto, porque é assim que se lê do armazenamento: um
    // objeto ao lado do `cfg` escreveria «[object Object]» na chave e perdia
    // todas as escolhas desta página.
    if (typeof e.data.cfg !== 'string') return;
    // Sem esta guarda, cada mensagem disparava a outra em sentido contrário: um
    // vai-e-vem entre a página e a pré-visualização que nunca parava.
    var chave = e.data.cfg + '|' + e.data.tema;
    if (chave === eco) return;
    // E sem esta, uma mensagem mais antiga — posta na fila antes de uma escrita
    // que já aconteceu — voltava a escrever o estado velho por cima do novo.
    var v = Number(e.data.v) || 0;
    if (v && v <= vistoV) return;
    if (v) vistoV = v;
    var claro = e.data.tema === 'light';
    try { if (localStorage.getItem(CFG_KEY) !== e.data.cfg) localStorage.setItem(CFG_KEY, e.data.cfg); } catch (err) {}
    if (claro) root.setAttribute('data-theme', 'light');
    else root.removeAttribute('data-theme');
    try { if (localStorage.getItem(THEME_KEY) !== (claro ? 'light' : '')) localStorage.setItem(THEME_KEY, claro ? 'light' : ''); } catch (err) {}
    aplicar();
    // Avisados aqui é o que faz as peças mudarem de borda na pré-visualização
    // quando quem decidiu foi o painel das Definições — e o que faz o painel
    // mostrar o que se acabou de decidir dentro da pré-visualização. Vai com a
    // versão recebida, não com uma nova: é para chegar a um terceiro frame, não
    // para voltar a quem já a conhece.
    avisar('externo', v);
  });

  // ---------------------------------------------------------------------
  // Interruptor de tema (#g-theme-toggle) — é o mesmo em todas as páginas.
  // O ícone acompanha o tema mesmo quando a mudança vem de outro sítio (as
  // Definições, outra separadora do browser).

  var ICONE_TEMA = {
    dark: '<path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"/>',
    light: '<circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" fill="none"/>'
  };

  function ligarAlternador() {
    var botao = document.getElementById('g-theme-toggle');
    var icone = document.getElementById('g-theme-icon');
    if (!botao || !icone) return;
    var pinta = function () { icone.innerHTML = ICONE_TEMA[tema()]; };
    pinta();
    botao.addEventListener('click', function () { definirTema(tema() === 'light' ? '' : 'light'); });
    listeners.push(pinta);
  }

  // Arranque: tema + cores antes de qualquer pintura.
  var temaGuardado = '';
  try { temaGuardado = localStorage.getItem(THEME_KEY) || ''; } catch (e) {}
  if (temaGuardado === 'light') root.setAttribute('data-theme', 'light');
  else root.removeAttribute('data-theme');
  aplicar();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ligarAlternador);
  else ligarAlternador();

  window.AwConfig = {
    TOKENS: TOKENS,
    GRUPOS: GRUPOS,
    tema: tema,
    valor: valor,
    decompor: decompor,
    escala: escala,
    vidro: vidro,
    definir: definir,
    definirCor: definirCor,
    repor: repor,
    reporTudo: reporTudo,
    definirTema: definirTema,
    aplicar: aplicar,
    padrao: padrao,
    alfaPadrao: alfaPadrao,
    corCompleta: corCompleta,
    urlSegura: urlSegura,
    widgets: widgets,
    porWidgets: porWidgets,
    WP_LARG: WP_LARG,
    WP_LARG_D: WP_LARG_D,
    PCAS: PCAS,
    PAGINAS: PAGINAS,
    BORDAS: BORDAS,
    BORDA_L: BORDA_L,
    SIMBOLOS: SIMBOLOS,
    ICONES: ICONES,
    peca: peca,
    porSimbolo: porSimbolo,
    svgDe: svgDe,
    icone: icone,
    ligarDica: ligarDica,
    esconderDica: esconderDica,
    cabo: cabo,
    textoLimpo: textoLimpo,
    ordemPadrao: ordemPadrao,
    layout: layout,
    porLayout: porLayout,
    porPeca: porPeca,
    moverPeca: moverPeca,
    trocarOrdem: trocarOrdem,
    lugarNaBorda: lugarNaBorda,
    reporPeca: reporPeca,
    livre: livre,
    porLivre: porLivre,
    apagados: apagados,
    porApagados: porApagados,
    blocos: blocos,
    porBlocos: porBlocos,
    MODOS: MODOS,
    FAMÍLIAS: FAMÍLIAS,
    modo: modo,
    família: família,
    modoEscolhido: modoEscolhido,
    modoDetetado: modoDetetado,
    modoAtual: modoAtual,
    porModoAtual: porModoAtual,
    famíliaPorModo: famíliaPorModo,
    porFamíliaModo: porFamíliaModo,
    dizerModo: dizerModo,
    BLOCO_TIPOS: BLOCO_TIPOS,
    limiteCódigo: CÓDIGO_MÁX,
    onChange: function (fn) { listeners.push(fn); },
    contagem: function () {
      var o = lerBruto(), n = 0, k, i;

      // Cada elemento levado à mão, cada elemento apagado e cada bloco criado
      // contam como uma escolha: são decisões da pessoa sobre a página, como uma
      // cor ou uma borda. Uma família separada por modo conta nos três ramos —
      // as escolhas do telemóvel existem mesmo quando se está a olhar para o
      // computador, e escondê-las da contagem seria dizer que não estão guardadas.
      function contarFamília(r, fam) {
        var t = 0, p;
        if (!r) return 0;
        if (fam === 'layout') {
          var L = r.layout || {};
          return Object.keys(L.borda || {}).length + Object.keys(L.rotulo || {}).length +
            Object.keys(L.simbolo || {}).length + (L.ordem ? 1 : 0);
        }
        if (fam === 'livre' || fam === 'apagados') {
          var g = r[fam] || {};
          for (p in g) {
            if (!Object.prototype.hasOwnProperty.call(g, p)) continue;
            t += (fam === 'livre' ? limparLivre(g[p]) : limparApagados(g[p])).length;
          }
          return t;
        }
        if (fam === 'blocos') return limparBlocos((r.blocos || {}).itens).length;
        if (fam === 'widgets') {
          var w = r.widgets || {};
          return (w.ligado || (w.itens && w.itens.length)) ? 1 : 0;
        }
        if (fam === 'medida') return Object.keys(r.medida || {}).length;
        return 0;
      }

      for (k in (o.cor || {})) {
        if (Object.prototype.hasOwnProperty.call(o.cor, k)) n += Object.keys(o.cor[k] || {}).length;
      }
      n += Object.keys(o.imagem || {}).length + Object.keys(o.lista || {}).length;

      for (i = 0; i < FAMÍLIAS.length; i++) {
        var f = FAMÍLIAS[i];
        if (!famíliaPorModoDados(o, f.id)) { n += contarFamília(o, f.id); continue; }
        n += contarFamília(o, f.id);
        for (var j = 0; j < MODOS.length; j++) {
          if (MODOS[j].id === 'pc') continue;
          n += contarFamília(o.modos && o.modos[MODOS[j].id], f.id);
        }
      }
      if (o.modo) n++;
      n += Object.keys(o.porModo || {}).length;
      return n;
    }
  };
})();
