/* A cidade, pintada em código e registada como cena no controlador
   `aw-cenas.js`. É uma cena ilustrada, não um gerador aleatório de caixas:
   uma lua cheia com halo e nuvens por cima de um skyline distante que se
   esbate no azul, e em primeiro plano uma fila de prédios de apartamentos com
   janelas quentes que derramam luz sobre a fachada, varandas, toldos às riscas,
   portas de rolo, depósitos e antenas no telhado. Candeeiros de sódio deitam
   poças de luz na calçada e a rua, molhada, espelha tudo desfocado. O sombreado
   (degradês verticais, oclusão nas arestas, luz rebatida das janelas) dá o
   volume; os reflexos dão a húmida. A geometria é uma só; o que muda com o tema
   é a luz — de dia sol, fachadas claras e rua seca; de noite tudo o que está
   escrito aqui. */
(function () {
  'use strict';
  var A = window.AwCenas;
  if (!A) return;

  var CEU_CLARO = 'linear-gradient(180deg,#6aa9e0 0%,#a9cfe6 40%,#d7e6ea 66%,#e7d3a8 86%,#cbb488 100%)';
  var CEU_NOITE = 'linear-gradient(180deg,#070520 0%,#0f0b34 34%,#1a1250 58%,#281f66 82%,#3a2f78 100%)';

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
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }
  function css(c, al) {
    return 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' +
      (al == null ? 1 : al) + ')';
  }

  var LUZ = {
    escuro: {
      noite: true,
      ceu: [[0, '#070520'], [0.3, '#0f0b34'], [0.55, '#1a1250'], [0.8, '#281f66'], [1, '#3a2f78']],
      lua: { cor: '#eef3ff', borda: '#c3d2ee', halo: 'rgba(150,180,255,.5)' },
      longe: rgb('#3a3a6e'), meio: rgb('#211f50'), perto: rgb('#151338'),
      janFria: 'rgba(150,180,235,.5)',
      fachadas: [rgb('#4a3c2c'), rgb('#443526'), rgb('#4b4536')],
      ambiente: rgb('#2a2c58'), sombra: rgb('#0a0820'),
      chao: rgb('#0c0a22'), reflexo: 0.42, vedacao: rgb('#181438'),
      sodio: '#ffca7a', sodioHalo: 'rgba(255,190,110,.5)', arvore: rgb('#0a1226')
    },
    claro: {
      noite: false,
      ceu: [[0, '#6aa9e0'], [0.42, '#a9cfe6'], [0.72, '#d7e6ea'], [1, '#e7d3a8']],
      lua: { cor: '#fff4d6', borda: '#ffe6a8', halo: 'rgba(255,240,200,.6)' },
      longe: rgb('#b9cddd'), meio: rgb('#8ea6bd'), perto: rgb('#6d8499'),
      janFria: 'rgba(150,180,205,.55)',
      fachadas: [rgb('#c3ac86'), rgb('#bda884'), rgb('#c9bfa6')],
      ambiente: rgb('#e8dcc0'), sombra: rgb('#5a4a34'),
      chao: rgb('#4a5262'), reflexo: 0.12, vedacao: rgb('#7a7266'),
      sodio: '#c9b48f', sodioHalo: 'rgba(255,255,255,0)', arvore: rgb('#3a5236')
    }
  };

  window.AwCenas.registrar('cidade', {
    nome: 'Cidade',
    linha: 60,
    ceu: { claro: CEU_CLARO, escuro: CEU_NOITE },
    criar: function (canvas, ctx) {
      var largura = 0, altura = 0, tema = 'claro';
      var cena = document.createElement('canvas'), cctx = cena.getContext('2d');
      var fg = document.createElement('canvas'), fctx = fg.getContext('2d');
      var estrelas = [], balizas = [], tremulas = [], candeeiros = [], sy = 0;

      /* ---------- céu, lua, nuvens, estrelas ---------- */
      function ceu(L) {
        var g = cctx.createLinearGradient(0, 0, 0, altura * 0.62);
        for (var i = 0; i < L.ceu.length; i++) g.addColorStop(L.ceu[i][0], L.ceu[i][1]);
        cctx.fillStyle = g; cctx.fillRect(0, 0, largura, altura);

        var mx = largura * 0.76, my = altura * 0.13, mr = largura * 0.055;
        /* halo: um disco de luz suave que decai, sem lavar o céu inteiro */
        var halo = cctx.createRadialGradient(mx, my, mr * 0.9, mx, my, mr * 5);
        halo.addColorStop(0, 'rgba(180,196,240,.34)');
        halo.addColorStop(0.4, 'rgba(150,166,220,.12)');
        halo.addColorStop(1, 'rgba(0,0,0,0)');
        cctx.fillStyle = halo;
        cctx.beginPath(); cctx.arc(mx, my, mr * 5, 0, 6.283); cctx.fill();

        /* disco com limbo sombreado: mais brilhante fora do centro, mais
           escuro na orla, como uma esfera iluminada de frente */
        var disco = cctx.createRadialGradient(mx - mr * 0.22, my - mr * 0.22, mr * 0.1, mx, my, mr);
        disco.addColorStop(0, '#f8faff');
        disco.addColorStop(0.62, '#e6ecf8');
        disco.addColorStop(0.9, '#cdd8ef');
        disco.addColorStop(1, '#aebdd9');
        cctx.fillStyle = disco;
        cctx.beginPath(); cctx.arc(mx, my, mr, 0, 6.283); cctx.fill();

        if (L.noite) {
          /* mares: as manchas cinza-azuladas fixas da face visível, recortadas
             ao disco e com as bordas amolecidas — é isto que faz «uma lua» */
          cctx.save();
          cctx.beginPath(); cctx.arc(mx, my, mr, 0, 6.283); cctx.clip();
          var mares = [
            [-0.30, -0.32, 0.44], [-0.48, 0.14, 0.42], [0.16, -0.28, 0.27],
            [0.36, -0.02, 0.30], [0.44, 0.26, 0.24], [0.58, -0.36, 0.14],
            [-0.04, 0.44, 0.22], [-0.18, 0.02, 0.20]
          ];
          for (var m = 0; m < mares.length; m++) {
            var px = mx + mares[m][0] * mr, py = my + mares[m][1] * mr, pr = mares[m][2] * mr;
            var mg = cctx.createRadialGradient(px, py, pr * 0.2, px, py, pr);
            mg.addColorStop(0, 'rgba(158,170,204,.20)');
            mg.addColorStop(0.7, 'rgba(158,170,204,.10)');
            mg.addColorStop(1, 'rgba(158,170,204,0)');
            cctx.fillStyle = mg;
            cctx.beginPath(); cctx.arc(px, py, pr, 0, 6.283); cctx.fill();
          }
          /* crateras muito ténues, apenas um indício de relevo */
          for (var c = 0; c < 10; c++) {
            var cr = mr * (0.025 + hash(c, 3) * 0.045);
            var ccx = mx + (hash(c, 7) - 0.5) * mr * 1.6, ccy = my + (hash(c, 11) - 0.5) * mr * 1.6;
            cctx.fillStyle = 'rgba(120,132,168,.08)';
            cctx.beginPath(); cctx.arc(ccx, ccy, cr, 0, 6.283); cctx.fill();
            cctx.fillStyle = 'rgba(255,255,255,.06)';
            cctx.beginPath(); cctx.arc(ccx - cr * 0.3, ccy - cr * 0.3, cr * 0.5, 0, 6.283); cctx.fill();
          }
          cctx.restore();
        }

        /* Nuvens: borrões suaves, mais iluminados do lado da lua. */
        for (var k = 0; k < 7; k++) {
          var cx2 = hash(k, 21) * largura, cy2 = altura * (0.06 + hash(k, 27) * 0.26);
          var rw = largura * (0.10 + hash(k, 31) * 0.14), rh = altura * (0.03 + hash(k, 37) * 0.04);
          var ng = cctx.createRadialGradient(cx2, cy2, 0, cx2, cy2, rw);
          var perto = Math.max(0, 1 - Math.hypot(cx2 - mx, cy2 - my) / (largura * 0.6));
          var col = L.noite ? mix(rgb('#1a2340'), rgb('#6a7bb0'), perto * 0.7) : mix(rgb('#ffffff'), rgb('#cdd8e6'), 0.4);
          ng.addColorStop(0, css(col, 0.5 * (0.4 + perto * 0.6)));
          ng.addColorStop(1, css(col, 0));
          cctx.save(); cctx.translate(cx2, cy2); cctx.scale(1, rh / rw);
          cctx.fillStyle = ng; cctx.beginPath(); cctx.arc(0, 0, rw, 0, 6.283); cctx.fill(); cctx.restore();
        }

        /* Nuvens a passar À FRENTE da lua: faixas escuras com o rebordo do
           lado da lua aceso — é o que a faz emergir do céu como na referência */
        if (L.noite) {
          /* Um véu de nuvens finas atravessa a lua: muitas mechas baixas e
             translúcidas que se sobrepõem, sem anéis duros — a lua vê-se
             através delas, como na referência */
          var bandas = [[-0.5, 0.18, 2.4], [0.5, -0.12, 2.2], [0.0, 0.62, 2.6]];
          for (var b = 0; b < bandas.length; b++) {
            var by = my + bandas[b][1] * mr;
            var bx0 = mx + bandas[b][0] * mr - mr * bandas[b][2];
            for (var p = 0; p < 16; p++) {
              var seed = b * 40 + p;
              var px = bx0 + p * mr * 0.32;
              var pr = mr * (0.45 + hash(seed, 5) * 0.5);
              var py = by + (hash(seed, 9) - 0.5) * mr * 0.6;
              var cg = cctx.createRadialGradient(px, py, 0, px, py, pr);
              cg.addColorStop(0, 'rgba(26,24,56,.30)');
              cg.addColorStop(0.6, 'rgba(30,28,64,.14)');
              cg.addColorStop(1, 'rgba(30,28,64,0)');
              cctx.save(); cctx.translate(px, py); cctx.scale(1.7, 0.62);
              cctx.fillStyle = cg; cctx.beginPath(); cctx.arc(0, 0, pr, 0, 6.283); cctx.fill();
              /* o topo da mecha, do lado virado para a lua, apanha luz */
              var lit = cctx.createRadialGradient(0, -pr * 0.4, 0, 0, -pr * 0.4, pr * 0.8);
              lit.addColorStop(0, 'rgba(190,202,236,.10)');
              lit.addColorStop(1, 'rgba(190,202,236,0)');
              cctx.fillStyle = lit; cctx.beginPath(); cctx.arc(0, 0, pr, 0, 6.283); cctx.fill();
              cctx.restore();
            }
          }
        }

        if (L.noite) {
          var n = Math.min(150, Math.round(largura * altura * 0.35 / 12000));
          for (var s = 0; s < n; s++)
            estrelas.push({ x: hash(s, 41) * largura, y: hash(s, 43) * altura * 0.42,
              a: 0.2 + hash(s, 47) * 0.6, f: 0.3 + hash(s, 53) * 0.9, p: hash(s, 59) * 6.283,
              r: hash(s, 61) > 0.92 ? 1.6 : 1 });
        }
      }

      /* ---------- skyline distante ---------- */
      function torres(L, corBase, hMin, hMax, wmin, wmax, prob, seed0) {
        var x = -largura * 0.02, id = 0;
        while (x < largura + largura * 0.02) {
          var w = Math.round(largura * (wmin + hash(seed0 + id, 3) * (wmax - wmin)));
          var h = Math.round(altura * (hMin + hash(seed0 + id, 9) * (hMax - hMin)));
          var top = sy - h;
          var cor = mix(corBase, L.ambiente, hash(seed0 + id, 5) * 0.18);
          fctx.fillStyle = css(cor);
          fctx.fillRect(x, top, w, h);
          /* recuado ocasional */
          if (hash(seed0 + id, 7) > 0.6) {
            var rw = w * 0.5, rh = h * 0.18;
            fctx.fillRect(x + (w - rw) / 2, top - rh, rw, rh);
            top -= rh;
          }
          /* janelas do distante */
          var ww = Math.max(1.5, w * 0.12), wh = Math.max(1.5, h * 0.03);
          for (var jx = x + ww; jx < x + w - ww; jx += ww * 2) {
            for (var jy = top + wh * 2; jy < sy - wh; jy += wh * 2.4) {
              var r = hash(jx + seed0, jy);
              if (L.noite && r < prob) {
                fctx.fillStyle = r > prob * 0.85 ? 'rgba(180,205,255,.85)' : 'rgba(255,206,130,.85)';
                fctx.fillRect(jx, jy, ww, wh);
              } else if (!L.noite && r < prob) {
                fctx.fillStyle = L.janFria; fctx.fillRect(jx, jy, ww, wh);
              }
            }
          }
          /* agulha com baliza */
          if (h > altura * 0.22 && hash(seed0 + id, 13) > 0.5) {
            fctx.fillRect(x + w / 2 - 1, top - h * 0.12, 2, h * 0.12);
            if (L.noite) balizas.push({ x: x + w / 2, y: top - h * 0.12, p: hash(seed0 + id, 17) });
          }
          x += w + Math.round(largura * (0.002 + hash(seed0 + id, 11) * 0.012));
          id++;
        }
      }

      /* ---------- um prédio de primeiro plano ---------- */
      function predio(L, x, w, top, cfg) {
        var h = sy - top;
        var base = cfg.cor;
        /* fachada com degradê vertical (ambiente em cima, sombra em baixo) */
        var g = fctx.createLinearGradient(0, top, 0, sy);
        g.addColorStop(0, css(mix(base, L.ambiente, L.noite ? 0.26 : 0.5)));
        g.addColorStop(0.5, css(base));
        g.addColorStop(1, css(mix(base, L.sombra, 0.5)));
        fctx.fillStyle = g; fctx.fillRect(x, top, w, h);

        /* alvenaria em blocos: fiadas com juntas verticais alternadas e um tom
           próprio por bloco — a pedra irregular da referência */
        var course = Math.max(6, h * 0.05), bw = w * 0.16;
        fctx.lineWidth = 1;
        for (var by = top, row = 0; by < sy; by += course, row++) {
          fctx.strokeStyle = css(mix(base, L.sombra, 0.45), 0.4);
          fctx.beginPath(); fctx.moveTo(x, by); fctx.lineTo(x + w, by); fctx.stroke();
          var off = (row % 2) * bw * 0.5;
          for (var jx = x + off; jx <= x + w; jx += bw) {
            if (jx > x && jx < x + w) {
              fctx.beginPath(); fctx.moveTo(jx, by); fctx.lineTo(jx, Math.min(by + course, sy)); fctx.stroke();
            }
          }
          for (var tx = x; tx < x + w; tx += bw) {
            var tv = hash(tx + row * 17, row) - 0.5;
            fctx.fillStyle = css(mix(base, tv > 0 ? L.ambiente : L.sombra, Math.abs(tv) * 0.14), 0.5);
            fctx.fillRect(tx + 1, by + 1, Math.min(bw, x + w - tx) - 2, course - 2);
          }
        }

        /* oclusão das arestas */
        var ao = fctx.createLinearGradient(x, 0, x + w, 0);
        ao.addColorStop(0, css(L.sombra, 0.38)); ao.addColorStop(0.12, css(L.sombra, 0));
        ao.addColorStop(0.88, css(L.sombra, 0)); ao.addColorStop(1, css(L.sombra, 0.42));
        fctx.fillStyle = ao; fctx.fillRect(x, top, w, h);
        /* cornija/parapeito no topo, com lábio de sombra */
        fctx.fillStyle = css(mix(base, L.ambiente, 0.55));
        fctx.fillRect(x - 3, top, w + 6, Math.max(4, h * 0.02));
        fctx.fillStyle = css(mix(base, L.sombra, 0.4));
        fctx.fillRect(x - 3, top + Math.max(4, h * 0.02), w + 6, 2);

        var cols = cfg.cols, padX = w * 0.13;
        var cellW = (w - padX * 2) / cols;
        var winW = cellW * 0.56;
        var floorH = (h - h * 0.16) / cfg.floors;
        var winH = floorH * 0.5;
        for (var fl = 0; fl < cfg.floors; fl++) {
          var fy = top + h * 0.06 + fl * floorH;
          /* cordão de pedra a marcar o piso */
          fctx.fillStyle = css(mix(base, L.ambiente, 0.4), 0.5);
          fctx.fillRect(x, fy - 2, w, 2);
          var temVaranda = cfg.varandas && cfg.varandas.indexOf(fl) >= 0;
          var temToldo = cfg.toldos && cfg.toldos.indexOf(fl) >= 0;
          var temArco = cfg.arco && cfg.arco.indexOf(fl) >= 0;
          for (var ci = 0; ci < cols; ci++) {
            var wx = x + padX + cellW * (ci + 0.5) - winW / 2;
            var wy = fy + floorH * 0.22;
            var r = hash(x + ci * 31 + fl * 7, w + fl);
            var aceso = L.noite && r < cfg.lit;
            /* moldura de pedra em relevo */
            fctx.fillStyle = css(mix(base, L.sombra, 0.55));
            fctx.fillRect(wx - winW * 0.16, wy - winH * 0.14, winW * 1.32, winH * 1.28);
            fctx.fillStyle = css(mix(base, L.ambiente, 0.5));
            fctx.fillRect(wx - winW * 0.16, wy - winH * 0.14, winW * 1.32, 2);
            /* vidro, com topo em arco quando toca */
            var vg = fctx.createLinearGradient(0, wy, 0, wy + winH);
            if (aceso) { vg.addColorStop(0, '#ffe4ac'); vg.addColorStop(1, '#d08a34'); }
            else if (L.noite) { vg.addColorStop(0, '#141a30'); vg.addColorStop(1, '#0a0e1e'); }
            else { vg.addColorStop(0, cfg.verde ? '#9fbfae' : '#cfe0ee'); vg.addColorStop(1, cfg.verde ? '#5f8574' : '#7f9bb2'); }
            fctx.save();
            janelaPath(fctx, wx, wy, winW, winH, temArco);
            fctx.fillStyle = vg; fctx.fill();
            fctx.clip();
            /* montantes */
            fctx.strokeStyle = css(mix(base, L.sombra, 0.6), aceso ? 0.5 : 0.9);
            fctx.lineWidth = Math.max(1, winW * 0.07);
            fctx.beginPath();
            fctx.moveTo(wx + winW / 2, wy); fctx.lineTo(wx + winW / 2, wy + winH);
            fctx.moveTo(wx, wy + winH * 0.5); fctx.lineTo(wx + winW, wy + winH * 0.5);
            fctx.stroke();
            fctx.restore();
            /* peitoril que apanha luz + lábio de sombra */
            var sillH = Math.max(2, winH * 0.1);
            fctx.fillStyle = css(mix(base, L.ambiente, 0.6));
            fctx.fillRect(wx - winW * 0.22, wy + winH + winH * 0.12, winW * 1.44, sillH);
            fctx.fillStyle = css(mix(base, L.sombra, 0.5), 0.6);
            fctx.fillRect(wx - winW * 0.22, wy + winH + winH * 0.12 + sillH, winW * 1.44, 2);
            /* luz derramada na fachada + halo */
            if (aceso) {
              fctx.save(); fctx.globalCompositeOperation = 'lighter';
              var sp = fctx.createRadialGradient(wx + winW / 2, wy + winH / 2, 1, wx + winW / 2, wy + winH / 2, winW * 1.9);
              sp.addColorStop(0, 'rgba(255,180,110,.24)'); sp.addColorStop(1, 'rgba(255,180,110,0)');
              fctx.fillStyle = sp; fctx.fillRect(wx - winW, wy - winH, winW * 3, winH * 3);
              fctx.restore();
              if (hash(wx, wy) > 0.82) tremulas.push({ x: wx, y: wy, w: winW, h: winH, p: hash(wx + 1, wy + 2) });
            }
            if (temToldo) toldo(fctx, wx - winW * 0.24, wy + winH + winH * 0.24, winW * 1.48, h * 0.035, ci + fl);
          }
          if (temVaranda) varanda(fctx, x + padX * 0.5, fy + floorH * 0.6, w - padX, floorH * 0.36, base, L, fl, cfg);
        }

        /* rés-do-chão: portas de rolo e uma loja acesa */
        var gy = sy - h * 0.14;
        for (var s2 = 0; s2 < cfg.portas; s2++) {
          var pw = (w - padX * 2) / cfg.portas;
          var px = x + padX + s2 * pw;
          fctx.fillStyle = css(mix(base, L.sombra, 0.5));
          fctx.fillRect(px, gy, pw * 0.9, h * 0.13);
          fctx.strokeStyle = css(L.sombra, 0.5); fctx.lineWidth = 1;
          for (var ly = gy + 3; ly < gy + h * 0.13; ly += 4) {
            fctx.beginPath(); fctx.moveTo(px, ly); fctx.lineTo(px + pw * 0.9, ly); fctx.stroke();
          }
          if (L.noite && hash(x + s2, 3) > 0.7) {
            fctx.save(); fctx.globalCompositeOperation = 'lighter';
            var lg = fctx.createRadialGradient(px + pw * 0.45, gy + h * 0.1, 1, px + pw * 0.45, gy + h * 0.1, pw);
            lg.addColorStop(0, 'rgba(255,200,120,.4)'); lg.addColorStop(1, 'rgba(255,200,120,0)');
            fctx.fillStyle = lg; fctx.fillRect(px - pw, gy - pw, pw * 3, pw * 2); fctx.restore();
          }
        }

        /* telhado: depósito, ar condicionados, antena */
        if (cfg.tanque) {
          var tx = x + w * 0.2, tw = w * 0.16, th = h * 0.1;
          fctx.fillStyle = css(mix(base, L.sombra, 0.4));
          fctx.fillRect(tx, top - th, tw, th);
          fctx.beginPath(); fctx.ellipse(tx + tw / 2, top - th, tw / 2, th * 0.22, 0, 0, 6.283); fctx.fill();
        }
        for (var ac = 0; ac < (cfg.ac || 0); ac++) {
          fctx.fillStyle = css(mix(base, L.sombra, 0.3));
          fctx.fillRect(x + w * (0.5 + ac * 0.14), top - h * 0.04, w * 0.1, h * 0.04);
        }
        if (cfg.antena) {
          var ax = x + w * 0.7;
          fctx.fillStyle = css(L.sombra); fctx.fillRect(ax, top - h * 0.14, 1.5, h * 0.14);
          if (L.noite) balizas.push({ x: ax, y: top - h * 0.14, p: hash(x, 5) });
        }
      }

      function janelaPath(c, x, y, w, h, arco) {
        c.beginPath();
        if (arco) {
          var r = w / 2;
          c.moveTo(x, y + h);
          c.lineTo(x, y + r);
          c.arc(x + r, y + r, r, Math.PI, 0);
          c.lineTo(x + w, y + h);
          c.closePath();
        } else {
          c.rect(x, y, w, h);
        }
      }

      function varanda(c, x, y, w, h, base, L, fl, cfg) {
        /* laje com face iluminada em cima */
        c.fillStyle = css(mix(base, L.sombra, 0.42));
        c.fillRect(x, y + h * 0.72, w, h * 0.28);
        c.fillStyle = css(mix(base, L.ambiente, 0.55));
        c.fillRect(x, y + h * 0.72, w, 2);
        /* balaústres */
        c.strokeStyle = css(mix(base, L.sombra, 0.55)); c.lineWidth = 1.4;
        c.beginPath(); c.moveTo(x, y); c.lineTo(x + w, y); c.stroke();
        for (var bx = x; bx <= x + w; bx += w * 0.05) {
          c.beginPath(); c.moveTo(bx, y); c.lineTo(bx, y + h * 0.72); c.stroke();
        }
        /* plantas em maceta, ao jeito da referência */
        var pc = ['#2f5a34', '#3a6b3f', '#4a7a45'];
        for (var i = 0; i < 3; i++) {
          var ppx = x + w * (0.16 + i * 0.34), ppy = y + h * 0.6;
          c.fillStyle = css(mix(base, L.sombra, 0.5));
          c.fillRect(ppx - w * 0.028, ppy, w * 0.056, h * 0.14);
          c.fillStyle = pc[i % 3];
          for (var lf = 0; lf < 6; lf++) {
            var a = -Math.PI / 2 + (hash(fl * 9 + i + lf, 3) - 0.5) * 1.7;
            var d = w * 0.05 * (0.5 + hash(lf + i, 5) * 0.7);
            c.beginPath();
            c.arc(ppx + Math.cos(a) * d, ppy - h * 0.02 + Math.sin(a) * d, w * 0.022, 0, 6.283);
            c.fill();
          }
        }
        /* estendal com roupa a secar */
        if (cfg.estendal && fl % 2 === 0 && L.noite) {
          var cores = ['#c96a5a', '#5a7fc9', '#d9d2b0', '#7fc98a'];
          for (var k = 0; k < 4; k++) {
            c.fillStyle = cores[k]; c.fillRect(x + w * (0.12 + k * 0.22), y - h * 0.02, w * 0.1, h * 0.42);
          }
        }
      }
      function toldo(c, x, y, w, h, seed) {
        var listra = hash(seed, 3) > 0.5 ? ['#b8503a', '#e6dcc6'] : ['#3f6f52', '#e6dcc6'];
        var n = 6;
        for (var i = 0; i < n; i++) {
          c.fillStyle = listra[i % 2];
          c.fillRect(x + w / n * i, y, w / n, h);
        }
        /* sanefa ondulada */
        for (var s = 0; s < n; s++) {
          c.fillStyle = listra[s % 2];
          c.beginPath();
          c.arc(x + w / n * (s + 0.5), y + h, w / n * 0.5, 0, Math.PI);
          c.fill();
        }
        c.fillStyle = 'rgba(0,0,0,.3)'; c.fillRect(x, y + h - 1, w, 1.5);
      }

      /* ---------- candeeiro ---------- */
      function candeeiro(L, x, hgt) {
        var top = sy - hgt;
        fctx.strokeStyle = css(mix(rgb('#20242c'), L.ambiente, 0.3));
        fctx.lineWidth = Math.max(2, largura * 0.004);
        fctx.beginPath(); fctx.moveTo(x, sy); fctx.lineTo(x, top);
        fctx.quadraticCurveTo(x, top - hgt * 0.06, x + hgt * 0.12, top - hgt * 0.04); fctx.stroke();
        var lx = x + hgt * 0.12, ly = top - hgt * 0.04;
        if (L.noite) {
          fctx.save(); fctx.globalCompositeOperation = 'lighter';
          var gl = fctx.createRadialGradient(lx, ly, 1, lx, ly, hgt * 0.5);
          gl.addColorStop(0, L.sodioHalo); gl.addColorStop(1, 'rgba(0,0,0,0)');
          fctx.fillStyle = gl; fctx.beginPath(); fctx.arc(lx, ly, hgt * 0.5, 0, 6.283); fctx.fill();
          fctx.restore();
          candeeiros.push({ x: lx, y: ly, r: hgt * 0.5 });
        }
        fctx.fillStyle = L.noite ? L.sodio : css(mix(rgb('#c9c2b0'), L.ambiente, 0.3));
        fctx.beginPath(); fctx.arc(lx, ly, Math.max(2, largura * 0.006), 0, 6.283); fctx.fill();
      }

      function arvore(L, cx, base, r) {
        fctx.fillStyle = css(mix(L.arvore, L.ambiente, 0.15));
        fctx.fillRect(cx - r * 0.06, base - r * 0.4, r * 0.12, r * 0.4);
        for (var i = 0; i < 6; i++) {
          var a = hash(cx + i, 9) * 6.283, d = r * (0.3 + hash(cx + i, 5) * 0.5);
          fctx.beginPath();
          fctx.arc(cx + Math.cos(a) * d, base - r * 0.5 + Math.sin(a) * d * 0.6, r * (0.3 + hash(i, 3) * 0.3), 0, 6.283);
          fctx.fill();
        }
      }

      function vedacao(L) {
        fctx.fillStyle = css(L.vedacao);
        fctx.fillRect(0, sy - altura * 0.02, largura, altura * 0.006);
        for (var x = 0; x < largura; x += largura * 0.018)
          fctx.fillRect(x, sy - altura * 0.03, Math.max(1, largura * 0.002), altura * 0.03);
      }

      function gerar() {
        cena.width = largura; cena.height = altura;
        fg.width = largura; fg.height = altura;
        cctx.clearRect(0, 0, largura, altura); fctx.clearRect(0, 0, largura, altura);
        estrelas = []; balizas = []; tremulas = []; candeeiros = [];
        var L = LUZ[tema];
        sy = Math.round(altura * 0.82);

        ceu(L);
        /* skyline distante no `fg` para também se refletir, mas atrás dos prédios */
        torres(L, L.longe, 0.18, 0.34, 0.02, 0.05, 0.16, 1000);
        torres(L, L.meio, 0.14, 0.28, 0.024, 0.06, 0.22, 2000);
        torres(L, L.perto, 0.10, 0.22, 0.03, 0.07, 0.3, 3000);

        /* prédios de primeiro plano, com vão entre eles a deixar ver o skyline */
        predio(L, Math.round(largura * 0.13), Math.round(largura * 0.17), Math.round(altura * 0.48),
          { cor: L.fachadas[0], floors: 4, cols: 3, lit: 0.5, varandas: [1, 2], toldos: [], arco: [1], portas: 2, tanque: true, ac: 1, antena: false });
        predio(L, Math.round(largura * 0.335), Math.round(largura * 0.15), Math.round(altura * 0.44),
          { cor: L.fachadas[1], floors: 5, cols: 3, lit: 0.6, varandas: [1, 2, 3], toldos: [1, 3], portas: 2, tanque: false, ac: 2, antena: true, estendal: true });
        predio(L, Math.round(largura * 0.51), Math.round(largura * 0.20), Math.round(altura * 0.50),
          { cor: L.fachadas[2], floors: 3, cols: 4, lit: 0.4, varandas: [1], toldos: [], portas: 3, tanque: true, ac: 1, antena: true, verde: true });

        candeeiro(L, Math.round(largura * 0.07), Math.round(altura * 0.26));
        candeeiro(L, Math.round(largura * 0.315), Math.round(altura * 0.24));
        candeeiro(L, Math.round(largura * 0.495), Math.round(altura * 0.24));
        candeeiro(L, Math.round(largura * 0.73), Math.round(altura * 0.27));
        candeeiro(L, Math.round(largura * 0.90), Math.round(altura * 0.27));
        arvore(L, Math.round(largura * 0.02), sy, largura * 0.05);
        arvore(L, Math.round(largura * 0.97), sy, largura * 0.05);
        vedacao(L);

        /* montar cena: céu+skyline (fg) já desenhado; compor o primeiro plano */
        cctx.drawImage(fg, 0, 0);

        /* rua molhada: base + reflexo espelhado do fg + esbatimento + ondulação */
        cctx.fillStyle = css(L.chao); cctx.fillRect(0, sy, largura, altura - sy);
        cctx.save();
        cctx.beginPath(); cctx.rect(0, sy, largura, altura - sy); cctx.clip();
        cctx.globalAlpha = L.reflexo;
        cctx.translate(0, 2 * sy); cctx.scale(1, -1);
        cctx.filter = 'blur(' + Math.max(2, Math.round(largura * 0.004)) + 'px)';
        cctx.drawImage(fg, 0, 0);
        cctx.restore();
        /* esbatimento do reflexo para o fundo da rua */
        var fade = cctx.createLinearGradient(0, sy, 0, altura);
        fade.addColorStop(0, css(L.chao, 0)); fade.addColorStop(1, css(L.chao, 0.9));
        cctx.fillStyle = fade; cctx.fillRect(0, sy, largura, altura - sy);
        /* ondulação húmida */
        cctx.strokeStyle = css(L.chao, 0.5); cctx.lineWidth = 1;
        for (var ry = sy + 4; ry < altura; ry += 5) {
          cctx.beginPath();
          for (var rx = 0; rx <= largura; rx += 16)
            cctx.lineTo(rx, ry + Math.sin(rx / 40 + ry) * 1.5);
          cctx.stroke();
        }
        /* poças de luz dos candeeiros no chão */
        if (L.noite) for (var c = 0; c < candeeiros.length; c++) {
          var cd = candeeiros[c];
          cctx.save(); cctx.globalCompositeOperation = 'lighter';
          var pool = cctx.createRadialGradient(cd.x, sy + (altura - sy) * 0.15, 1, cd.x, sy + (altura - sy) * 0.15, cd.r * 1.4);
          pool.addColorStop(0, 'rgba(255,180,90,.35)'); pool.addColorStop(1, 'rgba(255,180,90,0)');
          cctx.fillStyle = pool; cctx.fillRect(cd.x - cd.r * 1.5, sy, cd.r * 3, altura - sy);
          cctx.restore();
        }

        /* vinheta */
        var vg = cctx.createRadialGradient(largura / 2, altura * 0.45, largura * 0.3, largura / 2, altura * 0.5, largura * 0.75);
        vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,' + (L.noite ? 0.45 : 0.2) + ')');
        cctx.fillStyle = vg; cctx.fillRect(0, 0, largura, altura);
      }

      function quadro(agora) {
        if (!largura || !altura) return;
        ctx.clearRect(0, 0, largura, altura);
        ctx.drawImage(cena, 0, 0);
        if (tema !== 'escuro') return;

        ctx.fillStyle = '#eaf2ff';
        for (var i = 0; i < estrelas.length; i++) {
          var e = estrelas[i];
          ctx.globalAlpha = Math.max(0, e.a * (0.5 + 0.5 * Math.sin(agora * 0.001 * e.f + e.p)));
          ctx.fillRect(e.x, e.y, e.r, e.r);
        }
        for (var j = 0; j < tremulas.length; j++) {
          var w = tremulas[j];
          ctx.globalAlpha = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(agora * 0.0005 * (1 + w.p * 3) + w.p * 6.283));
          ctx.fillStyle = 'rgba(255,214,150,.9)'; ctx.fillRect(w.x, w.y, w.w, w.h);
        }
        for (var b = 0; b < balizas.length; b++) {
          var z = balizas[b];
          ctx.globalAlpha = Math.sin(agora * 0.002 + z.p * 6.283) > 0 ? 0.95 : 0.1;
          ctx.fillStyle = '#ff4a4a'; ctx.fillRect(z.x - 1.5, z.y - 1.5, 3, 3);
        }
        ctx.globalAlpha = 1;
      }

      return {
        preparar: function (l, a, t) {
          largura = l; altura = a; tema = t;
          if (!largura || !altura) return;
          gerar();
          quadro(performance.now());
        },
        frame: quadro
      };
    }
  });
})();
