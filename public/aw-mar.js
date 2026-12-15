/* O mar e as nuvens da página inicial, pintados em código — agora uma CENA
   registada no controlador `aw-cenas.js`, que é quem manda no `<canvas>`, no
   ciclo de animação, no tema e no sinal de fotografia. Este ficheiro só sabe
   desenhar o mar: expõe `criar(canvas, ctx)` que devolve `preparar` (mede e
   compõe o painel/mar quando o tamanho ou o tema mudam) e `frame` (pinta um
   quadro). A matemática é a de sempre.

   aw-mar-dados.js traz, por amostra de nuvem, o desvio de cor face ao modelo
   polinomial do céu e o alfa suave desse desvio; `ceu` é o degradê medido.
   aw-mar-noite-dados.js traz a luz da mesma cena depois do pôr do sol. O painel
   das nuvens é montado em segmentos que se sobrepõem e se dissolvem: a torre
   alta existe uma única vez em cada ciclo e nenhuma costura cai sobre nuvem. */
(function () {
  'use strict';
  var D = window.AwMarDados;
  if (!D || !window.AwCenas) return;

  var W = D.W, H = D.H, MAR = D.mar;
  var BANCO = 280;      // coluna onde o banco baixo acaba e a torre começa
  var MISTURA = 20;     // colunas de sobreposição entre segmentos
  var GANHO = 1.15;     // o desvio das nuvens face ao céu, um pouco mais forte

  var DR = new Int16Array(W * MAR), DG = new Int16Array(W * MAR),
    DB = new Int16Array(W * MAR), DA = new Uint8Array(W * MAR);
  for (var y = 0; y < MAR; y++) {
    var runs = D.nuvens[y];
    for (var s = 0; s < runs.length; s++) {
      var run = runs[s], v = run[2];
      for (var x = run[0], j = 0; x <= run[1]; x++, j += 4) {
        var i = y * W + x;
        DR[i] = v[j]; DG[i] = v[j + 1]; DB[i] = v[j + 2]; DA[i] = v[j + 3];
      }
    }
  }

  var MEDIA = (function () {
    var s = 0, n = 0;
    for (var i = 0; i < DA.length; i++) {
      if (DA[i] > 200) { s += DR[i] + DG[i] + DB[i]; n++; }
    }
    return n ? s / n * GANHO : 1;
  })();
  var DIA = {
    ceu: D.ceu, agua: D.agua, amp: D.amp,
    nuvem: null, ganho: GANHO, estrelas: false
  };
  var NOITE = null;
  var N = window.AwMarNoite;
  if (N) {
    var md = (function () {
      var r = [0, 0, 0], n = 0;
      for (var i = 0; i < DA.length; i++) {
        if (DA[i] > 200) { r[0] += DR[i]; r[1] += DG[i]; r[2] += DB[i]; n++; }
      }
      return n ? [r[0] / n * GANHO, r[1] / n * GANHO, r[2] / n * GANHO] : [0, 0, 0];
    })();
    var LUZ = 0.18;
    function clarear(noite, dia) {
      return [0, 1, 2].map(function (k) {
        return Math.max(0, Math.min(255,
          Math.round(noite[k] + (dia[k] - noite[k]) * LUZ)));
      });
    }
    var ceu = [], nd = [];
    for (var y = 0; y < MAR; y++) {
      var c = N.ceu[y], v = N.nuvem[y], cd = D.ceu[y];
      ceu.push(clarear(c, cd));
      var vd = clarear(v, [cd[0] + md[0], cd[1] + md[1], cd[2] + md[2]]);
      nd.push([vd[0] - ceu[y][0], vd[1] - ceu[y][1], vd[2] - ceu[y][2]]);
    }
    NOITE = {
      ceu: ceu, agua: N.agua.map(function (a, i) { return clarear(a, D.agua[i]); }),
      amp: N.amp, nuvem: nd, ganho: GANHO, estrelas: true
    };
  }

  function paleta(tema) {
    return NOITE && tema === 'escuro' ? NOITE : DIA;
  }

  window.AwCenas.registrar('mar', {
    nome: 'Mar',
    linha: 47.6,
    ceu: {
      claro: 'linear-gradient(180deg,#5ebaed 0%,#6ac4ee 16%,#73ceea 29%,#86d8ec 36%,#c8e2eb 42%,#98e0e9 calc(var(--aw-linha) - .1%),#5ed4e9 var(--aw-linha),#4acbe9 49%,#1aa0e9 54%,#1292e9 57.5%,#1795e8 67.5%,#1fa4e7 77.5%,#26aee6 87.5%,#2ab5e5 100%)',
      escuro: 'linear-gradient(180deg,#0b1f3a 0%,#12294b 22%,#1b3a63 40%,#224a78 calc(var(--aw-linha) - .1%),#1c4a7e var(--aw-linha),#123f70 60%,#0e3560 78%,#0b2c52 100%)'
    },
    criar: function (canvas, ctx) {
      var base = document.createElement('canvas'), bctx = base.getContext('2d');
      var pano = document.createElement('canvas'), pctx = pano.getContext('2d');
      var largura = 0, altura = 0, horizonte = 0, escala = 1;
      var estrelas = [], cobertura = null, P = DIA;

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

      function semearEstrelas() {
        estrelas = [];
        var n = Math.min(180, Math.round(largura * horizonte / 12000));
        for (var i = 0; i < n; i++) {
          estrelas.push({
            x: hash(i, 7) * largura,
            y: hash(i, 13) * horizonte * 0.82,
            r: hash(i, 21) > 0.9 ? 1.7 : 1,
            a: 0.2 + hash(i, 29) * 0.55,
            f: 0.3 + hash(i, 37) * 0.9,
            s: hash(i, 43) * 6.283
          });
        }
      }

      function segmentos() {
        var necessario = Math.ceil(largura / escala) + 2 * MISTURA;
        var bancos = Math.max(3, Math.ceil(
          (necessario - (W - BANCO)) / (BANCO - MISTURA)));
        if (bancos % 2 === 0) bancos++;
        var lista = [{ desde: BANCO, ate: W - 1 }];
        for (var i = 0; i < bancos; i++) {
          lista.push(i % 2 ? { desde: BANCO, ate: 0 } : { desde: 0, ate: BANCO });
        }
        return lista;
      }

      function comporPano() {
        var segs = segmentos();
        var compr = segs.map(function (s) { return Math.abs(s.ate - s.desde) + 1; });
        var inicio = [], pos = 0;
        for (var i = 0; i < segs.length; i++) {
          inicio.push(pos);
          pos += Math.max(1, compr[i] - MISTURA);
        }
        var larg = pos, n = larg * MAR;
        var accR = new Float32Array(n), accG = new Float32Array(n),
          accB = new Float32Array(n), accP = new Float32Array(n);

        for (var i = 0; i < segs.length; i++) {
          var desde = segs[i].desde, passo = segs[i].ate >= desde ? 1 : -1;
          for (var u = 0; u < compr[i]; u++) {
            var fonte = desde + u * passo;
            var peso = Math.min(1, u / MISTURA, (compr[i] - 1 - u) / MISTURA);
            if (peso <= 0) continue;
            var x = (inicio[i] + u) % larg;
            for (var y = 0; y < MAR; y++) {
              var f = y * W + fonte, q = y * larg + x, a = DA[f] * peso;
              if (a <= 0) continue;
              accR[q] += DR[f] * a; accG[q] += DG[f] * a;
              accB[q] += DB[f] * a; accP[q] += a;
            }
          }
        }

        pano.width = larg;
        pano.height = MAR;
        var img = pctx.createImageData(larg, MAR), px = img.data;
        var noite = !!P.nuvem;
        var coberto = new Uint8Array(n);
        for (var y = 0; y < MAR; y++) {
          var ceu = P.ceu[y], dir = noite ? P.nuvem[y] : null;
          var ceuLum = (ceu[0] + ceu[1] + ceu[2]) / 3;
          for (var x = 0; x < larg; x++) {
            var q = y * larg + x, p = q * 4, k = accP[q] > 0 ? GANHO / accP[q] : 0;
            if (noite) {
              var f = Math.max(0.2, Math.min(1.6,
                (accR[q] + accG[q] + accB[q]) * k / MEDIA));
              px[p] = ceu[0] + dir[0] * f;
              px[p + 1] = ceu[1] + dir[1] * f;
              px[p + 2] = ceu[2] + dir[2] * f;
            } else {
              px[p] = ceu[0] + accR[q] * k;
              px[p + 1] = ceu[1] + accG[q] * k;
              px[p + 2] = ceu[2] + accB[q] * k;
            }
            px[p] = Math.max(0, Math.min(255, px[p]));
            px[p + 1] = Math.max(0, Math.min(255, px[p + 1]));
            px[p + 2] = Math.max(0, Math.min(255, px[p + 2]));
            px[p + 3] = 255;
            coberto[q] = Math.min(255,
              ((px[p] + px[p + 1] + px[p + 2]) / 3 - ceuLum) * 2.5);
          }
        }
        pctx.putImageData(img, 0, 0);
        cobertura = { dados: coberto, larg: larg };
      }

      function comporMar(larg, alt) {
        base.width = larg; base.height = alt;
        var img = bctx.createImageData(larg, alt), px = img.data;
        var sx = W / larg, sy = (H - MAR) / alt;
        var AGUA = P.agua, AMP = P.amp;
        var RX = new Float32Array(larg);
        for (var x = 0; x < larg; x++) RX[x] = (x + 0.5) * sx;
        var i = 0;
        for (var y = 0; y < alt; y++) {
          var t = (y + 0.5) * sy, ry = MAR + t;
          var it = Math.max(0, Math.min(AGUA.length - 1, t | 0));
          var seguinte = Math.min(AGUA.length - 1, it + 1), f = Math.max(0, Math.min(1, t - it));
          var a = AGUA[it], b = AGUA[seguinte];
          var agua = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
          var ampl = (AMP[it] + (AMP[seguinte] - AMP[it]) * f) * 0.85 + 0.6;
          var lx = 26 + t * 0.34, ly = 1.3 + t * 0.038;
          for (var x2 = 0; x2 < larg; x2++, i += 4) {
            var rx = RX[x2];
            var torce = ry + 6 * ruido(rx / 48, ry / 26);
            var n = ruido(rx / lx, torce / ly) * 0.62 + ruido(rx / (lx * 0.36), torce / (ly * 0.72)) * 0.38;
            var v = (n - 0.5) * 2 * ampl * (0.5 + ruido(rx / 30, ry / 20));
            px[i] = agua[0] + v * 0.75; px[i + 1] = agua[1] + v; px[i + 2] = agua[2] + v * 0.85; px[i + 3] = 255;
          }
        }
        bctx.putImageData(img, 0, 0);
      }

      function desenhar(agora) {
        if (!largura || !altura) return;
        if (agora === undefined) agora = performance.now();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';

        var grad = ctx.createLinearGradient(0, 0, 0, horizonte);
        for (var i = 0; i < MAR; i += 12) {
          var ceu = P.ceu[Math.min(MAR - 1, i)];
          grad.addColorStop(Math.min(1, i / MAR), 'rgb(' + ceu[0] + ',' + ceu[1] + ',' + ceu[2] + ')');
        }
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, largura, horizonte);

        var larguraTile = pano.width * escala;
        var x = (agora * 0.006 * escala) % larguraTile;
        if (x < 0) x += larguraTile;
        x -= larguraTile;
        while (x < largura) {
          if (x + larguraTile > 0) {
            ctx.drawImage(pano, 0, 0, pano.width, MAR, x, 0, larguraTile + 1, horizonte);
          }
          x += larguraTile;
        }

        if (P.estrelas && cobertura) {
          var arranque = x + larguraTile;
          ctx.fillStyle = '#dceefc';
          for (var i = 0; i < estrelas.length; i++) {
            var e = estrelas[i];
            var cx = Math.floor((((e.x - arranque) % larguraTile + larguraTile)
              % larguraTile) / escala);
            var cy = Math.min(MAR - 1, Math.floor(e.y / escala));
            var vu = cobertura.dados[cy * cobertura.larg + Math.min(cobertura.larg - 1, cx)];
            if (vu > 250) continue;
            var al = e.a * (0.55 + 0.45 * Math.sin(agora * 0.001 * e.f + e.s));
            ctx.globalAlpha = al * (1 - e.y / horizonte * 0.65) * (1 - vu / 255);
            ctx.fillRect(e.x, e.y, e.r, e.r);
          }
          ctx.globalAlpha = 1;
        }

        ctx.drawImage(base, 0, horizonte);
      }

      return {
        preparar: function (l, a, tema) {
          largura = l; altura = a;
          if (!largura || !altura) return;
          horizonte = Math.max(1, Math.min(altura - 1, Math.round(altura * MAR / H)));
          escala = horizonte / MAR;
          P = paleta(tema);
          semearEstrelas();
          comporPano();
          comporMar(largura, altura - horizonte);
          desenhar();
        },
        frame: function (agora) { desenhar(agora); }
      };
    }
  });
})();
