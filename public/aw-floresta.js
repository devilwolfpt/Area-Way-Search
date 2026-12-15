/* A floresta, pintada em código e registada como cena no controlador
   `aw-cenas.js`. A sua elegância estrutural vem das cristas sucessivas: cada
   fiada é uma linha de colinas coberta de pinheiros, mais esbatida para a cor
   do céu quanto mais longe — a mesma perspetiva atmosférica da cidade e das
   nuvens. Os pinheiros são desenhados em andares sobrepostos, com as arestas a
   variar por árvore, por isso a orla fica irregular e não uma régua de
   triângulos. Entre as cristas assenta neblina que desliza; de dia há raios de
   luz, de noite estrelas e pirilampos. A geometria é uma só; muda a luz. */
(function () {
  'use strict';
  var A = window.AwCenas;
  if (!A) return;

  var CEU_CLARO = 'linear-gradient(180deg,#9fd0ef 0%,#c7e6dd 38%,#e7efd0 60%,#cfe0b4 82%,#b8cf96 100%)';
  var CEU_NOITE = 'linear-gradient(180deg,#061319 0%,#0c2430 38%,#123443 58%,#173f4a 78%,#1c4651 100%)';

  function hash(x, y) {
    var h = (x | 0) * 374761393 + (y | 0) * 668265263;
    h = (h ^ (h >> 13)) * 1274126177;
    return ((h ^ (h >> 16)) >>> 0) / 4294967295;
  }
  function rgb(hex) {
    hex = hex.replace('#', '');
    return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
  }
  function mix(a, b, t) {
    return 'rgb(' + Math.round(a[0] + (b[0] - a[0]) * t) + ',' +
      Math.round(a[1] + (b[1] - a[1]) * t) + ',' + Math.round(a[2] + (b[2] - a[2]) * t) + ')';
  }

  var LUZ = {
    claro: {
      ceu: [[0, '#9fd0ef'], [0.42, '#c7e6dd'], [0.74, '#e7efd0'], [1, '#d5e6bb']],
      astro: { cor: '#fff5d2', halo: 'rgba(255,244,205,.7)', raio: 6 },
      longe: rgb('#cfe0cf'), perto: rgb('#20402f'), chao: rgb('#14301f'),
      neblina: '#eef4ea', raios: true, noite: false
    },
    escuro: {
      ceu: [[0, '#061319'], [0.42, '#0c2430'], [0.72, '#153a46'], [1, '#20494f']],
      astro: { cor: '#e6eefb', halo: 'rgba(175,200,235,.32)', raio: 4 },
      longe: rgb('#173234'), perto: rgb('#04100f'), chao: rgb('#020a0a'),
      neblina: '#123038', raios: false, noite: true
    }
  };

  window.AwCenas.registrar('floresta', {
    nome: 'Floresta',
    linha: 63,
    ceu: { claro: CEU_CLARO, escuro: CEU_NOITE },
    criar: function (canvas, ctx) {
      var statico = document.createElement('canvas'), sctx = statico.getContext('2d');
      var nebl = document.createElement('canvas'), nctx = nebl.getContext('2d');
      var largura = 0, altura = 0, tema = 'claro';
      var estrelas = [], pirilampos = [], tile = 0;

      /* Cristas de trás para diante: altura da linha, solidez, tamanho e
         distância dos pinheiros. A última é o primeiro plano escuro. */
      var CRISTAS = [
        { top: 0.44, sol: 0.16, h: 0.05, esp: 0.018, and: 3 },
        { top: 0.52, sol: 0.36, h: 0.08, esp: 0.028, and: 4 },
        { top: 0.60, sol: 0.58, h: 0.12, esp: 0.045, and: 5 },
        { top: 0.70, sol: 0.8, h: 0.19, esp: 0.075, and: 6 },
        { top: 0.82, sol: 1.0, h: 0.3, esp: 0.13, and: 7 }
      ];

      function linhaRidge(C, x, l) {
        var base = altura * C.top;
        var amp = altura * (0.02 + l * 0.012);
        return base
          + Math.sin(x / largura * 6.283 * (0.6 + l * 0.15) + l * 1.7) * amp
          + (A.ruido(x / (largura * 0.12) + l * 10, l * 3) - 0.5) * amp * 1.6;
      }

      /* Pinheiro em andares triangulares sobrepostos; a meia-largura de cada
         andar oscila por árvore, dando a silhueta irregular de um abeto. */
      function pinheiro(c, x, baseY, h, w, andares, seed) {
        for (var i = 0; i < andares; i++) {
          var t = i / andares;
          var topo = baseY - h * (1 - t * 0.86);
          var baixo = topo + (h / andares) * 1.5;
          var meia = (w / 2) * ((i + 1) / andares) * (0.82 + hash(seed + i, 5) * 0.36);
          c.beginPath();
          c.moveTo(x, topo);
          c.lineTo(x + meia, baixo);
          c.lineTo(x - meia, baixo);
          c.closePath();
          c.fill();
        }
      }

      function gerar() {
        statico.width = largura; statico.height = altura;
        estrelas = []; pirilampos = [];
        var L = LUZ[tema];
        var ax = Math.round(largura * 0.72), ay = Math.round(altura * 0.14);
        var ar = Math.max(14, Math.round(largura * 0.024));

        var g = sctx.createLinearGradient(0, 0, 0, altura * 0.6);
        for (var i = 0; i < L.ceu.length; i++) g.addColorStop(L.ceu[i][0], L.ceu[i][1]);
        sctx.fillStyle = g; sctx.fillRect(0, 0, largura, altura);

        var halo = sctx.createRadialGradient(ax, ay, ar * 0.3, ax, ay, ar * L.astro.raio);
        halo.addColorStop(0, L.astro.halo); halo.addColorStop(1, 'rgba(255,255,255,0)');
        sctx.fillStyle = halo; sctx.fillRect(0, 0, largura, altura * 0.6);
        sctx.fillStyle = L.astro.cor;
        sctx.beginPath(); sctx.arc(ax, ay, ar, 0, 6.283); sctx.fill();

        /* Raios de sol a descer da direita, somados e desfocados para que as
           arestas se dissolvam no céu em vez de ficarem em régua. */
        if (L.raios) {
          var rc = document.createElement('canvas'); rc.width = largura; rc.height = altura;
          var rctx = rc.getContext('2d');
          rctx.globalCompositeOperation = 'lighter';
          for (var r = 0; r < 6; r++) {
            var rx = ax + (r - 2.5) * largura * 0.05;
            var rg = rctx.createLinearGradient(rx, ay, rx - largura * 0.16, altura * 0.55);
            rg.addColorStop(0, 'rgba(255,248,220,.14)'); rg.addColorStop(1, 'rgba(255,248,220,0)');
            rctx.fillStyle = rg;
            rctx.beginPath();
            rctx.moveTo(rx, ay);
            rctx.lineTo(rx + largura * 0.022, ay);
            rctx.lineTo(rx - largura * 0.09 + largura * 0.05, altura * 0.55);
            rctx.lineTo(rx - largura * 0.09, altura * 0.55);
            rctx.closePath(); rctx.fill();
          }
          sctx.save();
          sctx.globalCompositeOperation = 'lighter';
          sctx.filter = 'blur(' + Math.max(4, Math.round(largura * 0.012)) + 'px)';
          sctx.drawImage(rc, 0, 0);
          sctx.restore();
        }

        if (L.noite) {
          var n = Math.min(140, Math.round(largura * altura * 0.4 / 15000));
          for (var s = 0; s < n; s++)
            estrelas.push({ x: hash(s, 31) * largura, y: hash(s, 17) * altura * 0.4,
              a: 0.25 + hash(s, 41) * 0.6, f: 0.3 + hash(s, 53) * 0.9,
              p: hash(s, 61) * 6.283, r: hash(s, 71) > 0.9 ? 1.6 : 1 });
        }

        /* As cristas, uma a uma. */
        for (var l = 0; l < CRISTAS.length; l++) {
          var C = CRISTAS[l];
          var cor = mix(L.longe, L.perto, C.sol);
          sctx.fillStyle = cor;
          /* corpo da colina */
          sctx.beginPath();
          sctx.moveTo(0, altura);
          for (var x = 0; x <= largura; x += 8) sctx.lineTo(x, linhaRidge(C, x, l));
          sctx.lineTo(largura, altura); sctx.closePath(); sctx.fill();
          /* orla de pinheiros em cima da colina */
          var passo = largura * C.esp;
          for (var tx = -passo, id = 0; tx < largura + passo; tx += passo, id++) {
            var jx = tx + hash(l * 400 + id, 3) * passo;
            var baseY = linhaRidge(C, jx, l) + 2;
            var hh = altura * C.h * (0.7 + hash(l * 400 + id, 9) * 0.6);
            var ww = hh * (0.42 + hash(l * 400 + id, 11) * 0.18);
            if (l >= 3) {
              sctx.fillRect(jx - ww * 0.05, baseY - hh * 0.12, ww * 0.1, hh * 0.16);
            }
            pinheiro(sctx, jx, baseY, hh, ww, C.and, l * 400 + id);
          }
          /* névoa encostada à base desta crista, a separá-la da seguinte */
          var ng = sctx.createLinearGradient(0, altura * C.top, 0, altura * (C.top + 0.09));
          ng.addColorStop(0, 'rgba(0,0,0,0)');
          ng.addColorStop(1, L.neblina);
          sctx.globalAlpha = l === CRISTAS.length - 1 ? 0.12 : 0.4 - l * 0.05;
          sctx.fillStyle = ng;
          sctx.fillRect(0, altura * C.top, largura, altura * 0.09);
          sctx.globalAlpha = 1;
        }

        /* Chão do primeiro plano. */
        sctx.fillStyle = 'rgb(' + L.chao[0] + ',' + L.chao[1] + ',' + L.chao[2] + ')';
        sctx.fillRect(0, altura * 0.9, largura, altura * 0.1);

        comporNeblina();
      }

      /* Faixa de neblina que desliza: ruído com alfa, montada mais larga que o
         ecrã para enrolar sem costura. */
      function comporNeblina() {
        tile = Math.round(largura * 1.4);
        var alt = Math.round(altura * 0.16);
        nebl.width = tile; nebl.height = alt;
        var img = nctx.createImageData(tile, alt), px = img.data;
        for (var y = 0; y < alt; y++) {
          for (var x = 0; x < tile; x++) {
            var v = A.ruido(x / 110, y / 30) * 0.6 + A.ruido(x / 40, y / 14) * 0.4;
            var i = (y * tile + x) * 4;
            px[i] = px[i + 1] = px[i + 2] = 255;
            px[i + 3] = Math.max(0, v - 0.42) * 150 * (1 - Math.abs(y / alt - 0.5) * 1.5);
          }
        }
        nctx.putImageData(img, 0, 0);
      }

      function quadro(agora) {
        if (!largura || !altura) return;
        ctx.imageSmoothingEnabled = true;
        ctx.clearRect(0, 0, largura, altura);
        ctx.drawImage(statico, 0, 0);

        /* Neblina a deslizar nos vales do meio da floresta. */
        if (nebl.width) {
          var y0 = Math.round(altura * 0.5);
          var off = (agora * 0.006) % tile;
          ctx.globalAlpha = tema === 'escuro' ? 0.35 : 0.5;
          for (var x = -off; x < largura; x += tile)
            ctx.drawImage(nebl, 0, 0, tile, nebl.height, x, y0, tile + 1, nebl.height);
          var off2 = (agora * 0.01) % tile;
          ctx.globalAlpha = tema === 'escuro' ? 0.22 : 0.34;
          for (var x2 = -(tile - off2); x2 < largura; x2 += tile)
            ctx.drawImage(nebl, 0, 0, tile, nebl.height, x2, Math.round(altura * 0.66), tile + 1, nebl.height);
          ctx.globalAlpha = 1;
        }

        if (tema !== 'escuro') return;

        ctx.fillStyle = '#eaf2ff';
        for (var i = 0; i < estrelas.length; i++) {
          var e = estrelas[i];
          ctx.globalAlpha = Math.max(0, e.a * (0.5 + 0.5 * Math.sin(agora * 0.001 * e.f + e.p)));
          ctx.fillRect(e.x, e.y, e.r, e.r);
        }
        for (var j = 0; j < pirilampos.length; j++) {
          var p = pirilampos[j];
          var al = p.a * (0.35 + 0.65 * Math.sin(agora * 0.001 * p.f + p.p));
          if (al <= 0.03) continue;
          var px = (p.x + agora * p.vx + largura) % largura;
          ctx.globalAlpha = Math.min(1, al);
          ctx.fillStyle = '#c8ff7a';
          ctx.beginPath(); ctx.arc(px, p.y, p.r, 0, 6.283); ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      return {
        preparar: function (l, a, t) {
          largura = l; altura = a; tema = t;
          if (!largura || !altura) return;
          gerar();
          if (t === 'escuro') {
            var m = Math.min(46, Math.round(largura / 22));
            for (var q = 0; q < m; q++)
              pirilampos.push({ x: hash(q, 91) * largura,
                y: altura * (0.6 + hash(q, 97) * 0.32),
                a: 0.4 + hash(q, 101) * 0.6, f: 0.6 + hash(q, 109) * 1.4,
                p: hash(q, 113) * 6.283, r: 1.3 + hash(q, 127) * 1.3,
                vx: (hash(q, 131) - 0.5) * 0.03 });
          }
          quadro(performance.now());
        },
        frame: quadro
      };
    }
  });
})();
