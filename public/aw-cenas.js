/* O controlador de cenas de fundo. É o único dono do <canvas id="aw-mar">:
   trata do tamanho, do ciclo de animação, do tema, do sinal de «há fotografia
   escolhida» (`--bg-img` inline no `html`) e da troca de cena. Cada cena — mar,
   cidade, floresta — é um módulo que se regista aqui com
   `AwCenas.registrar(id, cena)`, e a escolha fica guardada em `aw-cena`.

   Contrato de uma cena:
     { id, nome, linha, ceu: { claro, escuro },
       criar(canvas, ctx) -> { preparar(largura, altura, tema), frame(agora), destruir?() } }

   A cena pode também vir escrita à mão na folha «Personalizar» (`aw-codigo`):
   aceita-se o objeto com `return` e a expressão sozinha, e o `criar()` pode
   devolver tanto o objeto acima como a sua própria animação com uma função de
   parar — essa função é chamada quando a cena troca, para não ficar a pintar
   por trás das outras. Ver `compilarCodigo`.

   O degradê de chão (`--ceu`) e a linha de água (`--aw-linha`) de cada cena são
   escritos num `<style>` próprio, nunca no estilo do `html` — porque o `html`
   é vigiado por um MutationObserver, e escrever lá dentro fechar-se-ia num ciclo.
   É o mesmo truque que `aw-mar.js` já usava: quem manda no fundo é o `--bg-img`
   inline (a fotografia); sem ele, `--bg-img:var(--ceu)` cai no degradê da cena. */
