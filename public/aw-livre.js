/* aw-livre.js — os elementos que a pessoa levou para outro sítio ou apagou.
 *
 * Qualquer coisa que esteja numa página pode ser arrastada. O motor guarda, por
 * página, o seletor do elemento e o deslocamento que a pessoa lhe deu, e volta a
 * aplicá-lo quando a página abre — na pré-visualização das Definições e na
 * página a sério, porque é o mesmo ficheiro nos dois sítios.
 *
 * Também se pode apagar: o elemento fica escondido e o seletor guardado na mesma
 * lista por página, e «Mostrar outra vez» devolve-o. Esconde-se em vez de se tirar
 * do DOM porque a página tem scripts ligados ao que lá está — arrancar um nó
 * partia-os sem maneira de os refazer.
 *
 * O deslocamento é um `transform: translate(…)`, não uma posição absoluta: o
 * elemento continua no fluxo, o lugar dele fica onde estava, e o resto da página
 * não se desarruma por causa do gesto. Esticar escreve `width`/`height`, que é o
 * que uma pessoa espera quando puxa uma alça — e, num item flex, também o
 * `flex-basis` desse eixo, porque sem isso é o pai que continua a mandar na
 * medida e a alça não faz nada.
 *
 * Os números são píxeis da folha. Com `html{zoom}` a crescer a interface toda, o
 * que se mede (`getBoundingClientRect`) é visual e o que se escreve não é, por
 * isso quem arrasta divide pela escala antes de guardar.
 *
 * Não há aqui nada que venha da rede: lê-se o `localStorage` e escreve-se no
 * DOM. Um seletor inválido é ignorado, não rebenta a página.
 */