(function () {
  'use strict';
  var root = document.documentElement;
  var canvas = document.getElementById('aw-mar');
  if (!canvas) return;
  var ctx = canvas.getContext('2d');

  var CENA_KEY = 'aw-cena';
  var cenas = {}, ordem = [];
  var idAtivo = 'mar';
  try { idAtivo = localStorage.getItem(CENA_KEY) || 'mar'; } catch (e) {}
  /* A cena tal como estava guardada, antes de qualquer módulo se registar. Serve
     ao código do fundo: ele chega mais tarde (é assíncrono) e, quando aparece,
     tem de poder reclamar o lugar que `aw-cena` já lhe dava. */
  var idGuardado = idAtivo;

  /* ---- a cor do motor ----
     Um punhado de presets que pintam o acento de toda a app: o disco de
     submeter, o realce da selecção, o foco da barra, os botões-ia. Escreve
     --plasma-1/2/3 e --gradient num <style> próprio (nunca no `html`, que o
     MutationObserver vigia), por isso aplica-se em todas as páginas a partir
     de `aw-acento`. O preset «padrao» é exatamente a casa azul→violeta. */
  var ACENTO_KEY = 'aw-acento';
  var ACENTOS = [
    { id: 'padrao', nome: 'Padrao', p1: '#3aa4ff', p2: '#b06bff', p3: '#ffb43e' },
    { id: 'azul', nome: 'Azul', p1: '#2f86e6', p2: '#2f86e6', p3: '#66b3ff' },
    { id: 'violeta', nome: 'Violeta', p1: '#8a5cf0', p2: '#8a5cf0', p3: '#c4a5ff' },
    { id: 'verde', nome: 'Verde', p1: '#2fa96b', p2: '#2fa96b', p3: '#66d69a' },
    { id: 'ambar', nome: 'Ambar', p1: '#e0952f', p2: '#e0952f', p3: '#ffc46b' },
    { id: 'vermelho', nome: 'Vermelho', p1: '#e0492f', p2: '#e0492f', p3: '#ff8a6b' },
    { id: 'ciano', nome: 'Ciano', p1: '#1fa8c9', p2: '#1fa8c9', p3: '#66d6ea' }
  ];
  var acentoAtivo = 'padrao';
  try { acentoAtivo = localStorage.getItem(ACENTO_KEY) || 'padrao'; } catch (e) {}
  var paletaAtiva = -1;
  try { paletaAtiva = parseInt(localStorage.getItem('aw-paleta'), 10); if (isNaN(paletaAtiva)) paletaAtiva = -1; } catch (e) {}
  function acento() {
    for (var i = 0; i < ACENTOS.length; i++) if (ACENTOS[i].id === acentoAtivo) return ACENTOS[i];
    return ACENTOS[0];
  }
  function aplicarAcento() {
    var a = acento();
    folhaA.textContent = ':root{--plasma-1:' + a.p1 + ';--plasma-2:' + a.p2 +
      ';--plasma-3:' + a.p3 + ';--gradient:linear-gradient(135deg,' + a.p1 + ',' + a.p2 + ')}';
  }
  function mudarAcento(id) {
    var a = null;
    for (var i = 0; i < ACENTOS.length; i++) if (ACENTOS[i].id === id) a = ACENTOS[i];
    if (!a || id === acentoAtivo) return;
    acentoAtivo = id;
    try { localStorage.setItem(ACENTO_KEY, id); } catch (e) {}
    aplicarAcento();
    atualizarPincel();
  }

  /* ---- o fundo a cor ----
     Um terceiro modo de fundo, ao lado das cenas e da fotografia: uma cor chata
     em toda a app. Não se desenha nada — o canvas esconde-se e o `--ceu` passa a
     um degradê de um só tom, que é o que o `body` já pinta por `--bg-img`. A foto
     (inline `--bg-img` no `html`) continua a vencer; escolher uma cena limpa a cor.
     Há duas formas de o preencher:
       - «cores normais»: um tom solto, só o fundo (`aw-cor`, o valor é o hex).
       - «paletas 2×2»: um esquema completo (`aw-paleta`, o índice). A célula
         preta nunca vai para o fundo — o fundo é um tom profundo derivado da
         tinta; as outras cores tematizam a barra lateral. Escolher uma limpa a
         cor solta; clicar de novo na ativa apaga o esquema. */
  var COR_KEY = 'aw-cor';
  var PALETA_KEY = 'aw-paleta';
  var CORES = ['#1b2735', '#2a9d8f', '#264653', '#4a4e69',
    '#6b705c', '#9a8c98', '#a47c75', '#e9c46a', '#f4a261', '#e76f51', '#c9ada7'];
  var PALETAS = [
    { nome: 'RedBerry', cores: ['#000000', '#7b8cde', '#a4197f', '#f0568a'] },
    { nome: 'Couple', cores: ['#000000', '#c9c9d0', '#4a3f52', '#8a8093'] },
    { nome: 'Cherry', cores: ['#000000', '#c8a2b8', '#3a2a22', '#a08a6a'] },
    { nome: 'King', cores: ['#000000', '#b5cf9a', '#2b3a67', '#9b6fc4'] },
    { nome: 'Atmosphere', cores: ['#000000', '#c9c2d6', '#3f4a3f', '#8fb3a0'] }
  ];
  var corFundo = null;
  try { corFundo = localStorage.getItem(COR_KEY) || null; } catch (e) {}
  function guardarCor() {
    try { if (corFundo) localStorage.setItem(COR_KEY, corFundo); else localStorage.removeItem(COR_KEY); } catch (e) {}
  }
  function limparPaleta() {
    paletaAtiva = -1;
    try { localStorage.removeItem(PALETA_KEY); } catch (e) {}
  }
  function fundoAtivo() { return paletaAtiva >= 0 || !!(corFundo && corFundo.toLowerCase() !== '#000000'); }
  /* Cor: hex → rgb → hsl → luminância relativa. Serve para (a) tirar de uma
     paleta a matiz com que se pinta um céu profundo (nunca carvão morto) e (b)
     decidir se o fundo é escuro, caso em que o logótipo e o texto têm de ficar
     brancos. */
  function hexRgb(hex) {
    hex = hex.replace('#', '');
    if (hex.length === 3) hex = hex.split('').map(function (x) { return x + x; }).join('');
    var n = parseInt(hex, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function hslDe(hex) {
    var c = hexRgb(hex), r = c[0] / 255, g = c[1] / 255, b = c[2] / 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, h = 0, s = 0, l = (mx + mn) / 2;
    if (d) {
      s = d / (1 - Math.abs(2 * l - 1));
      if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
      h *= 60; if (h < 0) h += 360;
    }
    return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
  }
  function lum(hex) {
    var c = hexRgb(hex).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  /* O ceu de uma matiz: os mesmos degraus verticais das cenas (céu a clarear
     para o horizonte, chão a afundar-se), mas pintados pela cor da paleta — é
     o que tira o «seco» a um fundo de um tom chato. */
  function ceuDe(h) {
    return 'linear-gradient(180deg,' +
      'hsl(' + h + ',34%,30%) 0%,' +
      'hsl(' + h + ',40%,23%) 42%,' +
      'hsl(' + h + ',44%,19%) 62%,' +
      'hsl(' + h + ',38%,13%) 84%,' +
      'hsl(' + h + ',32%,10%) 100%)';
  }
  /* O `--ceu` do fundo a cor: **nunca preto**, nunca cor morta nem ácido. A
     paleta pinta um degradê vertical atmosférico com a sua matiz; a cor solta
     usa o próprio hex, clareado no topo e afundado na base para não ficar
     seca. Devolve null quando o fundo é uma cena. */
  function fundoCSS() {
    if (paletaAtiva >= 0 && PALETAS[paletaAtiva]) {
      return ceuDe(hslDe(PALETAS[paletaAtiva].cores[2]).h);
    }
    if (corFundo && corFundo.toLowerCase() !== '#000000') {
      var h = hslDe(corFundo), s = Math.max(Math.min(h.s, 62), 26);
      return 'linear-gradient(180deg,hsl(' + h.h + ',' + s + '%,' + Math.min(h.l + 14, 88) + '%) 0%,' +
        'hsl(' + h.h + ',' + s + '%,' + h.l + '%) 55%,' +
        'hsl(' + h.h + ',' + s + '%,' + Math.max(h.l - 12, 6) + '%) 100%)';
    }
    return null;
  }
  /* O fundo atual é escuro? `true`/`false` com cor ativa, `null` sem ela (a
     cena/foto seguem o tema). Com paleta é sempre escuro (tom profundo). */
  function fundoEscuro() {
    if (paletaAtiva >= 0 && PALETAS[paletaAtiva]) return true;
    if (corFundo && corFundo.toLowerCase() !== '#000000') return lum(corFundo) < 0.42;
    return null;
  }
  /* O tom da paleta para o vidro da barra lateral, com α: o degradê de trás
     respira através dele — vidro fosco sobre ceu, como nas cenas. */
  function veuCores(h, luz, sat, alfa) {
    return 'hsla(' + h + ',' + sat + '%,' + luz + '%,' + alfa + ')';
  }
  /* As cores de uma paleta são o tema da barra lateral: `--aw-veu` (o corpo do
     vidro, translúcido), `--aw-tinta`/`--aw-tinta-suave` (o texto) e
     `--aw-veu-borda` (bordas, relógio, hover). Sem paleta, nada é escrito e a
     barra segue o tema normal. */
  function temaCSS() {
    if (paletaAtiva < 0 || !PALETAS[paletaAtiva]) return '';
    var c = PALETAS[paletaAtiva].cores;
    var h = hslDe(c[2]).h, hm = hslDe(c[3]).h;
    return '--aw-veu:' + veuCores(h, 26, 36, .5) + ';--aw-veu-borda:' + veuCores(hm, 48, 34, .5) +
      ';--aw-tinta:' + c[1] + ';--aw-tinta-suave:color-mix(in srgb,' + c[1] + ' 74%,rgba(255,255,255,.25))';
  }
  function mudarCor(hex) {
    limparPaleta();                                   // cor solta é só fundo
    corFundo = (corFundo === hex) ? null : hex;       // clicar de novo na ativa apaga
    guardarCor();
    try { localStorage.setItem(CENA_KEY, corFundo ? 'cor' : 'mar'); } catch (e) {}
    if (window.AwSeasonalWallpaper && typeof AwSeasonalWallpaper.apply === 'function') AwSeasonalWallpaper.apply();
    mostrar();
  }
  function mudarPaleta(i) {
    if (!PALETAS[i]) return;
    if (paletaAtiva === i) { limparPaleta(); }         // clicar de novo apaga o tema
    else {
      paletaAtiva = i;
      corFundo = null; guardarCor();                  // o fundo passa a vir da paleta
      try { localStorage.setItem(PALETA_KEY, String(i)); } catch (e) {}
    }
    try { localStorage.setItem(CENA_KEY, paletaAtiva >= 0 ? 'paleta' : 'mar'); } catch (e) {}
    if (window.AwSeasonalWallpaper && typeof AwSeasonalWallpaper.apply === 'function') AwSeasonalWallpaper.apply();
    mostrar();
  }

  var inst = null, largura = 0, altura = 0, quadro = 0;

  function tema() { return root.getAttribute('data-theme') === 'light' ? 'claro' : 'escuro'; }
  function foto() { return !!root.style.getPropertyValue('--bg-img'); }
  function visivel() { return !foto() && !fundoAtivo(); }

  /* Ruido de valor com as mesmas rotinas do mar, para as cenas desenharem
     texturas sem cada uma repetir o gerador. */
  function hash(x, y) {
    var h = (x | 0) * 374761393 + (y | 0) * 668265263;
    h = (h ^ (h >> 13)) * 1274126177;
    return ((h ^ (h >> 16)) >>> 0) / 4294967295;
  }
  function suave(t) { return t * t * (3 - 2 * t); }
  function ruido(x, y) {
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    var a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    var u = suave(xf), v = suave(yf);
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  }

  var folha = document.createElement('style');
  folha.id = 'aw-cena-css';
  document.head.appendChild(folha);

  var folhaA = document.createElement('style');
  folhaA.id = 'aw-acento-css';
  document.head.appendChild(folhaA);

  /* O logótipo e o texto da página acompanham a **luminância do fundo**, não o
     botão claro/escuro: com um fundo escuro escolhido a cor, têm de ficar
     brancos. `aw-fundo-escuro`/`aw-fundo-claro` fazem isso no CSS; sem cor
     ativa (cena/foto) nenhum dos dois, e volta a mandar o `data-theme`. */
  function aplicarFundoClasse() {
    var esc = fundoEscuro();
    root.classList.toggle('aw-fundo-escuro', esc === true);
    root.classList.toggle('aw-fundo-claro', esc === false);
  }

  function aplicarCSS() {
    aplicarFundoClasse();
    var fc = fundoCSS();
    var temaExtra = temaCSS();
    if (fc || temaExtra) {
      folha.textContent = ':root{--ceu:' + (fc || 'none') + ';--aw-linha:47.6%' +
        (temaExtra ? ';' + temaExtra : '') + '}';
      return;
    }
    var c = cenas[idAtivo];
    if (!c) { folha.textContent = ''; return; }
    var t = tema();
    var ceu = c.ceu[t] || c.ceu.claro || 'none';
    var linha = (c.linha == null ? 47.6 : c.linha);
    folha.textContent = ':root{--ceu:' + ceu + ';--aw-linha:' + linha + '%}';
  }

  function medir() {
    var r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) { largura = 0; altura = 0; return; }
    var dpr = Math.min(1.5, window.devicePixelRatio || 1);
    largura = Math.round(r.width * dpr);
    altura = Math.round(r.height * dpr);
    var teto = Math.sqrt(2600000 / (largura * altura));
    if (teto < 1) { largura = Math.round(largura * teto); altura = Math.round(altura * teto); }
    if (!largura || !altura) return;
    canvas.width = largura;
    canvas.height = altura;
  }

  function montar() {
    /* Uma cena pode devolver um objeto { preparar, frame, destruir } ou a sua
       própria animação com uma função de parar ao lado — as duas formas se
       desmontam, senão o ciclo de quem escreveu à mão ficava a pintar por cima
       da cena seguinte para sempre. */
    if (inst) {
      try { if (typeof inst === 'function') inst(); else if (inst.destruir) inst.destruir(); } catch (e) {}
    }
    var c = cenas[idAtivo];
    inst = c ? c.criar(canvas, ctx) : null;
  }

  function preparar() {
    if (!visivel() || !largura || !altura || !inst) return;
    if (inst.preparar) inst.preparar(largura, altura, tema());
  }

  function correr() {
    if (quadro || !visivel() || document.hidden || !inst || !inst.frame) return;
    var ciclo = function (t) {
      if (!visivel() || document.hidden) { quadro = 0; return; }
      try { inst.frame(t); } catch (e) { quadro = 0; return; }
      quadro = requestAnimationFrame(ciclo);
    };
    quadro = requestAnimationFrame(ciclo);
  }
  function parar() { if (quadro) cancelAnimationFrame(quadro); quadro = 0; }

  function mostrar() {
    var v = visivel() && !!cenas[idAtivo];
    AW.tema.modo = tema();
    canvas.style.display = v ? '' : 'none';
    root.classList.toggle('aw-ceu', v);
    root.classList.toggle('aw-cor', fundoAtivo() && !foto());
    aplicarCSS();
    if (v) { medir(); preparar(); correr(); } else { parar(); }
    /* As miniaturas das cenas são o céu do tema atual: se o tema virou enquanto
       a folha estava aberta, a folha acompanha. */
    atualizarPincel();
  }

  function mudar(id) {
    if (id === 'natal') {
      corFundo = null; guardarCor(); limparPaleta();
      try { CENA_KEY && localStorage.setItem(CENA_KEY, 'natal'); } catch (e) {}
      try { root.style.removeProperty('--bg-img'); } catch (e) {}
      if (window.AwConfig && typeof AwConfig.definir === 'function') {
        try { AwConfig.definir('--bg-img', ''); } catch (e) {}
      }
      idAtivo = 'natal';
      root.setAttribute('data-cena', 'natal');
      mostrar();
      if (window.AwSeasonalWallpaper && typeof AwSeasonalWallpaper.apply === 'function') {
        AwSeasonalWallpaper.apply();
      }
      return;
    }
    if (!cenas[id]) return;
    if (corFundo) { corFundo = null; guardarCor(); }
    if (paletaAtiva >= 0) limparPaleta();
    if (id === idAtivo) { aplicarAcento(); mostrar(); return; }
    idAtivo = id;
    try { localStorage.setItem(CENA_KEY, id); } catch (e) {}
    root.setAttribute('data-cena', id);
    if (window.AwSeasonalWallpaper && typeof AwSeasonalWallpaper.apply === 'function') {
      AwSeasonalWallpaper.apply();
    }
    montar();
    aplicarAcento();
    mostrar();
  }

  /* ---- o fundo por código ----
     A pessoa pode escrever a sua própria cena. O texto fica em `aw-codigo` e
     corre como o corpo de uma função assíncrona a quem é dado `Aw`; o que ele
     devolver tem de respeitar o contrato do topo deste ficheiro — é exatamente
     o que mar, cidade e floresta fazem, por isso o fundo escrito à mão entra na
     mesma lista, na mesma troca a quente e na mesma persistência. Não é caixa de
     areia: corre nesta página, com o alcance todo, e é isso que a folha diz em
     voz alta. */
  var CODIGO_KEY = 'aw-codigo';
  var CENA_CODIGO = 'codigo';
  var notaCodigo = '';
  function lerCodigo() { try { return localStorage.getItem(CODIGO_KEY) || ''; } catch (e) { return ''; } }
  function registrarId(id, cena) {
    cena.id = id;
    if (!cena.nome) cena.nome = id.charAt(0).toUpperCase() + id.slice(1);
    cenas[id] = cena;
    if (ordem.indexOf(id) < 0) ordem.push(id);
  }
  /* O `Aw` do código do fundo: os nomes portugueses e os do browser, e as
     rotinas de ruido já medidas do mar — para quem escreve não ter de reescrever
     o gerador de value noise. É um objeto só, vivo, e fica também em `window.Aw`,
     porque o código que a pessoa traz de fora usa `window.Aw` sem cerimónia.
     `Aw.tema` é a função do sempre, mas traz `.modo` colado: quem o trata como
     valor (`Aw.tema === 'escuro' || Aw.tema.modo === 'escuro'`) também acerta. */
  var AW = {
    tema: tema, hash: hash, suave: suave, ruido: ruido,
    medidas: function () { return { largura: largura, altura: altura }; },
    canvas: canvas, ctx: ctx,
    página: document, document: document,
    janela: window, window: window
  };
  function APIAw() {
    AW.tema.modo = tema();
    window.Aw = AW;
    return AW;
  }
  function cenaValida(c) { return !!(c && typeof c.criar === 'function' && c.ceu); }
  var CONTRATO = 'Tem de devolver { nome, ceu: { claro, escuro }, criar: function (canvas, ctx) { … } } — ou essa expressão sozinha.';
  function correrForma(corpo) {
    var fn;
    try {
      fn = new Function('Aw', '"use strict";return (async function (){' + corpo + '\n}).call(Aw)');
    } catch (e) { return Promise.reject({ nota: 'Sintaxe: ' + e.message }); }
    var dado;
    try { dado = fn(APIAw()); }
    catch (e) { return Promise.reject({ nota: 'Correção: ' + ((e && e.message) || e) }); }
    return Promise.resolve(dado).then(undefined, function (e) {
      return Promise.reject({ nota: 'Correção: ' + ((e && e.message) || e) });
    });
  }
  function compilarCodigo(texto) {
    var corpo = String(texto || '').trim();
    if (!corpo) return Promise.reject({ nota: 'Escreve primeiro o fundo.' });
    /* Aceita o código tal como vem: com `return`, que é o que a folha ensina, e
       também a expressão solta `({ nome, ceu, criar })`, que é como muitos
       exemplos de fora são escritos. */
    var formas = /^[({]/.test(corpo) ? ['return (' + corpo + ')', corpo] : [corpo];
    var cena = null, falha = null, passo = Promise.resolve();
    formas.forEach(function (f) {
      passo = passo.then(function () {
        if (cena) return;
        return correrForma(f).then(function (c) {
          if (cenaValida(c)) cena = c;
          else if (!falha) falha = { nota: CONTRATO };
        }, function (err) { if (!falha) falha = err; });
      });
    });
    return passo.then(function () {
      if (cena) return cena;
      throw falha || { nota: CONTRATO };
    });
  }
  function aplicarCodigo(texto, aoBom, aoMal) {
    var corpo = String(texto || '').trim();
    if (!corpo) { retirarCodigo(); notaCodigo = ''; aoBom(''); return; }
    compilarCodigo(corpo).then(function (c) {
      try { localStorage.setItem(CODIGO_KEY, corpo); } catch (e) {}
      notaCodigo = '';
      if (!c.nome) c.nome = 'Meu fundo';
      registrarId(CENA_CODIGO, c);
      mudar(CENA_CODIGO);
      aoBom(c.nome);
    }, function (err) {
      notaCodigo = err.nota || 'Não deu para aplicar.';
      aoMal(notaCodigo);
    });
  }
  function retirarCodigo() {
    try { localStorage.removeItem(CODIGO_KEY); } catch (e) {}
    notaCodigo = '';
    if (!cenas[CENA_CODIGO]) return;
    delete cenas[CENA_CODIGO];
    var i = ordem.indexOf(CENA_CODIGO);
    if (i >= 0) ordem.splice(i, 1);
    if (idAtivo === CENA_CODIGO) mudar(ordem[0] || 'mar');
    else mostrar();
  }
  /* No arranque o código é compilado depois dos módulos: se `aw-cena` dizia
     `codigo`, a cena escrita à mão volta a ocupar o lugar — sem limpar a cor nem
     a paleta escolhidas, porque isso não foi a pessoa que pediu. */
  function arranjarCodigo() {
    var corpo = lerCodigo();
    if (!corpo) return;
    compilarCodigo(corpo).then(function (c) {
      if (!c.nome) c.nome = 'Meu fundo';
      registrarId(CENA_CODIGO, c);
      if (idGuardado === CENA_CODIGO) {
        idAtivo = CENA_CODIGO;
        root.setAttribute('data-cena', idAtivo);
        montar();
        mostrar();
      }
    }, function (err) { notaCodigo = err.nota || 'O código guardado não corre.'; });
  }
  var EXEMPLO_CODIGO = [
    '/* Aurora: cortinas em `lighter` sobre um céu por tema, estrelas por',
    '   `Aw.hash` e brilho no horizonte. Troca de tema com a página. */',
    'return {',
    "  nome: 'Aurora',",
    '  linha: 74,',
    '  ceu: {',
    "    claro: 'linear-gradient(180deg,#dff1ff,#9ccfe8)',",
    "    escuro: 'linear-gradient(180deg,#0a2038,#16273f)'",
    '  },',
    '  criar: function (canvas, ctx) {',
    '    var w = 0, h = 0, topo0 = 0, estrelas = [];',
    '    /* a orla de cada cortina: um seio lento mais ruido, para que',
    '       nenhuma fita repita a de ao lado */',
    '    function orla(f, x, t) {',
    '      return Math.sin(x / 240 + t * 0.5 + f) * h * 0.028',
    '        + Aw.ruido(x / 260 + f * 3.1, t * 0.05) * h * 0.055;',
    '    }',
    '    return {',
    '      preparar: function (largura, altura) {',
    '        w = largura; h = altura; topo0 = h * 0.07;',
    '        estrelas = [];',
    '        for (var i = 0; i < 130; i++) {',
    '          estrelas.push({ x: Aw.hash(i, 7) * w, y: Aw.hash(i, 29) * h * 0.7,',
    '            r: 0.6 + Aw.hash(i, 61) * 1.5, p: Aw.hash(i, 97) * 6.28 });',
    '        }',
    '      },',
    '      frame: function (agora) {',
    '        var escuro = Aw.tema() === \"escuro\", t = agora / 1000, i, f, x;',
    '        ctx.clearRect(0, 0, w, h);',
    '        if (escuro) {',
    '          ctx.fillStyle = \"#e8f2ff\";',
    '          for (i = 0; i < estrelas.length; i++) {',
    '            var e = estrelas[i];',
    '            ctx.globalAlpha = 0.2 + 0.8 * Math.abs(Math.sin(t * 0.7 + e.p));',
    '            ctx.fillRect(e.x, e.y, e.r, e.r);',
    '          }',
    '          ctx.globalAlpha = 1;',
    '        }',
    '        /* as cortinas somam-se e o degradê acaba transparente nos dois',
    '           lados, por isso nenhuma fita tem rebordo duro */',
    '        ctx.globalCompositeOperation = \"lighter\";',
    '        for (f = 0; f < 7; f++) {',
    '          var c = topo0 + f * h * 0.04;',
    '          var alto = h * (0.2 + 0.12 * Aw.ruido(f * 5.3, t * 0.04));',
    '          var verde = escuro ? \"150,255,205\" : \"120,220,190\";',
    '          var azul = escuro ? \"90,170,255\" : \"70,140,220\";',
    '          var g = ctx.createLinearGradient(0, c, 0, c + alto);',
    '          g.addColorStop(0, \"rgba(\" + verde + \",0)\");',
    '          g.addColorStop(0.3, \"rgba(\" + verde + \",\" + (escuro ? 0.2 : 0.14) + \")\");',
    '          g.addColorStop(0.72, \"rgba(\" + azul + \",\" + (escuro ? 0.12 : 0.08) + \")\");',
    '          g.addColorStop(1, \"rgba(\" + azul + \",0)\");',
    '          ctx.fillStyle = g;',
    '          ctx.beginPath();',
    '          ctx.moveTo(0, c + orla(f, 0, t));',
    '          for (x = 14; x <= w; x += 14) ctx.lineTo(x, c + orla(f, x, t));',
    '          ctx.lineTo(w, c + alto);',
    '          ctx.lineTo(0, c + alto);',
    '          ctx.closePath();',
    '          ctx.fill();',
    '        }',
    '        /* o brilho a subir do horizonte, para o fundo não morrer seco */',
    '        var ho = ctx.createLinearGradient(0, h, 0, h * 0.6);',
    '        ho.addColorStop(0, escuro ? \"rgba(70,150,190,.24)\" : \"rgba(150,215,235,.3)\");',
    '        ho.addColorStop(1, \"rgba(70,150,190,0)\");',
    '        ctx.fillStyle = ho;',
    '        ctx.fillRect(0, h * 0.6, w, h * 0.4);',
    '        ctx.globalCompositeOperation = \"source-over\";',
    '      }',
    '    };',
    '  }',
    '};'
  ].join('\n');

  /* ---- a folha «Personalizar» ----
     Ao jeito do painel de personalização do Chrome: desliza pela direita, com o
     título e o fecho no topo e as opções em secções de nome normal — «Fundo»,
     «Cor do fundo», «Paletas», «Cor de destaque». Cada opção mostra o que faz:
     a cena é a miniatura do próprio céu com a linha de água, a paleta é o
     mini-quadro da página já com o tema aplicado. Abrir a folha empurra a
     página para a esquerda, por isso nada fica tapado enquanto se escolhe, e
     por isso ela não fecha ao carregar fora — só no `✕`, no `Esc` ou no botão.
     Só existe na página inicial, onde vive o botão `#home-pincel`. */
  var pop = null, corpo = null, painelAberto = false, botaoPZ = null;
  /* A folha não mostra tudo de uma vez: vive em três separadores, como o painel
     do Chrome — Fundo (as cenas e a imagem da pessoa), Cores (o fundo a cor, as
     paletas e o destaque) e Código (o fundo programado). A última escolha
     lembra-se em `aw-pz-aba`. */
  var ABAS = [['fundo', 'Fundo'], ['cores', 'Cores'], ['codigo', 'Código']];
  var ABA_KEY = 'aw-pz-aba';
  var painéis = null, abaAtiva = '';
  var ICONE_FECHO = '<path fill="currentColor" d="M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z"/>';
  var ICONE_VISTO = '<path fill="currentColor" d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/>';
  var ICONE_NADA = '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/>' +
    '<path d="M6.6 6.6 17.4 17.4" fill="none" stroke="currentColor" stroke-width="2"/>';
  var ICONE_IMAGEM = '<rect x="3.2" y="5.2" width="17.6" height="13.6" rx="2.6"/>' +
    '<path d="M12 9.3v5.4M9.3 12h5.4"/>';
  var ICONE_RETIRAR = '<circle cx="12" cy="12" r="8"/>' +
    '<path d="M9.2 9.2 14.8 14.8M14.8 9.2 9.2 14.8"/>';

  function elPZ(classe, texto) {
    var n = document.createElement('div');
    n.className = classe;
    if (texto != null) n.textContent = texto;
    return n;
  }
  function iconePZ(caminho) {
    var ca = document.createElement('span');
    ca.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + caminho + '</svg>';
    return ca.firstChild;
  }
  /* Uma opção da grelha: a miniatura em cima, o nome em baixo, o visto quando é
     a escolha ativa. */
  function opcaoPZ(mini, nome, ativo, aoEscolher, dica) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'aw-pz-op' + (ativo ? ' aw-ativo' : '');
    b.setAttribute('aria-pressed', ativo ? 'true' : 'false');
    if (dica) b.title = dica;
    mini.appendChild(elPZ('aw-pz-visto'));
    b.appendChild(mini);
    b.appendChild(elPZ('aw-pz-nome', nome));
    b.addEventListener('click', aoEscolher);
    return b;
  }
  function miniPZ(classe) {
    return elPZ('aw-pz-mini' + (classe ? ' ' + classe : ''));
  }

  function tileCena(id) {
    var c = cenas[id];
    var mini = miniPZ('aw-pz-mini-cena');
    mini.style.background = c.ceu[tema()] || c.ceu.claro || 'none';
    var linha = elPZ('aw-pz-linha');
    linha.style.top = (c.linha == null ? 47.6 : c.linha) + '%';
    mini.appendChild(linha);
    return opcaoPZ(mini, c.nome || id, !fundoAtivo() && id === idAtivo, function () { mudar(id); });
  }
  /* A miniatura de uma paleta é a própria página em pequeno: o céu profundo da
     tinta, a barra lateral no tom do vidro e a barra de pesquisa. É o que ela
     faz, desenhado — não as quatro células crua. */
  function tilePaleta(i) {
    var p = PALETAS[i];
    var mini = miniPZ('aw-pz-mini-pal');
    mini.style.background = ceuDe(hslDe(p.cores[2]).h);
    var veu = elPZ('aw-pz-veu');
    veu.style.background = veuCores(hslDe(p.cores[2]).h, 26, 36, .9);
    veu.style.borderRightColor = veuCores(hslDe(p.cores[3]).h, 48, 34, .85);
    var barra = elPZ('aw-pz-barra');
    barra.style.background = veuCores(hslDe(p.cores[3]).h, 62, 30, .55);
    mini.appendChild(veu);
    mini.appendChild(barra);
    return opcaoPZ(mini, p.nome, paletaAtiva === i, function () { mudarPaleta(i); },
      p.nome + ' — aplica as 4 cores');
  }
  function circuloPZ(cor, nome, ativo, aoEscolher) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'aw-pz-cor' + (ativo ? ' aw-ativo' : '');
    b.title = nome;
    b.setAttribute('aria-label', nome);
    b.setAttribute('aria-pressed', ativo ? 'true' : 'false');
    if (cor) b.style.background = cor;
    b.appendChild(iconePZ(ICONE_VISTO));
    b.addEventListener('click', aoEscolher);
    return b;
  }
  /* As secções vão para o painel do separador que estiver a ser montado. */
  var alvo = null;
  function seccaoPZ(nome, conteúdo) {
    alvo.appendChild(elPZ('aw-pz-titulo', nome));
    alvo.appendChild(conteúdo);
  }
  function pôrAba(id) {
    if (!painéis || !painéis[id]) return;
    abaAtiva = id;
    [].forEach.call(pop.querySelectorAll('.aw-pz-aba'), function (b) {
      var dentro = b.dataset.aba === id;
      b.classList.toggle('aw-pz-aba-dentro', dentro);
      b.setAttribute('aria-selected', dentro ? 'true' : 'false');
    });
    [].forEach.call(pop.querySelectorAll('.aw-pz-painel'), function (p) {
      p.classList.toggle('aw-pz-painel-dentro', p.dataset.aba === id);
    });
    corpo.scrollTop = 0;
    try { localStorage.setItem(ABA_KEY, id); } catch (e) {}
  }

  function construirPincel() {
    botaoPZ = document.getElementById('home-pincel');
    if (!botaoPZ || pop) return;
    pop = document.createElement('div');
    pop.className = 'aw-pz';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Personalizar');
    pop.hidden = true;

    var cabeca = elPZ('aw-pz-cabeca');
    cabeca.appendChild(elPZ('aw-pz-cabeca-nome', 'Personalizar'));
    var fecho = document.createElement('button');
    fecho.type = 'button';
    fecho.className = 'aw-pz-fecho';
    fecho.setAttribute('aria-label', 'Fechar');
    fecho.appendChild(iconePZ(ICONE_FECHO));
    cabeca.appendChild(fecho);

    corpo = elPZ('aw-pz-corpo');
    painéis = {};
    ABAS.forEach(function (a) {
      var p = elPZ('aw-pz-painel');
      p.dataset.aba = a[0];
      p.setAttribute('role', 'tabpanel');
      p.setAttribute('aria-label', a[1]);
      corpo.appendChild(p);
      painéis[a[0]] = p;
    });

    var abas = elPZ('aw-pz-abas');
    abas.setAttribute('role', 'tablist');
    abas.setAttribute('aria-label', 'Partes da personalização');
    ABAS.forEach(function (a) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'aw-pz-aba';
      b.textContent = a[1];
      b.dataset.aba = a[0];
      b.setAttribute('role', 'tab');
      b.title = a[1] === 'Fundo' ? 'Cenas e a tua imagem' :
        a[1] === 'Cores' ? 'Cor do fundo, paletas e cor de destaque' : 'O fundo escrito por ti';
      b.addEventListener('click', function () { pôrAba(a[0]); });
      abas.appendChild(b);
    });

    pop.appendChild(cabeca);
    pop.appendChild(abas);
    pop.appendChild(corpo);
    document.body.appendChild(pop);

    fecho.addEventListener('click', fecharPincel);
    botaoPZ.addEventListener('click', function (e) {
      e.stopPropagation();
      if (painelAberto) fecharPincel(); else abrirPincel();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && painelAberto) fecharPincel();
    });
  }
  function abrirPincel() {
    preencherPincel();
    try { abaAtiva = localStorage.getItem(ABA_KEY) || abaAtiva; } catch (e) {}
    if (!painéis[abaAtiva]) abaAtiva = 'fundo';
    pôrAba(abaAtiva);
    pop.hidden = false;
    painelAberto = true;
    root.classList.add('aw-pz-aberto');
    botaoPZ.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(function () { pop.classList.add('aw-pz-dentro'); });
    pop.querySelector('.aw-pz-fecho').focus({ preventScroll: true });
  }
  function fecharPincel() {
    if (!pop || !painelAberto) return;
    painelAberto = false;
    pop.classList.remove('aw-pz-dentro');
    root.classList.remove('aw-pz-aberto');
    botaoPZ.setAttribute('aria-expanded', 'false');
    setTimeout(function () { if (!painelAberto) pop.hidden = true; }, 320);
    botaoPZ.focus({ preventScroll: true });
  }
  /* As peças onde se escreve — o campo do endereço, a caixa do código — vivem
     uma só vez. Re-renderizar a folha a cada escolha não as pode recriar, senão
     a pessoa perde a meio o que está a digitar. */
  var partes = null, rascunhoCodigo = null;
  function botãoPZ(nome, dica, aoTocar, classe) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'aw-pz-btn' + (classe ? ' ' + classe : '');
    b.textContent = nome;
    b.title = dica;
    b.addEventListener('click', aoTocar);
    return b;
  }
  /* Re-renderiza uma grelha/fila sem atirar o foco para a rua: se ele estava
     num dos filhos, volta para o filho no mesmo lugar. */
  function encherPZ(node, construir) {
    var ativo = document.activeElement, i = -1;
    if (ativo && node.contains(ativo)) i = Array.prototype.slice.call(node.children).indexOf(ativo);
    node.innerHTML = '';
    construir(node);
    if (i >= 0 && node.children[i]) node.children[i].focus({ preventScroll: true });
  }
  function notaPZ(node, texto, erro) {
    node.textContent = texto || '';
    node.hidden = !texto;
    node.classList.toggle('aw-pz-erro', !!erro);
  }
  /* Antes de aplicar carrega-se a imagem a sério, como no editor do vidro: um
     link para a página onde a imagem está não é o ficheiro, e sem este teste o
     ecrã ficaria com um fundo partido e sem explicação. */
  function pôrImagem(limpa, de) {
    var C = window.AwConfig;
    notaPZ(partes.notaImg, 'A carregar…', false);
    var im = new Image();
    im.onload = function () {
      if (!C.definir('--bg-img', limpa)) {
        notaPZ(partes.notaImg, 'Carregou, mas é grande demais para esta página guardar o ' + de + ': escolhe uma imagem mais leve.', true);
        return;
      }
      try { localStorage.setItem(CENA_KEY, 'imagem'); } catch (e) {}
      if (window.AwSeasonalWallpaper && typeof AwSeasonalWallpaper.apply === 'function') AwSeasonalWallpaper.apply();
      dizerImg();
    };
    im.onerror = function () {
      notaPZ(partes.notaImg, 'Esse ' + de + ' não carrega como imagem. Confirma o endereço, ou escolhe o ficheiro do disco.', true);
    };
    im.src = limpa;
  }

  function construirFolha() {
    var C = window.AwConfig;
    partes = {};
    alvo = painéis.fundo;
    /* O separador já diz «Fundo»; repetir a palavra sobre as miniaturas era a
       mesma frase duas vezes. Aqui o nome diz o que elas são. */
    partes.cenas = elPZ('aw-pz-grelha');
    seccaoPZ('Cenas', partes.cenas);

    /* A imagem da pessoa: o mesmo `--bg-img` que o editor do vidro escreve, por
       isso a folha não inventa um segundo mecanismo — e a precedência
       (imagem > cor > cena) mantém-se uma só. Ao jeito do Chrome, é uma tira de
       tiles como a das cenas: o primeiro é o seletor do disco (um `<label>` com
       o `input` lá dentro, que é o botão a sério), o do meio mostra a imagem que
       está posta, o último tira-la. */
    if (C && C.definir) {
      var tira = elPZ('aw-pz-grelha');

      var escolher = document.createElement('label');
      escolher.className = 'aw-pz-op';
      escolher.title = 'Escolher um ficheiro de imagem do disco';
      var miniUp = miniPZ('aw-pz-mini-nada');
      miniUp.appendChild(iconePZ(ICONE_IMAGEM));
      escolher.appendChild(miniUp);
      escolher.appendChild(elPZ('aw-pz-nome', 'Do dispositivo'));
      var ficheiro = document.createElement('input');
      ficheiro.type = 'file';
      ficheiro.accept = 'image/*';
      ficheiro.className = 'aw-pz-ficheiro';
      ficheiro.setAttribute('aria-label', 'Escolher um ficheiro de imagem de fundo');
      ficheiro.addEventListener('change', function () {
        var fl = ficheiro.files && ficheiro.files[0];
        ficheiro.value = '';
        if (!fl) return;
        if (!/^image\//i.test(fl.type || '')) { notaPZ(partes.notaImg, 'Escolhe um ficheiro de imagem.', true); return; }
        var fr = new FileReader();
        fr.onload = function () {
          var limpa = C.urlSegura(String(fr.result));
          if (limpa === null) { notaPZ(partes.notaImg, 'Não deu para ler esse ficheiro como imagem.', true); return; }
          pôrImagem(limpa, 'ficheiro');
        };
        fr.onerror = function () { notaPZ(partes.notaImg, 'Não deu para ler esse ficheiro.', true); };
        fr.readAsDataURL(fl);
      });
      escolher.appendChild(ficheiro);
      tira.appendChild(escolher);

      partes.foto = document.createElement('div');
      partes.foto.className = 'aw-pz-op aw-pz-op-foto';
      partes.fotoMini = miniPZ('aw-pz-mini-foto');
      partes.fotoMini.appendChild(elPZ('aw-pz-visto'));
      partes.foto.appendChild(partes.fotoMini);
      partes.foto.appendChild(elPZ('aw-pz-nome', 'A tua imagem'));
      partes.foto.hidden = true;
      tira.appendChild(partes.foto);

      partes.tirarImg = document.createElement('button');
      partes.tirarImg.type = 'button';
      partes.tirarImg.className = 'aw-pz-op';
      partes.tirarImg.title = 'Tirar a imagem e voltar ao que estava por baixo';
      var miniFu = miniPZ('aw-pz-mini-nada');
      miniFu.appendChild(iconePZ(ICONE_RETIRAR));
      partes.tirarImg.appendChild(miniFu);
      partes.tirarImg.appendChild(elPZ('aw-pz-nome', 'Retirar'));
      partes.tirarImg.hidden = true;
      partes.tirarImg.addEventListener('click', function () {
        C.definir('--bg-img', '');
        try { localStorage.setItem(CENA_KEY, 'mar'); } catch (e) {}
        if (window.AwSeasonalWallpaper && typeof AwSeasonalWallpaper.apply === 'function') AwSeasonalWallpaper.apply();
        txt.value = '';
        dizerImg();
      });
      tira.appendChild(partes.tirarImg);

      var linha = elPZ('aw-pz-campo');
      var txt = document.createElement('input');
      txt.type = 'text';
      txt.className = 'aw-pz-txt';
      txt.placeholder = 'https://…/imagem.jpg';
      txt.setAttribute('aria-label', 'Endereço da imagem de fundo');
      var por = botãoPZ('Aplicar imagem', 'Verificar se carrega e pôr como fundo', function () {
        var limpa = C.urlSegura(txt.value);
        if (limpa === null) { notaPZ(partes.notaImg, 'Não dá para usar esse endereço: só links http(s) ou uma imagem em base64.', true); return; }
        if (!limpa) { notaPZ(partes.notaImg, 'Escreve primeiro o endereço da imagem.', true); return; }
        pôrImagem(limpa, 'endereço');
      }, 'aw-pz-primario');
      linha.appendChild(txt);
      linha.appendChild(por);

      partes.notaImg = elPZ('aw-pz-nota');
      partes.notaImg.hidden = true;
      var bloco = elPZ('aw-pz-bloco');
      bloco.appendChild(tira);
      bloco.appendChild(linha);
      bloco.appendChild(partes.notaImg);
      seccaoPZ('A tua imagem', bloco);
    }

    alvo = painéis.codigo;
    var blocoC = elPZ('aw-pz-bloco');
    blocoC.appendChild(elPZ('aw-pz-nota',
      'Devolve { nome, ceu: { claro, escuro }, criar } — com `return` ou a expressão sozinha. '
      + '`Aw` (também `window.Aw`) traz o tema, o ruido, as medidas, o canvas e a página. Corre nesta página, sem caixa de areia.'));
    var caixa = document.createElement('textarea');
    caixa.className = 'aw-pz-codigo';
    caixa.rows = 10;
    caixa.spellcheck = false;
    caixa.setAttribute('aria-label', 'Código do fundo');
    caixa.placeholder = 'return { nome: ' + String.fromCharCode(8216) + 'Meu fundo' + String.fromCharCode(8217) +
      ', ceu: { claro: …, escuro: … }, criar: function (canvas, ctx) { … } };';
    caixa.value = rascunhoCodigo == null ? lerCodigo() : rascunhoCodigo;
    /* Ao pôr texto numa caixa, o cursor vai para o fim e o browser leva-o à
       vista: a pessoa veria o fim do código, não o princípio. */
    caixa.setSelectionRange(0, 0);
    caixa.scrollTop = 0;
    caixa.addEventListener('input', function () { rascunhoCodigo = caixa.value; });
    var acoesC = elPZ('aw-pz-acoes fim');
    acoesC.appendChild(botãoPZ('Exemplo', 'Encher a caixa com uma cena escrita à mão que funciona', function () {
      caixa.value = EXEMPLO_CODIGO;
      rascunhoCodigo = EXEMPLO_CODIGO;
      notaPZ(partes.notaC, 'Está lá o exemplo. Toca em «Aplicar código» para o veres no ecrã.', false);
      caixa.focus();
      caixa.setSelectionRange(0, 0);
      caixa.scrollTop = 0;
    }, 'aw-pz-texto'));
    acoesC.appendChild(botãoPZ('Aplicar código', 'Correr o código e pôr o fundo que ele desenha', function () {
      rascunhoCodigo = caixa.value;
      aplicarCodigo(caixa.value, function (nome) {
        notaPZ(partes.notaC, nome ? 'A correr: ' + nome + '. Guarda-se e vale nas cinco páginas.' :
          'Retirado. O fundo voltou ao que estava por baixo.', false);
      }, function (nota) { notaPZ(partes.notaC, nota, true); });
    }, 'aw-pz-primario'));
    partes.notaC = elPZ('aw-pz-nota');
    partes.notaC.hidden = true;
    blocoC.appendChild(caixa);
    blocoC.appendChild(acoesC);
    blocoC.appendChild(partes.notaC);
    partes.codigo = caixa;
    /* O separador já se chama «Código»: o título por cima da caixa não diria
       mais nada. */
    alvo.appendChild(blocoC);

    alvo = painéis.cores;
    partes.cores = elPZ('aw-pz-fila');
    seccaoPZ('Cor do fundo', partes.cores);
    partes.pals = elPZ('aw-pz-grelha');
    seccaoPZ('Paletas', partes.pals);
    partes.acentos = elPZ('aw-pz-fila');
    seccaoPZ('Cor de destaque', partes.acentos);
  }
  /* O estado da imagem lê-se no motor de personalização, que é quem o guarda. */
  function dizerImg() {
    var C = window.AwConfig;
    if (!C || !partes || !partes.notaImg) return;
    var atual = C.valor('--bg-img');
    partes.tirarImg.hidden = !atual;
    partes.foto.hidden = !atual;
    if (atual) partes.fotoMini.style.backgroundImage = 'url("' + atual.replace(/["\\]/g, '\\$&') + '")';
    else partes.fotoMini.style.backgroundImage = 'none';
    notaPZ(partes.notaImg, atual ? 'Há imagem de fundo: ela fica por cima das cenas e das cores.' :
      'Sem imagem — o fundo é a cena ou a cor escolhida.', false);
  }

  function preencherPincel() {
    if (!pop) return;
    if (!partes) construirFolha();

    encherPZ(partes.cenas, function (n) {
      var natalMini = miniPZ('aw-pz-mini-cena');
      natalMini.style.background = 'linear-gradient(135deg,#b71c1c 0%,#164e63 55%,#f4e7c1 100%)';
      natalMini.style.setProperty('display', 'grid');
      natalMini.style.setProperty('place-items', 'center');
      var natalMark = elPZ('aw-pz-nome', 'Natal');
      natalMark.style.cssText = 'position:absolute;left:8px;right:8px;bottom:8px;color:#fff;text-shadow:0 1px 5px rgba(0,0,0,.8)';
      natalMini.appendChild(natalMark);
      n.appendChild(opcaoPZ(natalMini, 'Natal · Fundo especial', idAtivo === 'natal', function () { mudar('natal'); }));
      ordem.forEach(function (id) { n.appendChild(tileCena(id)); });
    });
    encherPZ(partes.cores, function (n) {
      var nada = document.createElement('button');
      nada.type = 'button';
      nada.className = 'aw-pz-cor aw-pz-nada' + (!fundoAtivo() ? ' aw-ativo' : '');
      nada.title = 'Sem cor — mostra a cena';
      nada.setAttribute('aria-label', 'Sem cor');
      nada.setAttribute('aria-pressed', !fundoAtivo() ? 'true' : 'false');
      nada.appendChild(iconePZ(ICONE_NADA));
      nada.addEventListener('click', function () { if (fundoAtivo()) mudarCor(corFundo); });
      n.appendChild(nada);
      CORES.forEach(function (hex) {
        n.appendChild(circuloPZ(hex, hex, paletaAtiva < 0 && corFundo === hex, function () { mudarCor(hex); }));
      });
    });
    encherPZ(partes.pals, function (n) {
      PALETAS.forEach(function (p, i) { n.appendChild(tilePaleta(i)); });
    });
    encherPZ(partes.acentos, function (n) {
      ACENTOS.forEach(function (a) {
        var cor = a.p1 === a.p2 ? a.p1 : 'linear-gradient(135deg,' + a.p1 + ',' + a.p2 + ')';
        n.appendChild(circuloPZ(cor, a.nome, a.id === acentoAtivo, function () { mudarAcento(a.id); }));
      });
    });

    /* O código que a pessoa deixou escrito volta para a caixa, e a nota do
       arranque diz em voz alta se ele não correu. */
    if (rascunhoCodigo != null && partes.codigo.value !== rascunhoCodigo) {
      partes.codigo.value = rascunhoCodigo;
    }
    if (notaCodigo) { notaPZ(partes.notaC, notaCodigo, true); notaCodigo = ''; }
    dizerImg();
  }
  /* Trocar uma opção não deve fechar a folha nem perder o sítio onde se estava:
     re-renderiza e devolve o deslocamento. */
  function atualizarPincel() {
    if (!pop || !painelAberto) return;
    var y = corpo.scrollTop;
    preencherPincel();
    corpo.scrollTop = y;
  }

  window.AwCenas = {
    registrar: registrarId,
    lista: function () { return ordem.map(function (id) { return cenas[id]; }); },
    ativa: function () { return idAtivo; },
    mudar: mudar,
    tema: tema,
    acentos: function () { return ACENTOS; },
    acento: acento,
    mudarAcento: mudarAcento,
    cores: function () { return CORES; },
    paletas: function () { return PALETAS; },
    corFundo: function () { return corFundo; },
    fundo: fundoCSS,
    paletaAtiva: function () { return paletaAtiva; },
    mudarCor: mudarCor,
    mudarPaleta: mudarPaleta,
    codigo: lerCodigo,
    aplicarCodigo: aplicarCodigo,
    retirarCodigo: retirarCodigo,
    exemploCodigo: EXEMPLO_CODIGO,
    hash: hash, suave: suave, ruido: ruido,
    canvas: canvas, ctx: ctx
  };

  function arranque() {
    if (!cenas[idAtivo]) idAtivo = ordem[0] || 'mar';
    root.setAttribute('data-cena', idAtivo);
    aplicarAcento();
    construirPincel();
    montar();
    mostrar();
    arranjarCodigo();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arranque);
  else arranque();

  var pendente = 0;
  function aoRedimensionar() { clearTimeout(pendente); pendente = setTimeout(function () { medir(); preparar(); }, 120); }
  window.addEventListener('resize', aoRedimensionar);
  window.addEventListener('visibilitychange', correr);
  if (window.ResizeObserver) new ResizeObserver(aoRedimensionar).observe(canvas);
  new MutationObserver(function () { mostrar(); }).observe(root, {
    attributes: true, attributeFilter: ['style', 'data-theme', 'data-cena']
  });
})();