(function () {
  'use strict';

  var C = window.AwConfig;
  if (!C) return;

  var CSS = [
    /* Enquanto se está a escolher o que mover, tudo o que já foi movido fica */
    /* marcado: sem isto a pessoa arrasta outra vez o que já arrastou e não dá */
    /* por isso. */
    'html[data-aw-livre-modo="1"] [data-aw-livre="1"]{outline:1px dashed var(--plasma-1);outline-offset:2px}',
    'html[data-aw-livre-modo="1"] [data-aw-livre-alvo="1"]{outline:2px solid var(--plasma-1);outline-offset:2px;cursor:grab}'
    /* Um elemento apagado some-se mesmo, dentro e fora do editor: mostrá-lo como */
    /* fantasma enquanto se edita fazia a página parecer diferente do que é. O que */
    /* resta dele é a linha na lista do painel, com o botão para o devolver. */
  ].join('\n');

  // O que este documento tem aplicado agora, para se poder desfazer sem deixar
  // rasto: um estilo inline escrito por nós não se distingue do que já lá estava.
  var tocados = [];
  var observador = null, timer = 0, aAplicar = false, suspenso = false;

  function pagina() { return window.location.pathname; }

  // A identidade é o seletor real, o mesmo que o inspetor mostra. Um id
  // numérico de sessão (o que o inspetor remoto usa) não sobrevive a um
  // recarregar, e um elemento sem id não tem outra maneira de ser reconhecido.
  function selDe(nó) {
    return window.AwInspect && window.AwInspect.selOf ? window.AwInspect.selOf(nó) : '';
  }

  function desfazer() {
    // De trás para a frente: quando o mesmo elemento foi tocado duas vezes (movido
    // e apagado, por exemplo), o que interessa é o estado que estava lá antes da
    // primeira.
    for (var i = tocados.length - 1; i >= 0; i--) {
      var t = tocados[i];
      if (!t.nó.isConnected) continue;
      var s = t.nó.style;
      s.transform = t.antes.transform;
      s.position = t.antes.position;
      s.display = t.antes.display;
      s.width = t.antes.width;
      s.height = t.antes.height;
      s.flexGrow = t.antes.flexGrow;
      s.flexShrink = t.antes.flexShrink;
      s.flexBasis = t.antes.flexBasis;
      // Devolver cada propriedade a vazio deixa `style=""` num elemento que não
      // tinha atributo nenhum, e isso vê-se no inspetor: não é o estado em que a
      // página o tinha.
      if (!t.antes.tinhaStyle && !s.cssText) t.nó.removeAttribute('style');
      t.nó.removeAttribute('data-aw-livre');
      t.nó.removeAttribute('data-aw-apagado');
    }
    tocados = [];
  }

  // A dimensão que o pai flex decide, se decidir alguma: `null` quando o elemento
  // não é item de um contentor flex. Numa fila o flex manda na largura, numa
  // coluna na altura.
  function eixoFlex(nó) {
    var pai = nó.parentElement;
    if (!pai) return null;
    var dp = window.getComputedStyle(pai);
    if (dp.display !== 'flex' && dp.display !== 'inline-flex') return null;
    var dir = dp.flexDirection || 'row';
    return dir.indexOf('column') === 0 ? 'h' : 'w';
  }

  // Escreve a geometria no elemento. É o único sítio do projeto que mexe nestes
  // estilos por causa de um elemento movido.
  function escrever(nó, e) {
    var s = nó.style;
    var d = window.getComputedStyle(nó);
    // `transform` não se aplica a um elemento inline: sem isto o gesto não fazia
    // nada e a pessoa ficava a olhar para um cursor de arrasto mudo.
    if (d.display === 'inline') s.display = 'inline-block';
    // `relative` só quando o elemento não tem posição nenhuma: escrever isto por
    // cima de um `absolute` da página desarrumava o que já estava certo.
    if (d.position === 'static') s.position = 'relative';
    s.transform = 'translate(' + (Math.round(Number(e.x) || 0)) + 'px,' + (Math.round(Number(e.y) || 0)) + 'px)';
    var w = Number(e.w) > 0 ? Math.round(Number(e.w)) : 0;
    var h = Number(e.h) > 0 ? Math.round(Number(e.h)) : 0;
    if (w) s.width = w + 'px';
    if (h) s.height = h + 'px';
    // Um item flex mede-se pelo `flex-basis` e não pelo `width`: sem tirar o eixo
    // das mãos do pai, esticar a barra de pesquisa escrevia 551px e o ecrã
    // continuava a mostrar 651px — a alça mexia-se e a página não.
    var eixo = eixoFlex(nó), v = eixo === 'w' ? w : eixo === 'h' ? h : 0;
    if (eixo && v) {
      s.flexGrow = '0';
      s.flexShrink = '0';
      s.flexBasis = v + 'px';
    }
    nó.setAttribute('data-aw-livre', '1');
  }

  // O estado inline que estava lá antes de escrevermos seja o que for: sem ele não
  // há maneira de devolver o elemento à página sem deixar rasto.
  function registar(nó) {
    var s = nó.style;
    tocados.push({
      nó: nó,
      antes: {
        transform: s.transform, position: s.position, display: s.display,
        width: s.width, height: s.height,
        flexGrow: s.flexGrow, flexShrink: s.flexShrink, flexBasis: s.flexBasis,
        tinhaStyle: nó.hasAttribute('style')
      }
    });
  }

  function pôr(nó, e) {
    registar(nó);
    escrever(nó, e);
  }

  // Apagar é esconder, não tirar do DOM: o elemento continua lá, com o seletor que
  // o identifica, e «Mostrar outra vez» devolve-o sem que a página precise de ser
  // reconstruída. Tirá-lo do DOM partia os scripts que a página tem ligados a ele.
  function esconder(nó) {
    registar(nó);
    nó.style.display = 'none';
    nó.setAttribute('data-aw-apagado', '1');
  }

  // Há elementos que não se podem apagar sem perder a maneira de os devolver: o
  // `body` é a página toda, e o editor e a barra dos blocos são o sítio de onde se
  // repõe o que se apagou. O motor recusa-os mesmo que o seletor venha guardado,
  // e diz porquê — «não se pode» sem razão deixa a pessoa a carregar em vão. A
  // razão vem em minúscula e sem ponto final: quem a mostra é que a fraseia.
  function recusa(nó) {
    if (!nó || nó.nodeType !== 1) return 'não há elemento nenhum para apagar';
    var t = String(nó.tagName).toLowerCase();
    if (t === 'html' || t === 'body') return 'é a página inteira, e sem ela não ficava nada para ver';
    if (nó.id === 'aw-blocos') return 'é a barra dos botões que criaste, que se tira na aba Blocos';
    // Nem o que contém o editor: apagar um antepassado da barra ou do painel
    // escondia também o sítio de onde se pede para devolver.
    if (nó.querySelector && nó.querySelector('.aw-ed, .aw-ed-p, .aw-ed-c, .aw-ed-lv')) {
      return 'contém o editor, e com ele o sítio de onde se repõe o que se apagou';
    }
    var p = nó;
    while (p && p.nodeType === 1) {
      if (p.classList && (p.classList.contains('aw-ed') || p.classList.contains('aw-ed-p') ||
        p.classList.contains('aw-ed-c') || p.classList.contains('aw-ed-pega') ||
        p.classList.contains('aw-ed-lv'))) return 'é parte do editor, não da página';
      p = p.parentNode;
    }
    return '';
  }

  function podeApagar(nó) { return !recusa(nó); }

  // Enquanto se arrasta, o que está no ecrã ainda não está guardado: escreve-se
  // diretamente, sem registar o estado anterior (o registo já foi feito quando o
  // elemento foi aplicado, ou será feito ao soltar).
  function provisório(nó, e) {
    if (!nó) return;
    if (nó.getAttribute('data-aw-livre') !== '1') pôr(nó, e);
    else escrever(nó, e);
  }

  function aplicar() {
    if (suspenso) return;
    aAplicar = true;
    desfazer();
    var lista = C.livre()[pagina()] || [], i;
    for (i = 0; i < lista.length; i++) {
      var e = lista[i], nó = null;
      try { nó = document.querySelector(e.s); } catch (err) { continue; }
      if (nó && nó.nodeType === 1) pôr(nó, e);
    }
    // Os apagados vão depois dos movidos: um elemento que foi movido e depois
    // apagado fica com as duas coisas, e o que se vê é o desaparecimento.
    var fora = C.apagados ? (C.apagados()[pagina()] || []) : [];
    for (i = 0; i < fora.length; i++) {
      var ap = nóDe(fora[i]);
      if (ap && podeApagar(ap)) esconder(ap);
    }
    aAplicar = false;
  }

  // ---------------------------------------------------------------------
  // O que aparece depois
  //
  // Os resultados de uma pesquisa desenham-se quando a rede responde, muito
  // depois de a página ter arrancado. Sem isto, um elemento movido dentro deles
  // voltava ao sítio assim que a lista fosse redesenhada.
  function observar() {
    if (observador || !document.body || typeof MutationObserver === 'undefined') return;
    observador = new MutationObserver(function () {
      if (aAplicar || suspenso) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(aplicar, 200);
    });
    // Só `childList`: escrever estilos e o atributo `data-aw-livre` também são
    // mutações, e observá-las punha o motor a reagir ao que ele próprio fez.
    observador.observe(document.body, { childList: true, subtree: true });
  }

  // ---------------------------------------------------------------------
  // Escrita — sempre a lista toda daquela página

  function lista() {
    return C.livre()[pagina()] || [];
  }

  function gravar(sel, geo) {
    if (!sel) return false;
    var tudo = lista(), i, achado = false;
    for (i = 0; i < tudo.length; i++) {
      if (tudo[i].s !== sel) continue;
      tudo[i] = {
        s: sel,
        x: Math.round(Number(geo.x) || 0),
        y: Math.round(Number(geo.y) || 0),
        w: Number(geo.w) > 0 ? Math.round(Number(geo.w)) : 0,
        h: Number(geo.h) > 0 ? Math.round(Number(geo.h)) : 0
      };
      achado = true;
    }
    if (!achado) tudo.push({
      s: sel,
      x: Math.round(Number(geo.x) || 0),
      y: Math.round(Number(geo.y) || 0),
      w: Number(geo.w) > 0 ? Math.round(Number(geo.w)) : 0,
      h: Number(geo.h) > 0 ? Math.round(Number(geo.h)) : 0
    });
    return C.porLivre(pagina(), tudo);
  }

  function repor(sel) {
    var tudo = [], i, listaAtual = lista();
    for (i = 0; i < listaAtual.length; i++) if (listaAtual[i].s !== sel) tudo.push(listaAtual[i]);
    return C.porLivre(pagina(), tudo);
  }

  function reporTudo() {
    if (C.porApagados) C.porApagados(pagina(), []);
    return C.porLivre(pagina(), []);
  }

  // ---------------------------------------------------------------------
  // Apagar e devolver

  function apagadosLista() {
    return C.apagados ? (C.apagados()[pagina()] || []) : [];
  }

  // Devolve `false` quando o motor recusa o elemento — o editor precisa de saber,
  // para dizer à pessoa o que aconteceu em vez de a deixar a carregar em vão.
  // Quem chama tem de ter o motor a ouvir (não suspenso): é o `onChange` da
  // escrita que volta a aplicar e esconde o elemento à vista.
  function apagar(sel) {
    if (!sel || !C.porApagados) return false;
    var nó = nóDe(sel);
    if (!nó || !podeApagar(nó)) return false;
    var tudo = apagadosLista();
    if (tudo.indexOf(sel) < 0) tudo.push(sel);
    return C.porApagados(pagina(), tudo);
  }

  function mostrar(sel) {
    if (!sel || !C.porApagados) return false;
    var tudo = [], i, listaAtual = apagadosLista();
    for (i = 0; i < listaAtual.length; i++) if (listaAtual[i] !== sel) tudo.push(listaAtual[i]);
    return C.porApagados(pagina(), tudo);
  }

  function apagado(nó) {
    if (!nó || !nó.getAttribute) return false;
    return nó.getAttribute('data-aw-apagado') === '1';
  }

  // O elemento que um seletor apagado aponta. Pode não existir: o conteúdo de uma
  // página muda, e o que não está lá agora volta a ser apagado quando aparecer.
  function nóDe(sel) {
    var nó = null;
    try { nó = document.querySelector(sel); } catch (e) { nó = null; }
    return nó && nó.nodeType === 1 ? nó : null;
  }

  function de(nó) {
    var sel = selDe(nó), i, tudo = lista();
    for (i = 0; i < tudo.length; i++) if (tudo[i].s === sel) return tudo[i];
    return null;
  }

  // A geometria em vigor. As medidas que nunca foram escritas vêm do tamanho que
  // se vê, porque esticar começa daí e não de zero; o deslocamento que nunca foi
  // escrito é zero, que é onde o elemento realmente está.
  function geometria(nó) {
    var e = de(nó) || { x: 0, y: 0, w: 0, h: 0 };
    if (!nó) return { x: 0, y: 0, w: 0, h: 0 };
    var w = Number(e.w) || 0, h = Number(e.h) || 0;
    if (!(w > 0) || !(h > 0)) {
      var r = nó.getBoundingClientRect();
      var k = C.escala ? C.escala() : 1;
      if (!(w > 0)) w = Math.round(r.width / k);
      if (!(h > 0)) h = Math.round(r.height / k);
    }
    return { x: Number(e.x) || 0, y: Number(e.y) || 0, w: w, h: h };
  }

  // ---------------------------------------------------------------------
  function arrancar() {
    var estilo = document.createElement('style');
    estilo.id = 'aw-livre-css';
    estilo.textContent = CSS;
    (document.head || document.documentElement).appendChild(estilo);
    aplicar();
    observar();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arrancar);
  else arrancar();

  // Uma escolha feita do outro lado — o painel das Definições, ou «Repor tudo» —
  // chega por mensagem e tem de se ver aqui também.
  C.onChange(function () { aplicar(); });

  window.AwLivre = {
    pagina: pagina,
    selDe: selDe,
    lista: lista,
    de: de,
    geometria: geometria,
    gravar: gravar,
    provisório: provisório,
    repor: repor,
    reporTudo: reporTudo,
    apagados: apagadosLista,
    apagar: apagar,
    mostrar: mostrar,
    apagado: apagado,
    nóDe: nóDe,
    podeApagar: podeApagar,
    recusa: recusa,
    aplicar: aplicar,
    // Enquanto se arrasta, o que está no ecrã é mais verdadeiro do que o que
    // está guardado: o observador e o `onChange` ficam calados até se soltar.
    suspender: function (v) { suspenso = !!v; if (!suspenso) aplicar(); },
    aAplicar: function () { return aAplicar; }
  };
})();
