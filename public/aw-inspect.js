/* aw-inspect.js — o inspetor de elementos do Area Way
 *
 * Abre-se pelo "Inspecionar" do menu de contexto e encosta-se à DIREITA, a
 * toda a altura, tirando largura à página (como o DevTools recolhido para o
 * lado): nada fica tapado, a página recompõe-se à esquerda e o realce do
 * elemento continua visível.
 *
 * Só o documento é que encolhe: elementos `position:fixed` da página inspecionada
 * continuam a usar a largura da janela, porque encolher a viewport é coisa que
 * nenhum script consegue fazer — é o mesmo que o DevTools do browser mostra.
 *
 * O que se vê é medido, não desenhado:
 *   - árvore de marcação = o DOM real, nó a nó, com a raiz em `<html>` e
 *     qualquer nó desenrolável até ao fim — os limites que existem são
 *     mostrados à frente do nó em causa, não escondidos;
 *   - Estilos = as `CSSStyleRule` das folhas desta página que batem no
 *     elemento (mais o `style=""` inline e as propriedades personalizadas
 *     medidas nele), com o ficheiro de origem e, quando pedido, as regras dos
 *     antepassados;
 *   - Calculados = `getComputedStyle` propriedade a propriedade;
 *   - Caixa = `getBoundingClientRect` + margem/borda/preenchimento medidos;
 *   - Rede = `PerformanceResourceTiming` desta janela;
 *   - Consola = o que a página escreveu na sua própria `console`, mais os
 *     erros e as promessas rejeitadas que o browser lhe declarou;
 *   - Fontes = os `script`, `style`, `link`, `img` e `iframe` que o documento
 *     tem, com o texto dos que são legíveis;
 *   - Tempos = navegação, pintura, marcações, bytes e tarefas longas medidos
 *     nesta janela;
 *   - Aplicação = endereço, título, cookies visíveis a script, armazenamento
 *     local e de sessão, `meta`, ambiente e — quando se resolverem —
 *     IndexedDB, service workers e Cache Storage;
 *   - Memória = `performance.memory`, que só o Chromium expõe.
 *
 * Não é o DevTools do browser — a partir de script não há forma de o abrir, e
 * as separaturas que exigem o que um browser não expõe a uma página (Consola no
 * sentido de REPL, Fontes com pontos de paragem, Desempenho com chama de
 * funções, Memória com heap snapshots) não estão aqui em vez de estarem
 * fingidas.
 *
 * O inspetor mede o documento atual. As páginas externas abrem no separador
 * atual, fora do Area Way, por isso já não há uma ponte remota por iframe.
 *
 * API: open(node) · gotKids · gotDesc · gotNet · close() · isOpen() ·
 *      isPicking() · pick()
 */
(function () {
  'use strict';

  var MAX_ROWS = 4000, MAX_RULES = 60, MAX_DECLS = 80;

  // -----------------------------------------------------------------------
  // Aspeto: marcação escura como no DevTools — etiqueta a roxo/amarelo,
  // atributo a laranja, valor a azul/verde, seletor a lilás.
  // -----------------------------------------------------------------------
  var CSS = [
    'html.awis-dock{width:calc(100% - var(--awis-w,760px));overflow-x:hidden}',
    'html.awis-dock body{min-width:0;max-width:100%}',
    '.awis{--is-bg:#262b45;--is-bg2:#1f2439;--is-row:#313752;--is-fg:#f5f6fa;--is-mut:#9aa2c0;',
    '--is-line:rgba(255,255,255,.09);--is-n:#faf0a5;--is-a:#f0a86b;--is-v:#a5e075;--is-sel:#c18fdd;',
    '--is-hl:#3f78d8;position:fixed;top:0;right:0;bottom:0;width:var(--awis-w,760px);z-index:11600;',
    'display:flex;flex-direction:column;background:var(--is-bg);color:var(--is-fg);',
    'border-left:1px solid var(--is-line);box-shadow:-24px 0 60px -30px rgba(0,0,0,.8);',
    'font-family:var(--font,system-ui);overflow:hidden;animation:awis-in .12s ease-out}',
    '[data-theme=light] .awis{--is-bg:#fff;--is-bg2:#f6f7fb;--is-row:#eceef6;--is-fg:#0a0a0d;',
    '--is-mut:#6b6d80;--is-line:rgba(10,10,13,.12);--is-n:#881280;--is-a:#994500;--is-v:#1a1aa6;',
    '--is-sel:#5b2697;box-shadow:-18px 0 44px -26px rgba(10,10,13,.4)}',
    // tema escolhido na engrenagem: ganha ao tema da página porque vem depois
    '.awis.awis-l{--is-bg:#fff;--is-bg2:#f6f7fb;--is-row:#eceef6;--is-fg:#0a0a0d;',
    '--is-mut:#6b6d80;--is-line:rgba(10,10,13,.12);--is-n:#881280;--is-a:#994500;--is-v:#1a1aa6;',
    '--is-sel:#5b2697;box-shadow:-18px 0 44px -26px rgba(10,10,13,.4)}',
    '.awis.awis-d{--is-bg:#262b45;--is-bg2:#1f2439;--is-row:#313752;--is-fg:#f5f6fa;--is-mut:#9aa2c0;',
    '--is-line:rgba(255,255,255,.09);--is-n:#faf0a5;--is-a:#f0a86b;--is-v:#a5e075;--is-sel:#c18fdd;',
    'box-shadow:-24px 0 60px -30px rgba(0,0,0,.8)}',
    '@keyframes awis-in{from{opacity:0;transform:translateX(20px)}to{opacity:1;transform:none}}',
    '@media(prefers-reduced-motion:reduce){.awis{animation:none}}',
    // barra de separaturas, como na referência
    '.awis-bar{display:flex;align-items:center;gap:6px;padding:0 8px 0 10px;height:36px;',
    'border-bottom:1px solid var(--is-line);background:var(--is-bg2);flex-shrink:0;position:relative}',
    '.awis-tb{display:flex;gap:1px;flex:1;min-width:0;overflow:hidden}',
    '.awis-t{border:0;background:none;color:var(--is-mut);font:inherit;font-size:12px;font-weight:600;',
    'padding:7px 11px;border-radius:8px 8px 0 0;cursor:pointer;white-space:nowrap}',
    '.awis-t[aria-selected=true]{background:var(--is-bg);color:var(--is-fg);',
    'box-shadow:inset 0 -2px 0 var(--is-hl)}',
    '.awis-ic{width:26px;height:26px;border:0;border-radius:7px;background:none;color:var(--is-mut);',
    'font:inherit;font-size:15px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center}',
    '.awis-ic:hover{background:var(--is-row);color:var(--is-fg)}',
    '.awis-ic[aria-pressed=true]{background:var(--is-hl);color:#fff}',
    '.awis-ic svg{width:15px;height:15px;stroke:currentColor;fill:none;stroke-width:1.7;',
    'stroke-linecap:round;stroke-linejoin:round;display:block}',
    '.awis-ic.dots svg{stroke-width:3.6}',
    '.awis-sep{width:1px;height:18px;background:var(--is-line);margin:0 3px;flex-shrink:0}',
    // corpo: árvore à esquerda, painel à direita, separados por uma alça
    '.awis-main{flex:1;min-height:0;display:flex;flex-direction:column}',
    '.awis-main>.awis-body{flex:1;min-height:0}',
    '.awis-drawer{flex:0 0 var(--awis-dh,240px);display:flex;flex-direction:column;min-height:0;',
    'border-top:1px solid var(--is-line);background:var(--is-bg)}',
    '.awis-dgrip{flex:0 0 6px;cursor:row-resize;background:none;border-bottom:1px solid var(--is-line)}',
    '.awis-dgrip:hover{background:var(--is-hl);opacity:.45}',
    '.awis-body{flex:1;min-height:0;display:flex}',
    '.awis-col{display:flex;flex-direction:column;min-height:0;min-width:0;flex:1 1 0}',
    '.awis-col.awis-tree-col{flex:0 0 var(--awis-colw,46%)}',
    '.awis-split{flex:0 0 6px;cursor:col-resize;background:none;border-left:1px solid var(--is-line)}',
    '.awis-split:hover{background:var(--is-hl);opacity:.45}',
    '.awis-scroll{flex:1;min-height:0;overflow:auto}',
    '@media(max-width:900px){.awis-body{flex-direction:column}.awis-col.awis-tree-col{flex:0 0 50%}}',
    // árvore
    '.awis-tree{padding:8px 10px;font-family:var(--mono,ui-monospace);font-size:11.5px;line-height:1.75;',
    'white-space:pre;tab-size:2}',
    '.awis-row{display:block;cursor:pointer;border-radius:4px;padding-left:2px}',
    '.awis-row:hover{background:var(--is-row)}',
    '.awis-row.sel{background:rgba(63,120,216,.28);box-shadow:inset 0 0 0 1px rgba(130,180,255,.55)}',
    '.awis-tw{display:inline-block;width:12px;color:var(--is-mut);cursor:pointer}',
    '.awis-n{color:var(--is-n)}.awis-a{color:var(--is-a)}.awis-v{color:var(--is-v)}',
    '.awis-c{color:var(--is-mut)}.awis-tx{color:var(--is-fg);opacity:.86}',
    '.awis-lim{color:var(--is-mut);font-style:italic}',
    // barra de caminho em baixo, como na referência
    '.awis-crumb{display:flex;flex-wrap:wrap;gap:2px;align-items:center;padding:5px 10px;',
    'border-top:1px solid var(--is-line);font-family:var(--mono,ui-monospace);font-size:11px;',
    'flex-shrink:0;max-height:64px;overflow:auto}',
    '.awis-cb{border:0;background:none;color:var(--is-mut);font:inherit;padding:2px 6px;border-radius:6px;',
    'cursor:pointer;max-width:170px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    'button.awis-cb:hover{background:var(--is-row);color:var(--is-fg)}',
    '.awis-cb.last{color:var(--is-fg);font-weight:600}',
    // painel direito
    '.awis-side{display:flex;flex-direction:column;min-height:0}',
    '.awis-shead{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:7px 10px;',
    'border-bottom:1px solid var(--is-line)}',
    '.awis-tt{font-size:11.5px;font-weight:600;color:var(--is-fg);flex-shrink:0}',
    '.awis-st{border:0;background:none;color:var(--is-mut);font:inherit;font-size:12px;font-weight:600;',
    'padding:5px 9px;border-radius:7px;cursor:pointer}',
    '.awis-st[aria-selected=true]{background:var(--is-row);color:var(--is-fg)}',
    '.awis-f{flex:1;min-width:60px;padding:5px 9px;border:1px solid var(--is-line);border-radius:7px;',
    'background:var(--is-bg2);color:var(--is-fg);font-family:var(--mono,ui-monospace);font-size:11.5px}',
    '.awis-f:focus{outline:1px solid var(--is-hl)}',
    '.awis-sbody{flex:1;min-height:0;overflow:auto;padding:9px 12px;font-family:var(--mono,ui-monospace);',
    'font-size:11.5px;line-height:1.6}',
    '.awis-rule{margin:0 0 12px}',
    '.awis-rsel{color:var(--is-sel)}',
    '.awis-rs{color:var(--is-mut);font-size:10.5px}',
    '.awis-kv{display:flex;justify-content:space-between;gap:14px;padding:0 2px}',
    '.awis-kv i{font-style:normal;color:var(--is-a);flex-shrink:0}',
    '.awis-kv em{font-style:normal;color:var(--is-v);text-align:right;min-width:0;overflow:hidden;',
    'text-overflow:ellipsis;white-space:nowrap}',
    '.awis-kv:hover{background:var(--is-row)}',
    '.awis-h3{font-family:var(--font,system-ui);font-size:11px;font-weight:600;letter-spacing:.04em;',
    'text-transform:uppercase;color:var(--is-mut);padding:9px 0 5px}',
    '.awis-nota{font-family:var(--font,system-ui);font-size:11.5px;color:var(--is-mut);line-height:1.55}',
    // diagrama da caixa
    '.awis-dg{display:flex;flex-direction:column;gap:2px;font-size:11px;margin:6px 0 12px}',
    '.awis-dg>div{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;',
    'border-radius:6px}',
    '.awis-dg b{font-family:var(--mono,ui-monospace);font-weight:600}',
    '.awis-dg .mg{background:rgba(246,191,79,.22)}',
    '.awis-dg .bd{background:rgba(252,141,63,.28)}',
    '.awis-dg .pd{background:rgba(120,180,90,.26)}',
    '.awis-dg .ct{background:rgba(60,120,220,.34)}',
    // tabela de rede
    '.awis-nt{width:100%;border-collapse:collapse;font-family:var(--mono,ui-monospace);font-size:11px}',
    '.awis-nt th{text-align:left;font-family:var(--font,system-ui);font-size:10.5px;text-transform:uppercase;',
    'letter-spacing:.04em;color:var(--is-mut);padding:5px 6px;border-bottom:1px solid var(--is-line);',
    'position:sticky;top:0;background:var(--is-bg)}',
    '.awis-nt td{padding:4px 6px;border-bottom:1px solid var(--is-line);vertical-align:top;max-width:0;',
    'overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.awis-nt td.nm{width:auto;max-width:320px}',
    '.awis-nt tr:hover td{background:var(--is-row)}',
    // separaturas a mais: as que não cabem vão para o «»
    '.awis-more{position:relative}',
    '.awis-pop{position:absolute;top:34px;z-index:5;min-width:230px;max-width:320px;padding:6px;',
    'border:1px solid var(--is-line);border-radius:10px;background:var(--is-bg);color:var(--is-fg);',
    'box-shadow:0 18px 40px -18px rgba(0,0,0,.6);display:flex;flex-direction:column;gap:2px}',
    '.awis-pop b{display:block;padding:5px 8px 3px;font-size:10.5px;font-weight:600;',
    'letter-spacing:.04em;text-transform:uppercase;color:var(--is-mut)}',
    '.awis-pi{display:flex;align-items:center;gap:8px;border:0;background:none;color:var(--is-fg);',
    'font:inherit;font-size:12px;text-align:left;padding:6px 8px;border-radius:7px;cursor:pointer;',
    'justify-content:space-between}',
    '.awis-pi:hover{background:var(--is-row)}',
    '.awis-pi[aria-selected=true]{color:var(--is-hl);font-weight:600}',
    '.awis-pi i{font-style:normal;color:var(--is-mut);font-family:var(--mono,ui-monospace);font-size:11px}',
    '.awis-pi em{font-style:normal;font-family:var(--mono,ui-monospace);font-size:11.5px;min-width:16px}',
    '.awis-pi .sw{width:26px;height:15px;border-radius:8px;background:var(--is-row);position:relative;',
    'flex-shrink:0;box-shadow:inset 0 0 0 1px var(--is-line)}',
    '.awis-pi .sw i{position:absolute;top:2px;left:2px;width:11px;height:11px;border-radius:50%;',
    'background:var(--is-mut);display:block}',
    '.awis-pi.on .sw{background:var(--is-hl)}',
    '.awis-pi.on .sw i{left:13px;background:#fff}',
    // contagens de consola na barra, como o triângulo do Chrome
    '.awis-badge{display:flex;align-items:center;gap:4px;border:0;background:none;color:var(--is-mut);',
    'font:inherit;font-size:11.5px;font-family:var(--mono,ui-monospace);padding:4px 6px;border-radius:7px;cursor:pointer}',
    '.awis-badge:hover{background:var(--is-row);color:var(--is-fg)}',
    '.awis-badge svg{width:14px;height:14px;stroke:currentColor;fill:none;stroke-width:1.7;',
    'stroke-linecap:round;stroke-linejoin:round;display:block;flex-shrink:0}',
    '.awis-badge s{text-decoration:none}',
    '.awis-chips{display:flex;align-items:center;gap:2px;flex-shrink:0}',
    '.awis-badge.has-e{color:#ff8a8a}.awis-badge.has-w{color:#f5c96b}',
    '[data-theme=light] .awis-badge.has-e,.awis.awis-l .awis-badge.has-e{color:#c0303a}',
    '[data-theme=light] .awis-badge.has-w,.awis.awis-l .awis-badge.has-w{color:#8a6100}',
    // barra de estado em baixo, com o que foi medido
    '.awis-status{display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:4px 10px;',
    'border-top:1px solid var(--is-line);background:var(--is-bg2);font-family:var(--mono,ui-monospace);',
    'font-size:10.5px;color:var(--is-mut);flex-shrink:0;max-height:44px;overflow:auto}',
    '.awis-status b{color:var(--is-fg);font-weight:600}',
    // consola
    '.awis-cl{display:flex;gap:8px;padding:3px 4px;border-bottom:1px solid var(--is-line);align-items:baseline}',
    '.awis-cl:hover{background:var(--is-row)}',
    '.awis-cl .t{color:var(--is-mut);flex-shrink:0;font-size:10.5px}',
    '.awis-cl .m{white-space:pre-wrap;word-break:break-word;min-width:0}',
    '.awis-cl.e .m{color:#ff9b9b}.awis-cl.w .m{color:#f5c96b}',
    '[data-theme=light] .awis-cl.e .m,.awis.awis-l .awis-cl.e .m{color:#b3232c}',
    '[data-theme=light] .awis-cl.w .m,.awis.awis-l .awis-cl.w .m{color:#7a5500}',
    '.awis-cl .wh{color:var(--is-mut);font-style:italic;flex-shrink:0}',
    // fontes e código
    '.awis-src{display:flex;justify-content:space-between;gap:12px;padding:3px 4px;',
    'border-bottom:1px solid var(--is-line);cursor:pointer;font-family:var(--mono,ui-monospace);font-size:11px}',
    '.awis-src:hover{background:var(--is-row)}',
    '.awis-src[aria-selected=true]{background:var(--is-row);box-shadow:inset 2px 0 0 var(--is-hl)}',
    '.awis-src span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}',
    '.awis-src .k{color:var(--is-sel);flex-shrink:0;width:66px}',
    '.awis-src .n{flex:1}.awis-src .b{color:var(--is-mut);flex-shrink:0}',
    '.awis-code{white-space:pre-wrap;word-break:break-word;font-family:var(--mono,ui-monospace);',
    'font-size:11px;line-height:1.5;color:var(--is-fg)}',
    // herdado dos antepassados, a pedido
    '.awis-inh{border-top:1px solid var(--is-line);margin-top:10px}',
    '.awis-inh>button{display:flex;width:100%;align-items:center;gap:6px;border:0;background:none;',
    'color:var(--is-mut);font:inherit;font-family:var(--mono,ui-monospace);font-size:11px;',
    'padding:5px 2px;cursor:pointer;text-align:left}',
    '.awis-inh>button:hover{color:var(--is-fg)}',
    '.awis-inh .body{padding:2px 0 8px 12px}',
    '.awis-row.cur{box-shadow:inset 0 0 0 1px rgba(130,180,255,.7)}',
    '.awis-tx-row .awis-n{color:var(--is-mut)}',
    // alça para alargar/encolher o painel
    '.awis-grip{position:absolute;left:0;top:0;bottom:0;width:6px;cursor:col-resize;background:none}',
    '.awis-grip:hover{background:var(--is-hl);opacity:.5}',
    // realce sobre a página
    '.awis-hl{position:fixed;z-index:11550;pointer-events:none;display:none}',
    '.awis-hl.on{display:block}',
    '.awis-hl>i{position:absolute;inset:0;display:block}',
    '.awis-mg{background:rgba(246,191,79,.22)}',
    '.awis-bd{background:rgba(252,141,63,.3)}',
    '.awis-pd{background:rgba(120,180,90,.3)}',
    '.awis-ct{background:rgba(60,120,220,.42);outline:1px solid rgba(130,180,255,.9)}',
    '.awis-taglbl{position:fixed;z-index:11560;pointer-events:none;display:none;padding:3px 7px;',
    'border-radius:6px;background:#262b45;color:#f5f6fa;font-family:var(--mono,ui-monospace);font-size:11px;',
    'box-shadow:0 8px 18px -8px rgba(0,0,0,.7)}',
    '.awis-taglbl.on{display:block}',
    '.awis-hover{position:fixed;z-index:11540;pointer-events:none;display:none;',
    'outline:2px solid rgba(130,180,255,.95);background:rgba(60,120,220,.22)}',
    '.awis-hover.on{display:block}',
    'body.awis-picking{cursor:crosshair}',
    // ===== Escala e toque =====
    // As alças são de `pointer`: sem `touch-action:none` o browser ganha o
    // gesto e cancela o arrasto mal o dedo se mexe um milímetro.
    '.awis-grip,.awis-split,.awis-dgrip{touch-action:none}',
    // Banda estreita: o painel fica com a janela toda — dois painéis lado a
    // lado num ecrã de 360 px não se lêem. A alça da esquerda passa a não
    // ter para onde arrastar e desaparece; a divisão árvore/painho continua,
    // porque essa é vertical.
    '@media(max-width:700px){.awis{width:var(--aw-vw,100vw)}.awis-grip{display:none}.awis-phone-b{display:none}',
    'html.awis-dock{width:100%;overflow-x:visible}',
    '.awis-bar{height:40px;padding:0 6px 0 8px}.awis-t{font-size:11.5px;padding:8px 9px}}',
    // Dedo: alvos de 26 px são impossíveis de acertar; as alças de 6 px não
    // se apanham. O risco fino continua no mesmo sítio — só a área de toque
    // cresce, desenhada com um gradiente em vez de borda.
    '@media(pointer:coarse){.awis-ic{width:38px;height:38px;border-radius:9px}.awis-ic svg{width:19px;height:19px}',
    '.awis-t{padding:10px 13px}.awis-bar{height:44px}',
    '.awis-split{flex-basis:18px;background:linear-gradient(90deg,transparent 8px,var(--is-line) 8px,var(--is-line) 10px,transparent 10px)}',
    '.awis-dgrip{flex-basis:18px;background:linear-gradient(180deg,transparent 8px,var(--is-line) 8px,var(--is-line) 10px,transparent 10px)}}'
  ].join('');

  var ICON = {
    pick: '<svg viewBox="0 0 24 24"><path d="M4 4l7 16 2-6 6-2z"/></svg>',
    close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2"/>' +
      '<path d="M12 2.6v3.2M12 18.2v3.2M2.6 12h3.2M18.2 12h3.2M5.4 5.4l2.3 2.3M16.3 16.3l2.3 2.3M18.6 5.4l-2.3 2.3M7.7 16.3l-2.3 2.3"/></svg>',
    dots: '<svg viewBox="0 0 24 24"><path d="M12 5h.01M12 12h.01M12 19h.01"/></svg>',
    phone: '<svg viewBox="0 0 24 24"><rect x="7" y="2.5" width="10" height="19" rx="2.2"/>' +
      '<path d="M10.5 18.5h3"/></svg>',
    drawer: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2.2"/>' +
      '<path d="M3 14h18"/></svg>',
    warn: '<svg viewBox="0 0 24 24"><path d="M12 3.5l9 16H3z"/><path d="M12 9.5v4M12 16.6h.01"/></svg>',
    err: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9.2 9.2l5.6 5.6M14.8 9.2l-5.6 5.6"/></svg>'
  };

  // A ordem é a do DevTools do Chrome; o que mede cada uma está dito no cartão
  // da barra. Nada aqui é inventado: o que a página não expõe aparece dito.
  var TABS = [
    { k: 'elements', t: 'Elementos' },
    { k: 'console', t: 'Consola' },
    { k: 'sources', t: 'Fontes' },
    { k: 'network', t: 'Rede' },
    { k: 'timings', t: 'Desempenho' },
    { k: 'memory', t: 'Memória' },
    { k: 'app', t: 'Aplicação' }
  ];
  var FULL = { console: 1, network: 1, sources: 1, timings: 1, app: 1, memory: 1 };

  var ui = {
    root: null, hl: null, lbl: null, hov: null, off: null, raf: 0,
    node: null, desc: null, ofs: null, pickFn: null, picking: false,
    width: 0, tab: 'elements', side: 'styles',
    open: [], rows: [], remote: false,
    // estado da árvore remota: meta por id, filhos por pai, pedidos lançados
    rmeta: {}, rkids: {}, rroot: 0, awaited: {},
    askNode: null, askDesc: null, askNet: null, net: null,
    // separaturas novas: o que a página mede, quando ainda não veio é null
    filters: {}, theme: '', pop: null, cur: -1, colw: 0, at: 0,
    gaveta: false, dh: 0, narrow: false, wantes: 0,
    clog: [], cSeen: 0, cDrop: 0, cCap: 0, timer: 0,
    sources: null, srcText: {}, srcSel: -1, srcAsk: {},
    perf: null, app: null, inh: {}, inhAsk: {}, needUrl: false,
    opts: { text: false, attrs: false, inherit: false },
    askConsole: null, askClear: null, askSources: null, askSrc: null,
    askPerf: null, askApp: null, askSel: null, askRules: null, askOpt: null
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function ensureCss() {
    if (document.getElementById('awis-style')) return;
    var s = document.createElement('style');
    s.id = 'awis-style';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  // -----------------------------------------------------------------------
  // Medir
  // -----------------------------------------------------------------------
  function num(v) { return Math.round(parseFloat(v) || 0); }

  function brief(n) {
    var t = n.tagName ? String(n.tagName).toLowerCase() : '';
    if (n.id) t += '#' + n.id;
    if (typeof n.className === 'string' && n.className.trim()) {
      t += '.' + n.className.trim().split(/\s+/).slice(0, 2).join('.');
    }
    return t.slice(0, 44);
  }

  function attrsOf(n, max) {
    var out = {};
    for (var i = 0; i < n.attributes.length && Object.keys(out).length < max; i++) {
      var a = n.attributes[i];
      out[a.name] = a.value.length > 90 ? a.value.slice(0, 90) + '…' : a.value;
    }
    return out;
  }

  function boxOf(cs) {
    return {
      m: [num(cs.marginTop), num(cs.marginRight), num(cs.marginBottom), num(cs.marginLeft)],
      b: [num(cs.borderTopWidth), num(cs.borderRightWidth), num(cs.borderBottomWidth), num(cs.borderLeftWidth)],
      p: [num(cs.paddingTop), num(cs.paddingRight), num(cs.paddingBottom), num(cs.paddingLeft)]
    };
  }

  // Todas as propriedades calculadas que o browser devolve — é o que a
  // separatura "Calculados" mostra, sem recortes.
  function computedOf(cs) {
    var out = [];
    for (var i = 0; i < cs.length; i++) {
      var p = cs[i];
      var v = cs.getPropertyValue(p);
      if (v !== '' && v != null) out.push({ p: p, v: v });
    }
    return out;
  }

  function subset(cs) {
    return {
      display: cs.display, position: cs.position, width: cs.width, height: cs.height,
      fontSize: cs.fontSize, fontFamily: String(cs.fontFamily).split(',')[0].replace(/["']/g, ''),
      color: cs.color, background: cs.backgroundColor
    };
  }

  function declsOf(style) {
    var out = [];
    for (var i = 0; i < style.length && out.length < MAX_DECLS; i++) {
      var p = style[i];
      out.push({ p: p, v: style.getPropertyValue(p), imp: style.getPropertyPriority(p) === 'important' });
    }
    return out;
  }

  // As regras desta página que batem no elemento. Folha de origem alheia não
  // deixa ler `cssRules` — dizemos isso em vez de a esconder.
  function rulesOf(n) {
    var out = [];
    var sheets = document.styleSheets || [];
    for (var i = 0; i < sheets.length && out.length < MAX_RULES; i++) {
      var sh = sheets[i];
      var src = sh.href ? shortH(sh.href) : (sh.ownerNode && sh.ownerNode.id ? '<style#' + sh.ownerNode.id + '>' : '<style>');
      var rules;
      try { rules = sh.cssRules; } catch (e) { out.push({ blocked: true, src: src }); continue; }
      if (rules) walkRules(rules, n, src, out, '');
    }
    return out;
  }

  // Quantas folhas o documento tem e se alguma não deixa ler. Serve para o
  // painel explicar a falta de regras em vez de a disfarçar.
  function sheetStat() {
    var out = { n: 0, blocked: 0 };
    var sheets = document.styleSheets || [];
    for (var i = 0; i < sheets.length; i++) {
      out.n++;
      try { if (!sheets[i].cssRules) out.blocked++; } catch (e) { out.blocked++; }
    }
    return out;
  }

  function shortH(h) {
    try { return new URL(h, location.href).pathname.split('/').pop() || h; } catch (e) { return String(h); }
  }

  function walkRules(rules, n, src, out, media) {
    for (var i = 0; i < rules.length && out.length < MAX_RULES; i++) {
      var r = rules[i];
      if (r.selectorText && r.style) {
        var sels = r.selectorText.split(','), hit = null;
        for (var k = 0; k < sels.length && !hit; k++) {
          var s = sels[k].trim();
          var base = s.replace(/::?[\w-]+(\([^)]*\))?/g, '').trim();
          try { if ((base && n.matches(base)) || n.matches(s)) hit = s; } catch (e) {}
        }
        if (hit) out.push({ sel: hit, src: src, media: media, decls: declsOf(r.style) });
      } else if (r.cssRules) {
        walkRules(r.cssRules, n, src, out, r.conditionText || r.media && r.media.mediaText || media);
      }
    }
  }

  function pathOf(n, max) {
    var out = [];
    for (var p = n; p && p.nodeType === 1 && out.length < max; p = p.parentNode) out.push(brief(p));
    return out.reverse();
  }

  function describe(n) {
    if (n.nodeType === 3) return describeText(n);
    var r = n.getBoundingClientRect();
    var cs = getComputedStyle(n);
    return {
      id: 0, tag: String(n.tagName).toLowerCase(), attrs: attrsOf(n, 12), path: pathOf(n, 8),
      w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.left), y: Math.round(r.top),
      box: boxOf(cs), st: subset(cs), comp: computedOf(cs), rules: rulesOf(n),
      sheets: sheetStat(), vars: varsOf(n, cs), sel: selOf(n),
      inline: n.hasAttribute('style') ? declsOf(n.style) : [],
      evt: evtOfLocal(n),
      kids: n.children.length,
      text: (n.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 200),
      html: (n.outerHTML || '').slice(0, 20000)
    };
  }

  // Nó de texto: sem regras próprias, com caixa medida por Range.
  function describeText(n) {
    var r = null;
    try {
      var rg = document.createRange();
      rg.selectNodeContents(n);
      r = rg.getBoundingClientRect();
    } catch (e) { r = null; }
    var txt = (n.nodeValue || '').replace(/\s+/g, ' ').trim();
    return {
      id: 0, parent: 0, tag: '#text', attrs: {}, tx: 1, path: pathOf(n.parentNode, 8), kids: 0,
      w: r ? Math.round(r.width) : 0, h: r ? Math.round(r.height) : 0,
      x: r ? Math.round(r.left) : 0, y: r ? Math.round(r.top) : 0,
      box: { m: [0, 0, 0, 0], b: [0, 0, 0, 0], p: [0, 0, 0, 0] }, st: {},
      comp: [], rules: [], inline: [], vars: [], sheets: sheetStat(), sel: '',
      text: txt.slice(0, 400), html: txt.slice(0, 20000),
      nota: 'nó de texto: não tem regras próprias, o estilo vem do elemento pai'
    };
  }

  // -----------------------------------------------------------------------
  // Coletores desta página
  // -----------------------------------------------------------------------
  // As mesmas leituras que o script injetado faz do outro lado, feitas aqui
  // quando o inspetor está na própria página do Area Way.
  var t0 = Date.now();
  var clog = [], CMAX = 300, cdrop = 0;

  function fmt(v) {
    try {
      if (typeof v === 'string') return v;
      if (v && v.nodeType === 1) return '<' + String(v.tagName).toLowerCase() + '>';
      if (v && typeof v === 'object') return JSON.stringify(v).slice(0, 300);
      return String(v);
    } catch (e) { return '[objeto]'; }
  }

  function cpush(level, text, where) {
    if (clog.length >= CMAX) { cdrop++; return; }
    clog.push({ level: level, text: String(text).slice(0, 400), at: Date.now() - t0, where: where || '' });
  }

  (function () {
    var lv = ['log', 'info', 'warn', 'error', 'debug'];
    for (var i = 0; i < lv.length; i++) (function (k) {
      var old = console[k];
      console[k] = function () {
        var a = [];
        for (var j = 0; j < arguments.length; j++) a.push(fmt(arguments[j]));
        cpush(k, a.join(' '));
        if (typeof old === 'function') { try { old.apply(console, arguments); } catch (e) {} }
      };
    })(lv[i]);
    window.addEventListener('error', function (e) {
      var n = e && e.target;
      if (n && n !== window && n.nodeType === 1) {
        cpush('error', 'recurso não carregou: ' + shortName(n.src || n.href || '') +
          ' (' + String(n.tagName).toLowerCase() + ')', 'recurso');
        return;
      }
      cpush('error', ((e && e.message) || 'erro') +
        (e && e.filename ? ' @ ' + String(e.filename).split('/').pop() + ':' + (e.lineno || 0) : ''));
    }, true);
    window.addEventListener('unhandledrejection', function (e) {
      cpush('error', 'promessa rejeitada: ' + fmt(e && e.reason));
    });
  })();

  function consolaLocal(desde) {
    var d = desde || 0;
    return { rows: clog.slice(d), n: clog.length, drop: cdrop, since: d };
  }

  // Seletor real, pelo caminho até ao primeiro antepassado com id.
  function cssId(s) {
    if (window.CSS && CSS.escape) return CSS.escape(s);
    return String(s).replace(/[^a-zA-Z0-9_-]/g, '\\$&');
  }

  function selOf(n) {
    if (!n || n.nodeType !== 1) return '';
    var out = [];
    for (var p = n; p && p.nodeType === 1 && out.length < 24; p = p.parentNode) {
      if (p.id && document.getElementById(p.id) === p) { out.unshift('#' + cssId(p.id)); break; }
      var tag = String(p.tagName).toLowerCase();
      var par = p.parentNode, kids = par && par.children ? par.children : [];
      var tot = 0, pos = 0;
      for (var i = 0; i < kids.length; i++) {
        if (kids[i].tagName !== p.tagName) continue;
        tot++;
        if (kids[i] === p) pos = tot;
      }
      out.unshift(tot > 1 ? tag + ':nth-of-type(' + pos + ')' : tag);
      if (p.parentNode && p.parentNode.nodeType === 9) break;
    }
    return out.join(' > ');
  }

  // Handlers escritos no markup, do elemento até ao topo. O que o script ligou
  // com addEventListener não é visível a partir da página, e a separatura diz
  // isso em vez de fingir a lista completa que o Chrome mostra por outros meios.
  function evtOfLocal(n) {
    var out = [], i = 0;
    for (var e = n; e && i < 40; e = e.parentNode, i++) {
      if (e.nodeType !== 1 || !e.attributes) continue;
      var on = [];
      for (var j = 0; j < e.attributes.length; j++) {
        var a = e.attributes[j];
        if (/^on[a-z]+$/i.test(a.name)) {
          on.push({ n: a.name.slice(2).toLowerCase(),
            v: String(a.value).replace(/\s+/g, ' ').slice(0, 90) });
        }
      }
      if (on.length) out.push({ el: brief(e), tag: String(e.tagName).toLowerCase(), on: on });
    }
    return out;
  }

  // Propriedades personalizadas: percorrer as calculadas não as devolve, por
  // isso recolhemos os nomes declarados nas folhas e medimos cada um aqui.
  var varNames = null;

  function gatherVarNames(rules, bag) {
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i];
      if (r.style) {
        for (var k = 0; k < r.style.length; k++) {
          if (String(r.style[k]).indexOf('--') === 0) bag[r.style[k]] = 1;
        }
      } else if (r.cssRules) gatherVarNames(r.cssRules, bag);
    }
  }

  function varNameList() {
    if (varNames) return varNames;
    var bag = {};
    var sheets = document.styleSheets || [];
    for (var i = 0; i < sheets.length; i++) {
      var rules;
      try { rules = sheets[i].cssRules; } catch (e) { continue; }
      if (rules) gatherVarNames(rules, bag);
    }
    varNames = [];
    for (var k in bag) if (Object.prototype.hasOwnProperty.call(bag, k)) varNames.push(k);
    return varNames.slice(0, 120);
  }

  function varsOf(n, cs) {
    var out = [], names = varNameList(), i, v;
    for (i = 0; i < names.length && out.length < 60; i++) {
      try { v = cs.getPropertyValue(names[i]); } catch (e) { v = ''; }
      if (v) out.push({ p: names[i], v: String(v).slice(0, 120) });
    }
    if (n.style) {
      for (i = 0; i < n.style.length && out.length < 60; i++) {
        if (String(n.style[i]).indexOf('--') === 0) {
          out.push({ p: n.style[i], v: String(n.style.getPropertyValue(n.style[i])).slice(0, 120) });
        }
      }
    }
    return out;
  }

  // Só as regras de um antepassado, para as secções "Herdado de".
  function rulesBundle(n) {
    var cs = null;
    if (n.nodeType === 1) { try { cs = getComputedStyle(n); } catch (e) { cs = null; } }
    return {
      rules: cs ? rulesOf(n) : [], sheets: sheetStat(), vars: cs ? varsOf(n, cs) : [],
      inline: n.hasAttribute && n.hasAttribute('style') ? declsOf(n.style) : []
    };
  }

  var lcpAt = 0, longN = 0, longMs = 0;
  if (typeof PerformanceObserver === 'function') {
    try {
      new PerformanceObserver(function (l) {
        var es = l.getEntries();
        if (es.length) lcpAt = Math.round(es[es.length - 1].startTime);
      }).observe({ type: 'largest-contentful-paint', buffered: true });
    } catch (e) {}
    try {
      new PerformanceObserver(function (l) {
        var es = l.getEntries();
        for (var i = 0; i < es.length; i++) { longN++; longMs += es[i].duration; }
      }).observe({ type: 'longtask', buffered: true });
    } catch (e) {}
  }

  function perfLocal() {
    var out = { nav: null, paint: [], marks: [], resources: 0, bytes: 0, blocks: 0,
      lcp: lcpAt, longN: longN, longMs: Math.round(longMs), all: 0,
      ready: document.readyState, mem: null };
    try {
      var nav = (performance.getEntriesByType('navigation') || [])[0];
      if (nav) out.nav = {
        ttfb: Math.round(nav.responseStart - (nav.fetchStart || 0)),
        dcl: Math.round(nav.domContentLoadedEventEnd || 0),
        load: Math.round(nav.loadEventEnd || 0),
        dur: Math.round(nav.duration || 0)
      };
      var p = performance.getEntriesByType('paint') || [];
      for (var i = 0; i < p.length; i++) out.paint.push({ name: p[i].name, at: Math.round(p[i].startTime) });
      var m = performance.getEntriesByType('mark') || [];
      for (var k = 0; k < m.length && out.marks.length < 40; k++) {
        out.marks.push({ name: m[k].name, at: Math.round(m[k].startTime) });
      }
      var r = performance.getEntriesByType('resource') || [];
      out.resources = r.length;
      for (var j = 0; j < r.length; j++) {
        out.bytes += (r[j].transferSize || 0);
        if ((r[j].duration || 0) > 50) out.blocks++;
      }
    } catch (e) {}
    try { out.all = document.getElementsByTagName('*').length; } catch (e) {}
    try {
      if (performance.memory) out.mem = {
        used: performance.memory.usedJSHeapSize || 0,
        total: performance.memory.totalJSHeapSize || 0,
        limit: performance.memory.jsHeapSizeLimit || 0
      };
    } catch (e) {}
    return out;
  }

  var srcReg = [];

  function srcRow(kind, name, addr, bytes, note, node, read) {
    if (srcReg.length >= 400) return null;
    srcReg.push(read ? node : null);
    return { i: srcReg.length - 1, kind: kind, name: shortName(name), addr: addr || '',
      bytes: bytes || 0, note: note || '' };
  }

  function sourcesLocal() {
    srcReg = [];
    var out = [], i, n, r;
    var sc = document.getElementsByTagName('script');
    for (i = 0; i < sc.length; i++) {
      n = sc[i];
      r = srcRow('script', n.src || '<script> escrito na página', n.src || '',
        n.src ? 0 : (n.textContent || '').length,
        n.src ? 'endereço fora daqui; bytes na separatura Rede' : 'texto legível', n, !n.src);
      if (r) out.push(r);
    }
    var st = document.getElementsByTagName('style');
    for (i = 0; i < st.length; i++) {
      r = srcRow('style', '<style> escrito na página', '', (st[i].textContent || '').length,
        'texto legível', st[i], true);
      if (r) out.push(r);
    }
    var sheets = document.styleSheets || [];
    for (i = 0; i < sheets.length; i++) {
      if (!sheets[i].href) continue;
      var ok = true;
      try { ok = !!sheets[i].cssRules; } catch (e) { ok = false; }
      r = srcRow('folha', sheets[i].href, sheets[i].href, 0,
        ok ? 'regras legíveis daqui' : 'origem alheia — o browser não deixa ler as regras', null, false);
      if (r) out.push(r);
    }
    var im = document.getElementsByTagName('img');
    for (i = 0; i < im.length && out.length < 400; i++) {
      r = srcRow('imagem', im[i].currentSrc || im[i].src || '(sem endereço)', im[i].src || '', 0,
        (im[i].naturalWidth || 0) + '×' + (im[i].naturalHeight || 0) + ' px naturais', null, false);
      if (r) out.push(r);
    }
    var lv = document.getElementsByTagName('link');
    for (i = 0; i < lv.length && out.length < 400; i++) {
      r = srcRow('link', lv[i].href, lv[i].href, 0, lv[i].rel || '', null, false);
      if (r) out.push(r);
    }
    var fr = document.getElementsByTagName('iframe');
    for (i = 0; i < fr.length && out.length < 400; i++) {
      r = srcRow('frame', fr[i].src || '(sem endereço)', fr[i].src || '', 0, '', null, false);
      if (r) out.push(r);
    }
    return out;
  }

  function srcTextLocal(i) {
    var n = srcReg[i];
    if (!n) return null;
    return String(n.textContent || '').slice(0, 200000);
  }

  function storeLocal(st) {
    var out = { n: 0, bytes: 0, keys: [], blocked: false };
    if (!st) { out.blocked = true; return out; }
    try {
      out.n = st.length;
      for (var i = 0; i < st.length && out.keys.length < 40; i++) {
        var k = st.key(i), v = '';
        try { v = st.getItem(k) || ''; } catch (e) {}
        out.bytes += k.length + v.length;
        out.keys.push({ k: k, b: k.length + v.length });
      }
    } catch (e) { out.blocked = true; }
    return out;
  }

  function appLocal(done) {
    var out = {
      url: document.baseURI, title: document.title || '', charset: document.characterSet,
      lang: document.documentElement.lang || '', cookies: [], cookieBytes: 0, cookieNote: '',
      local: storeLocal(window.localStorage), session: storeLocal(window.sessionStorage),
      meta: [], idb: null, sw: null, caches: null,
      env: {
        ua: String(navigator.userAgent || '').slice(0, 180),
        lang: navigator.language || '', onLine: navigator.onLine !== false,
        dpr: devicePixelRatio || 1, screen: (screen.width || 0) + '×' + (screen.height || 0),
        win: window.innerWidth + '×' + window.innerHeight,
        secure: !!window.isSecureContext, ref: document.referrer || ''
      }
    };
    try {
      var raw = document.cookie || '', parts = raw ? raw.split(';') : [];
      out.cookieBytes = raw.length;
      for (var i = 0; i < parts.length && i < 30; i++) out.cookies.push(parts[i].split('=')[0].trim());
      out.cookieNote = parts.length ? '' : 'zero visíveis a script: ou não há, ou são httpOnly — daqui não se distingue';
    } catch (e) { out.cookieNote = 'cookies não acessíveis a partir daqui'; }
    var mt = document.getElementsByTagName('meta');
    for (var j = 0; j < mt.length && out.meta.length < 24; j++) {
      var nm = mt[j].name || mt[j].getAttribute('http-equiv');
      if (nm) out.meta.push({ n: nm, v: String(mt[j].content || '').slice(0, 120) });
    }
    var pend = 0;
    function fin() { done(out); }
    if (window.indexedDB && typeof window.indexedDB.databases === 'function') {
      pend++;
      try {
        window.indexedDB.databases().then(function (l) {
          out.idb = (l || []).map(function (d) { return { n: d.name || '(sem nome)', v: d.version || 0 }; });
          fin();
        }, function () { out.idb = 'recusado'; fin(); });
      } catch (e) { out.idb = 'indisponível'; pend--; }
    }
    if (navigator.serviceWorker && typeof navigator.serviceWorker.getRegistrations === 'function') {
      pend++;
      try {
        navigator.serviceWorker.getRegistrations().then(function (l) {
          out.sw = (l || []).map(function (d) { return shortName(d.scope || ''); });
          fin();
        }, function () { out.sw = 'recusado'; fin(); });
      } catch (e) { out.sw = 'indisponível'; pend--; }
    }
    if (window.caches && typeof caches.keys === 'function') {
      pend++;
      try {
        caches.keys().then(function (l) { out.caches = l || []; fin(); },
          function () { out.caches = 'recusado'; fin(); });
      } catch (e) { out.caches = 'indisponível'; pend--; }
    }
    if (!pend) done(out);
  }

  // -----------------------------------------------------------------------
  // Árvore de marcação
  // -----------------------------------------------------------------------
  // Local: andamos pelo DOM verdadeiro, nó a nó. Remoto: a página do painel
  // devolve a cadeia de antepassados com os irmãos de cada nível e, a partir
  // daí, os filhos de cada nó quando o desenrolamos. O pai virtual `0` é o
  // documento — é dele que pendura o `<html>`.
  function isOpenLocal(n) { return ui.open.indexOf(n) >= 0; }

  // Com a opção «nós de texto» ligada, a árvore mostra também o texto que
  // existe entre os elementos — comentários ficam de fora, porque não são
  // pedidos por nenhuma opção.
  function kidsOf(n) {
    if (!ui.opts.text) return n.children || [];
    var out = [];
    for (var i = 0; i < n.childNodes.length; i++) {
      var k = n.childNodes[i];
      if (k.nodeType === 1 || (k.nodeType === 3 && /\S/.test(k.nodeValue || ''))) out.push(k);
    }
    return out;
  }

  function localRows() {
    var rows = [];
    (function walk(n, depth) {
      if (rows.length >= MAX_ROWS) return;
      if (n.nodeType === 3) {
        rows.push({ el: n, depth: depth, tx: 1, sel: n === ui.node, kids: 0, open: false,
          tag: '#text', attrs: {}, text: (n.nodeValue || '').replace(/\s+/g, ' ').trim() });
        return;
      }
      var kids = kidsOf(n), open = isOpenLocal(n);
      rows.push({ el: n, depth: depth, open: open, sel: n === ui.node, kids: kids.length,
        tag: String(n.tagName).toLowerCase(), attrs: attrsOf(n, ui.opts.attrs ? 16 : 4),
        text: kids.length ? '' : (n.textContent || '').replace(/\s+/g, ' ').trim() });
      if (open) {
        for (var i = 0; i < kids.length; i++) walk(kids[i], depth + 1);
        if (kids.length > 400) rows.push({ lim: kids.length, depth: depth + 1 });
      }
    })(document.documentElement, 0);
    if (rows.length >= MAX_ROWS) rows.push({ lim: MAX_ROWS, depth: 0, cap: true });
    return rows;
  }

  function remoteRows() {
    var rows = [];
    (function walk(list, depth) {
      for (var i = 0; i < list.length && rows.length < MAX_ROWS; i++) {
        var m = list[i];
        if (m.more) { rows.push({ more: m.more, depth: depth }); continue; }
        var open = ui.open.indexOf(m.id) >= 0;
        rows.push({ id: m.id, depth: depth, open: open, sel: m.id === ui.desc.id, kids: m.kids,
          tag: m.tag, attrs: m.attrs, text: m.text, more: m.more, tx: m.tx });
        if (open) {
          var kids = ui.rkids[m.id];
          if (kids && !ui.trunc[m.id]) { walk(kids, depth + 1); }
          else if (m.kids) {
            // lista incompleta ou ainda não pedida: pedimos a inteira e
            // mostramos o que já temos enquanto a página não responde.
            askKids(m.id);
            if (kids && kids.length) walk(kids, depth + 1);
            else rows.push({ pending: true, depth: depth + 1 });
          }
        }
      }
    })(ui.rkids[0] || [], 0);
    if (rows.length >= MAX_ROWS) rows.push({ lim: MAX_ROWS, depth: 0, cap: true });
    return rows;
  }

  // Registramos o que veio com o `describe`: meta por id e filhos por pai.
  function adopt(list) {
    for (var i = 0; i < (list || []).length; i++) {
      if (!list[i].more) ui.rmeta[list[i].id] = list[i];
    }
    return list || [];
  }

  function seedRemote(desc) {
    ui.rmeta = {};
    ui.rkids = {};
    ui.trunc = {};
    ui.open = [];
    var chain = desc.chain || [];
    for (var i = 0; i < chain.length; i++) {
      var lvl = chain[i];
      ui.rmeta[lvl.id] = lvl;
      ui.open.push(lvl.id);
      if (lvl.sibs) {
        ui.rkids[lvl.parent] = adopt(lvl.sibs);
        // lista recortada: ao desenrolar este nó pedimos a inteira
        for (var k = 0; k < lvl.sibs.length; k++) {
          if (lvl.sibs[k].more) ui.trunc[lvl.parent] = true;
        }
      }
    }
    if (chain.length && !ui.rkids[0]) ui.rkids[0] = adopt([chain[0]]);
    if (desc.id && ui.open.indexOf(desc.id) < 0) ui.open.push(desc.id);
  }

  // Um pedido por nível, e só uma vez: enquanto a resposta não vem mostramos
  // a linha de espera em vez de insistir.
  function askKids(id) {
    if (!ui.askNode || ui.awaited[id]) return;
    ui.awaited[id] = true;
    ui.askNode(id);
  }

  function rowHtml(r, i) {
    if (r.lim) {
      return '<div class="awis-row" style="padding-left:' + (r.depth * 12) + 'px"><span class="awis-lim">' +
        (r.cap ? 'árvore mostrada até ' + r.lim + ' linhas — o resto está no DOM, desenrola para ver'
          : '… ' + r.lim + ' filhos deste nó') + '</span></div>';
    }
    if (r.pending) {
      return '<div class="awis-row" style="padding-left:' + (r.depth * 12) + 'px"><span class="awis-lim">' +
        'a carregar este nível na página…</span></div>';
    }
    if (r.more) {
      return '<div class="awis-row" style="padding-left:' + (r.depth * 12) + 'px"><span class="awis-lim">' +
        '… ' + r.more + ' irmão(s) além destes no mesmo pai — estão no DOM, pede-o ao browser' +
        '</span></div>';
    }
    var pad = r.depth * 12;
    var cur = i === ui.cur ? ' cur' : '';
    if (r.tx) {
      return '<div class="awis-row awis-tx-row' + (r.sel ? ' sel' : '') + cur + '" data-r="' + i +
        '" style="padding-left:' + (pad + 14) + 'px"><span class="awis-tx">"' +
        esc((r.text || '').slice(0, 140)) + ((r.text || '').length > 140 ? '…' : '') + '"</span></div>';
    }
    var tw = r.kids ? (r.open ? '▾' : '▸') : '·';
    var s = '<div class="awis-row' + (r.sel ? ' sel' : '') + cur + '" data-r="' + i + '" style="padding-left:' + pad + 'px">' +
      '<span class="awis-tw" data-tw="' + i + '">' + tw + '</span>' +
      '<span class="awis-c">&lt;</span><span class="awis-n">' + esc(r.tag) + '</span>';
    for (var k in r.attrs) {
      if (!Object.prototype.hasOwnProperty.call(r.attrs, k)) continue;
      s += ' <span class="awis-a">' + esc(k) + '</span><span class="awis-c">=</span><span class="awis-v">"' +
        esc(r.attrs[k]) + '</span>';
    }
    s += '<span class="awis-c">&gt;</span>';
    if (r.text) s += '<span class="awis-tx">' + esc(r.text.slice(0, 120)) + (r.text.length > 120 ? '…' : '') + '</span>';
    if (r.kids && !r.open) s += '<span class="awis-c">…&lt;/' + esc(r.tag) + '&gt;</span>';
    return s + '</div>';
  }

  function treeHtml() {
    ui.rows = ui.remote ? remoteRows() : localRows();
    var body = ui.rows.map(rowHtml).join('');
    if (!body) {
      body = '<div class="awis-row"><span class="awis-lim">' +
        (ui.remote ? 'a pedir a árvore desta página…' : 'este elemento não tem filhos') +
        '</span></div>';
    }
    return '<div class="awis-scroll"><div class="awis-tree">' + body + '</div></div>';
  }

  // Barra de caminho. Cada segmento é um botão: local aponta para o nó,
  // remoto pede o `describe` daquele id à página do painel.
  function crumbHtml() {
    var segs = ui.remote ? remoteChain() : localChain();
    if (!segs.length) return '';
    return segs.map(function (s, i) {
      var last = i === segs.length - 1;
      return (i ? '<span class="awis-cb">›</span>' : '') +
        '<button type="button" class="awis-cb' + (last ? ' last' : '') + '" data-k="' + i +
        '" title="Inspecionar este antepassado">' + esc(s.t) + '</button>';
    }).join('');
  }

  function localChain() {
    return ancestors().map(function (n) { return { t: brief(n), node: n }; });
  }

  function remoteChain() {
    var chain = ui.desc.chain || [];
    return chain.map(function (m) { return { t: briefOf(m), id: m.id }; });
  }

  function briefOf(m) {
    var t = m.tag;
    if (m.attrs && m.attrs.id) t += '#' + m.attrs.id;
    if (m.attrs && m.attrs.class) t += '.' + String(m.attrs.class).trim().split(/\s+/).slice(0, 2).join('.');
    return t.slice(0, 44);
  }

  // -----------------------------------------------------------------------
  // Painel direito
  // -----------------------------------------------------------------------
  function kv(p, v) {
    if (v === '' || v == null) return '';
    return '<div class="awis-kv"><i>' + esc(p) + '</i><em title="' + esc(v) + '">' + esc(v) + '</em></div>';
  }

  function quad(a) { return a[0] + ' · ' + a[1] + ' · ' + a[2] + ' · ' + a[3]; }

  function matchFilter(text) {
    return !filt() || String(text).toLowerCase().indexOf(filt().toLowerCase()) >= 0;
  }

  function filt() {
    return ui.filters[ui.tab] || '';
  }

  function stylesHtml(d) {
    var out = '';
    if ((d.vars || []).length) {
      var vs = d.vars.filter(function (x) { return matchFilter(x.p + x.v); });
      if (vs.length) {
        out += '<div class="awis-rule"><div class="awis-rsel">:root {</div>' +
          vs.map(function (x) { return kv(x.p + ':', x.v); }).join('') +
          '<div class="awis-rsel">}</div><div class="awis-rs">propriedades personalizadas medidas neste elemento' +
          '</div></div>';
      }
    }
    var inline = (d.inline || []).filter(function (x) { return matchFilter(x.p + x.v); });
    if ((d.inline || []).length) {
      out += '<div class="awis-rule"><div class="awis-rsel">element.style {</div>' +
        inline.map(function (x) { return kv(x.p + ':', x.v + ';' + (x.imp ? ' !important' : '')); }).join('') +
        '<div class="awis-rsel">}</div><div class="awis-rs">atributo style</div></div>';
    }
    var rules = d.rules || [];
    if (d.nota) out += '<p class="awis-nota">' + esc(d.nota) + '</p>';
    if (!rules.length && !d.nota) {
      // Do menu de contexto vem primeiro uma medida leve; as regras seguem a
      // pedido, portanto até lá dizemos que estão a ser pedidas.
      var nota = ui.remote && !d.sheets ? 'A pedir as regras à página…'
        : d.sheets && d.sheets.n === 0 ? 'O documento não tem folhas de estilo; só o atributo style.'
        : 'Nenhuma regra deste documento bate neste elemento.';
      out += '<p class="awis-nota">' + nota + '</p>';
    }
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i];
      if (r.blocked) {
        out += '<div class="awis-rule"><span class="awis-rs">' + esc(r.src) +
          ': folha de origem alheia — o browser não deixa ler as regras.</span></div>';
        continue;
      }
      if (!matchFilter(r.sel)) continue;
      var decls = (r.decls || []).filter(function (x) { return matchFilter(x.p + x.v); });
      out += '<div class="awis-rule"><div class="awis-rsel">' + esc(r.sel) + ' {</div>' +
        decls.map(function (x) { return kv(x.p + ':', x.v + ';' + (x.imp ? ' !important' : '')); }).join('') +
        '<div class="awis-rsel">}</div><div class="awis-rs">' + esc(r.src) +
        (r.media ? ' · @media ' + esc(r.media) : '') + '</div></div>';
    }
    if (ui.opts.inherit) out += inheritedHtml(d);
    return out;
  }

  // "Herdado de": as regras que batem em cada antepassado, pedidas só quando
  // a secção se abre. Localmente leem-se já; no painel vão lá um a um.
  function inheritedHtml(d) {
    var chain = ui.remote ? (d.chain || []).slice(0, -1) : ancestors().slice(0, -1);
    if (chain.length < 2) return '';
    var out = '<div class="awis-inh">' + chain.map(function (a, i) {
      var key = ui.remote ? a.id : i;
      var name = ui.remote ? briefOf(a) : brief(a);
      var b = ui.inh[key];
      var head = '<button type="button" data-inh="' + key + '" data-lvl="' + i + '">' +
        (b ? '▾' : '▸') + ' Herdado de ' + esc(name) + '</button>';
      if (!b) return head;
      if (b.pending) {
        return head + '<div class="body"><p class="awis-nota">a pedir as regras a este antepassado…</p></div>';
      }
      var rules = (b.rules || []).filter(function (x) { return matchFilter(x.sel); });
      var body = rules.length ? rules.map(function (x) {
        return '<div class="awis-rule"><div class="awis-rsel">' + esc(x.sel) + ' {</div>' +
          (x.decls || []).filter(function (y) { return matchFilter(y.p + y.v); }).map(function (y) {
            return kv(y.p + ':', y.v + ';' + (y.imp ? ' !important' : ''));
          }).join('') + '<div class="awis-rsel">}</div><div class="awis-rs">' + esc(x.src) +
          (x.media ? ' · @media ' + esc(x.media) : '') + '</div></div>';
      }).join('') : '<p class="awis-nota">Nenhuma regra bate neste antepassado.</p>';
      return head + '<div class="body">' + body + '</div>';
    }).join('') + '</div>';
    return out;
  }

  function inheritToggle(key, lvl) {
    if (ui.inh[key]) { delete ui.inh[key]; mount(); return; }
    if (ui.remote) {
      if (ui.askRules && !ui.inhAsk[key]) { ui.inhAsk[key] = true; ui.askRules(key); }
      ui.inh[key] = { pending: true };
    } else {
      var chain = ancestors();
      var n = chain[lvl];
      ui.inh[key] = n ? rulesBundle(n) : { rules: [] };
    }
    mount();
  }

  function computedHtml(d) {
    var list = (d.comp || []).filter(function (x) { return matchFilter(x.p + x.v); });
    if (!list.length) return '<p class="awis-nota">' + (d.comp ? 'Nada corresponde ao filtro.'
      : ui.remote ? 'A pedir os valores calculados à página…' : 'Sem estilos calculados.') + '</p>';
    return list.map(function (x) { return kv(x.p + ':', x.v); }).join('');
  }

  function boxHtml(d) {
    var b = d.box || { m: [0, 0, 0, 0], b: [0, 0, 0, 0], p: [0, 0, 0, 0] };
    return '<div class="awis-dg">' +
      '<div class="mg"><span>margem</span><b>' + quad(b.m) + '</b></div>' +
      '<div class="bd"><span>borda</span><b>' + quad(b.b) + '</b></div>' +
      '<div class="pd"><span>preenchimento</span><b>' + quad(b.p) + '</b></div>' +
      '<div class="ct"><span>conteúdo</span><b>' + d.w + ' × ' + d.h + ' px</b></div></div>' +
      kv('posição na janela:', Math.round(d.x) + ', ' + Math.round(d.y)) +
      kv('escala do ecrã:', (devicePixelRatio || 1) + '×') +
      kv('tamanho no ecrã:', d.w + '×' + d.h + ' px') +
      kv('texto:', d.text) + kv('filhos diretos:', String(d.kids));
  }

  // Eventos do elemento e dos seus antepassados, tal como o `describe` os
  // mediu. Vazio não quer dizer «sem eventos»: quer dizer sem handlers no
  // markup, e a nota diz exatamente isso.
  function eventsHtml(d) {
    if (!d) return '<p class="awis-nota">Sem elemento selecionado.</p>';
    if (d.tx) {
      return '<p class="awis-nota">Nó de texto: os handlers estão no elemento que o contém' +
        ' — selecione-o na árvore para os ver.</p>';
    }
    if (!d.evt) return '<p class="awis-nota">a pedir a medição completa deste elemento…</p>';
    var rows = d.evt;
    var out = '';
    for (var i = 0; i < rows.length; i++) {
      var hits = rows[i].on.filter(function (h) { return matchFilter('on' + h.n + h.v); });
      if (!hits.length) continue;
      out += '<h3 class="awis-h3">' + esc(rows[i].el) + '</h3>' + hits.map(function (h) {
        return kv('on' + h.n + ':', h.v);
      }).join('');
    }
    if (!out) {
      out = '<p class="awis-nota">' + (rows.length
        ? 'Nenhuma linha corresponde ao filtro.'
        : 'Nenhum handler escrito no markup deste elemento nem dos seus antepassados.') + '</p>';
    }
    return out + '<p class="awis-nota">Só se veem handlers no atributo <code>on…</code>: os que o script' +
      ' ligou com addEventListener não são visíveis a partir da página, e não os inventamos.</p>';
  }

  function netTable(rows) {
    if (!rows || !rows.length) {
      return '<p class="awis-nota">' + (ui.remote
        ? 'A página do painel ainda não respondeu ao pedido de tempos de recurso.'
        : 'Sem pedidos de recurso registados nesta janela.') + '</p>';
    }
    return '<table class="awis-nt"><thead><tr><th>Pedido</th><th>Tipo</th><th>Tamanho</th><th>Duração</th><th>Estado</th></tr></thead><tbody>' +
      rows.map(function (e) {
        return '<tr><td class="nm" title="' + esc(e.name) + '">' + esc(shortName(e.name)) + '</td>' +
          '<td>' + esc(e.initiatorType || '—') + '</td>' +
          '<td>' + esc(e.transferSize ? bytes(e.transferSize) : '0 B') + '</td>' +
          '<td>' + esc(Math.round(e.duration || 0) + ' ms') + '</td>' +
          '<td>' + esc(e.responseStatus || '—') + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<p class="awis-nota">' + rows.length + ' pedidos. Tamanho a 0 B é o browser a não divulgar bytes de origem' +
      ' alheia sem `Timing-Allow-Origin` — não é estimativa.</p>';
  }

  function shortName(u) {
    var s = String(u).replace(/^https?:\/\//, '').replace(/^www\./, '');
    return s.length > 96 ? s.slice(0, 60) + '…' + s.slice(-30) : s;
  }

  function bytes(n) {
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(1).replace('.', ',') + ' KB';
    return (n / 1048576).toFixed(1).replace('.', ',') + ' MB';
  }

  function localNet() {
    return performance.getEntriesByType('resource').map(function (e) {
      return { name: e.name, initiatorType: e.initiatorType, transferSize: e.transferSize,
        duration: e.duration, responseStatus: e.responseStatus };
    });
  }

  // ---- separaturas novas --------------------------------------------------
  // Tudo o que aqui vai é lido na própria página: o registo da consola, os
  // recursos do documento, os tempos da janela, o armazenamento e o heap.
  function consoleHtml() {
    var f = (ui.filters.console || '').toLowerCase();
    var rows = ui.clog.filter(function (e) {
      return !f || (e.level + ' ' + e.text + ' ' + (e.where || '')).toLowerCase().indexOf(f) >= 0;
    });
    var nota = '<p class="awis-nota">Registo apanhado pela própria página' +
      (ui.remote ? ' dentro do painel' : ' desta janela') +
      ' — o que foi escrito antes de o script lá estar não se recupera.' +
      (ui.cDrop ? ' Além das ' + (ui.cCap || CMAX) + ' linhas guardadas ficaram ' + ui.cDrop + '.' : '') + '</p>';
    if (!rows.length) {
      return nota + '<p class="awis-nota">' + (ui.clog.length ? 'Nada corresponde ao filtro.'
        : 'A consola desta página está vazia.') + '</p>';
    }
    return nota + rows.map(function (e) {
      var c = e.level === 'error' ? ' e' : e.level === 'warn' ? ' w' : '';
      return '<div class="awis-cl' + c + '"><span class="t">+' + e.at + ' ms</span>' +
        '<span class="m">' + esc(e.level + ': ' + e.text) + '</span>' +
        (e.where ? '<span class="wh">' + esc(e.where) + '</span>' : '') + '</div>';
    }).join('');
  }

  function srcRowAt(i) {
    var list = ui.sources || [];
    for (var k = 0; k < list.length; k++) if (list[k].i === i) return list[k];
    return null;
  }

  function sourcesHtml() {
    if (!ui.sources) {
      return '<p class="awis-nota">' + (ui.remote ? 'a pedir as fontes à página do painel…'
        : 'a listar as fontes desta página…') + '</p>';
    }
    if (!ui.sources.length) return '<p class="awis-nota">O documento não tem script, folha, imagem nem frame.</p>';
    var f = (ui.filters.sources || '').toLowerCase();
    var rows = ui.sources.filter(function (s) {
      return !f || (s.kind + ' ' + s.name + ' ' + s.note).toLowerCase().indexOf(f) >= 0;
    });
    var out = '<p class="awis-nota">' + rows.length + ' de ' + ui.sources.length +
      ' recursos que este documento tem. Clique numa linha legível para ver o texto.</p>';
    out += rows.map(function (s) {
      return '<div class="awis-src' + (ui.srcSel === s.i ? ' sel' : '') + '" data-src="' + s.i +
        '" title="' + esc(s.addr || s.note) + '"><span class="k">' + esc(s.kind) + '</span>' +
        '<span class="n">' + esc(s.name) + '</span><span class="b">' +
        esc(s.bytes ? bytes(s.bytes) : '—') + '</span></div>';
    }).join('');
    if (ui.srcSel < 0) return out;
    var row = srcRowAt(ui.srcSel), t = ui.srcText[ui.srcSel];
    out += '<h3 class="awis-h3">' + esc(row ? row.name : 'fonte') + '</h3>';
    if (t == null) {
      out += '<p class="awis-nota">' + (row && String(row.note).indexOf('legível') < 0
        ? 'texto não legível daqui: ' + esc(row.note) + '.' : 'a pedir o texto…') + '</p>';
    } else {
      out += '<div class="awis-code">' + esc(t) + '</div>' + (t.length >= 200000
        ? '<p class="awis-nota">texto cortado nos 200 000 caracteres que cabem numa resposta.</p>' : '');
    }
    return out;
  }

  function timingsHtml() {
    var p = ui.perf;
    if (!p) {
      return '<p class="awis-nota">' + (ui.remote ? 'a pedir os tempos à página do painel…'
        : 'a medir os tempos desta janela…') + '</p>';
    }
    var out = '';
    if (p.nav) {
      out += '<h3 class="awis-h3">Navegação</h3>' +
        kv('primeiro byte (TTFB):', p.nav.ttfb + ' ms') +
        kv('DOMContentLoaded:', p.nav.dcl + ' ms') +
        kv('load:', p.nav.load + ' ms') +
        kv('duração:', p.nav.dur + ' ms');
    } else {
      out += '<h3 class="awis-h3">Navegação</h3><p class="awis-nota">Sem entrada de navegação: este ' +
        'documento não foi carregado como página nesta janela, ou o browser não lha expõe.</p>';
    }
    if (p.paint && p.paint.length) {
      out += '<h3 class="awis-h3">Pintura</h3>' + p.paint.map(function (e) {
        return kv(e.name + ':', e.at + ' ms');
      }).join('');
    }
    if (p.marks && p.marks.length) {
      out += '<h3 class="awis-h3">Marcações</h3>' + p.marks.map(function (e) {
        return kv(e.name + ':', e.at + ' ms');
      }).join('');
    }
    out += '<h3 class="awis-h3">Recursos</h3>' +
      kv('pedidos:', String(p.resources)) +
      kv('bytes transferidos:', bytes(p.bytes || 0)) +
      kv('acima de 50 ms:', String(p.blocks)) +
      (p.lcp ? kv('maior pintura (LCP):', p.lcp + ' ms') : '') +
      (p.longN ? kv('tarefas longas:', p.longN + ' · ' + p.longMs + ' ms') : '');
    out += '<h3 class="awis-h3">Documento</h3>' +
      kv('elementos no DOM:', String(p.all)) + kv('estado:', p.ready);
    out += '<p class="awis-nota">Sem chama de funções: um browser não expõe o profiler a uma página, ' +
      'por isso não há aqui gráfico de desempenho fingido.</p>';
    return out;
  }

  function memoryHtml() {
    if (!ui.perf) {
      return '<p class="awis-nota">' + (ui.remote ? 'a pedir o heap à página do painel…'
        : 'a medir o heap desta janela…') + '</p>';
    }
    if (!ui.perf.mem) {
      return '<p class="awis-nota">Sem heap: este browser não expõe a memória da pilha JavaScript a ' +
        'uma página — só o Chromium o faz, e com valores arredondados. Não pomos estimativa em vez ' +
        'do que não existe.</p>';
    }
    var m = ui.perf.mem;
    return '<h3 class="awis-h3">Pilha JavaScript</h3>' +
      kv('em uso:', bytes(m.used)) + kv('alocada:', bytes(m.total)) + kv('limite:', bytes(m.limit)) +
      '<p class="awis-nota">Medido com performance.memory, que o browser arredonda para não servir ' +
      'de impressão digital. Não é um retrato do heap, nem um despejo de memória.</p>';
  }

  function storeRows(st, nome) {
    if (!st) return '';
    if (st.blocked) {
      return '<h3 class="awis-h3">' + nome + '</h3><p class="awis-nota">' +
        esc(st.why || ('Este documento não tem ' + nome + ' acessível: o browser não o permite ' +
          'neste tipo de página.')) + '</p>';
    }
    var out = '<h3 class="awis-h3">' + nome + '</h3>' +
      kv('chaves:', String(st.n)) + kv('guardado:', bytes(st.bytes));
    if (!st.n) return out + '<p class="awis-nota">vazio.</p>';
    return out + st.keys.map(function (k) {
      return kv(k.k, k.b + ' caracteres');
    }).join('');
  }

  function appHtml() {
    var a = ui.app;
    if (!a) {
      return '<p class="awis-nota">' + (ui.remote ? 'a pedir a aplicação à página do painel…'
        : 'a ler a aplicação desta janela…') + '</p>';
    }
    var out = '<h3 class="awis-h3">Endereço</h3>' +
      kv('url:', a.url) + kv('título:', a.title) + kv('charset:', a.charset) + kv('idioma:', a.lang) +
      '<h3 class="awis-h3">Cookies</h3>' +
      kv('visíveis a script:', String((a.cookies || []).length)) +
      kv('bytes:', bytes(a.cookieBytes || 0)) +
      ((a.cookies || []).length ? a.cookies.map(function (c) { return kv('nome:', c); }).join('') : '') +
      (a.cookieNote ? '<p class="awis-nota">' + esc(a.cookieNote) + '</p>' : '');
    out += storeRows(a.local, 'localStorage') + storeRows(a.session, 'sessionStorage');
    out += '<h3 class="awis-h3">Meta</h3>' +
      ((a.meta || []).length ? a.meta.map(function (m) { return kv(m.n, m.v); }).join('')
        : '<p class="awis-nota">Sem meta nomeados.</p>');
    out += '<h3 class="awis-h3">Ambiente</h3>' +
      kv('user agent:', a.env.ua) + kv('idioma do browser:', a.env.lang) +
      kv('ligado:', a.env.onLine ? 'sim' : 'não') + kv('escala:', a.env.dpr + '×') +
      kv('ecrã:', a.env.screen) + kv('janela:', a.env.win) +
      kv('contexto seguro:', a.env.secure ? 'sim' : 'não') +
      (a.env.ref ? kv('referer:', a.env.ref) : '');
    out += '<h3 class="awis-h3">Guardado pelo browser</h3>' +
      kv('IndexedDB:', a.idb === null ? 'a resolver…' : fmtIdb(a.idb)) +
      kv('service workers:', a.sw === null ? 'a resolver…' : fmtList(a.sw)) +
      kv('Cache Storage:', a.caches === null ? 'a resolver…' : fmtList(a.caches)) +
      '<p class="awis-nota">Cookies httpOnly, palavras-passe, tokens de sessão e o que outras ' +
      'origens guardam não são visíveis a script — não os inventamos.</p>';
    return out;
  }

  function fmtIdb(l) {
    if (typeof l === 'string') return l;
    if (!l || !l.length) return 'nenhuma base';
    return l.map(function (d) { return d.n + ' v' + d.v; }).join(', ');
  }

  function fmtList(l) {
    if (typeof l === 'string') return l;
    if (!l || !l.length) return 'nenhum';
    return String(l.length) + ': ' + l.join(', ');
  }

  function tabBody() {
    if (ui.tab === 'console') return consoleHtml();
    if (ui.tab === 'network') return netTable(ui.remote ? ui.net : localNet());
    if (ui.tab === 'sources') return sourcesHtml();
    if (ui.tab === 'timings') return timingsHtml();
    if (ui.tab === 'memory') return memoryHtml();
    return appHtml();
  }

  var TAB_TITLE = { console: 'Consola', network: 'Rede', sources: 'Fontes',
    timings: 'Desempenho', app: 'Aplicação', memory: 'Memória' };

  function filterInput(ph, title) {
    return '<input class="awis-f" id="awisF" type="search" placeholder="' + ph + '" title="' + title +
      '" value="' + esc(ui.filters[ui.tab] || '') + '">';
  }

  function fullHtml() {
    var comos = ui.tab === 'console' || ui.tab === 'sources';
    return '<div class="awis-shead"><b class="awis-tt">' + TAB_TITLE[ui.tab] + '</b>' +
      (comos ? filterInput(ui.tab === 'console' ? 'Filtrar consola' : 'Filtrar fontes',
        ui.tab === 'console' ? 'Filtra por nível e texto' : 'Filtra por tipo, nome e nota') : '') +
      (ui.tab === 'console' ? '<button type="button" class="awis-st" data-clear="1">limpar</button>' : '') +
      '</div><div class="awis-sbody">' + tabBody() + '</div>';
  }

  function sideHtml() {
    var d = ui.desc;
    var body = ui.side === 'styles' ? stylesHtml(d) : ui.side === 'computed' ? computedHtml(d)
      : ui.side === 'events' ? eventsHtml(d) : boxHtml(d);
    var heads = '<div class="awis-shead">' +
      '<button type="button" class="awis-st" data-s="styles" aria-selected="' + (ui.side === 'styles') + '">Estilos</button>' +
      '<button type="button" class="awis-st" data-s="computed" aria-selected="' + (ui.side === 'computed') + '">Calculados</button>' +
      '<button type="button" class="awis-st" data-s="box" aria-selected="' + (ui.side === 'box') + '">Caixa</button>' +
      '<button type="button" class="awis-st" data-s="events" aria-selected="' + (ui.side === 'events') + '">Eventos</button>' +
      filterInput('Filtrar estilos', 'Filtra as linhas do painel direito') +
      '</div>';
    return '<div class="awis-col awis-side">' + heads + '<div class="awis-sbody">' + body + '</div></div>';
  }

  // -----------------------------------------------------------------------
  // Janela
  // -----------------------------------------------------------------------
  function bodyHtml() {
    var b;
    if (FULL[ui.tab]) {
      b = '<div class="awis-body"><div class="awis-col">' + fullHtml() + '</div></div>';
    } else {
      b = '<div class="awis-body"><div class="awis-col awis-tree-col">' + treeHtml() +
        '<div class="awis-crumb">' + crumbHtml() + '</div></div>' +
        '<div class="awis-split" id="awisSplit" title="Arrastar para alargar a árvore"></div>' +
        sideHtml() + '</div>';
    }
    // A gaveta é a consola por baixo do que se está a ver, como no Chrome. Não
    // se mostra sobre a própria consola, que já preenche o painel.
    if (ui.gaveta && !FULL[ui.tab]) b += drawerHtml();
    return '<div class="awis-main">' + b + '</div>';
  }

  function counts() {
    var e = 0, w = 0;
    for (var i = 0; i < ui.clog.length; i++) {
      if (ui.clog[i].level === 'error') e++;
      else if (ui.clog[i].level === 'warn') w++;
    }
    return { e: e, w: w };
  }

  function badgeHtml() {
    // Como no Chrome: um chip por nível, e só quando há algo. Os números vêm do
    // registo apanhado nesta página, não de uma contagem inventada.
    var c = counts(), out = '';
    if (c.e) out += '<button type="button" class="awis-badge has-e" data-warn="1" title="' +
      esc(c.e + ' erro(s) no registo desta página') + '">' + ICON.err + '<s>' + c.e + '</s></button>';
    if (c.w) out += '<button type="button" class="awis-badge has-w" data-warn="1" title="' +
      esc(c.w + ' aviso(s) no registo desta página') + '">' + ICON.warn + '<s>' + c.w + '</s></button>';
    return out;
  }

  function drawerHtml() {
    return '<div class="awis-drawer">' +
      '<div class="awis-dgrip" id="awisDgrip" title="Arrastar para alterar a altura da gaveta"></div>' +
      '<div class="awis-shead"><b class="awis-tt">Consola</b>' +
      '<input class="awis-f" id="awisF2" type="search" placeholder="Filtrar consola" ' +
      'title="Filtra por nível e texto" value="' + esc(ui.filters.console || '') + '">' +
      '<button type="button" class="awis-st" data-clear="1">limpar</button>' +
      '<button type="button" class="awis-st" id="awisDx" title="Fechar a gaveta">\u00d7</button></div>' +
      '<div class="awis-sbody awis-dbody">' + consoleHtml() + '</div></div>';
  }

  function barHtml() {
    // Ordem da barra do Chrome: ferramentas de seleção à esquerda, separaturas,
    // e à direita as contagens, a gaveta, as opções e as ações.
    return '<div class="awis-bar">' +
      '<button type="button" class="awis-ic" id="awisPick" aria-pressed="' + (ui.picking ? 'true' : 'false') +
      '" title="Selecionar um elemento na página">' + ICON.pick + '</button>' +
      '<button type="button" class="awis-ic awis-phone-b" id="awisPhone" aria-pressed="' + (ui.narrow ? 'true' : 'false') +
      '" title="' + esc(ui.narrow ? 'devolver a largura à página'
        : 'estreitar a página a 420 px: recompõe a página a sério, mas não emula um telemóvel') +
      '">' + ICON.phone + '</button>' +
      '<span class="awis-sep"></span>' +
      '<span class="awis-tb" id="awisTb">' +
      TABS.map(function (t) {
        return '<button type="button" class="awis-t" data-t="' + t.k + '" aria-selected="' +
          (ui.tab === t.k) + '">' + t.t + '</button>';
      }).join('') + '</span>' +
      '<button type="button" class="awis-t" id="awisMore" title="Mais separaturas">\u00bb</button>' +
      '<span class="awis-sep"></span>' +
      '<span class="awis-chips" id="awisChips">' + badgeHtml() + '</span>' +
      '<button type="button" class="awis-ic" id="awisDrawer" aria-pressed="' + (ui.gaveta ? 'true' : 'false') +
      '" title="Gaveta da consola por baixo da árvore">' + ICON.drawer + '</button>' +
      '<button type="button" class="awis-ic" id="awisGear" aria-pressed="' + (ui.pop === 'gear' ? 'true' : 'false') +
      '" title="Opções do inspetor">' + ICON.gear + '</button>' +
      '<button type="button" class="awis-ic dots" id="awisKebab" aria-pressed="' +
      (ui.pop === 'kebab' ? 'true' : 'false') + '" title="Ações">' + ICON.dots + '</button>' +
      '<button type="button" class="awis-ic" id="awisX" title="Fechar">' + ICON.close + '</button>' +
      popHtml() + '</div>';
  }

  function popHtml() {
    if (ui.pop === 'tabs') {
      return '<div class="awis-pop" style="left:8px"><b>Todas as separaturas</b>' +
        TABS.map(function (t) {
          return '<button type="button" class="awis-pi" data-t="' + t.k + '" aria-selected="' +
            (ui.tab === t.k) + '">' + t.t + '<i>' + (t.k === ui.tab ? 'aberta' : '') + '</i></button>';
        }).join('') + '</div>';
    }
    if (ui.pop === 'gear') {
      var sw = function (k, label, nota) {
        return '<button type="button" class="awis-pi' + (ui.opts[k] ? ' on' : '') + '" data-sw="' + k +
          '" title="' + esc(nota) + '">' + label + '<span class="sw"><i></i></span></button>';
      };
      return '<div class="awis-pop" style="right:8px">' +
        '<b>Tema do painel</b>' +
        '<button type="button" class="awis-pi" data-th="" aria-selected="' + (ui.theme === '') +
        '">Seguir a página<i>' + (ui.theme === '' ? 'auto' : '') + '</i></button>' +
        '<button type="button" class="awis-pi" data-th="light" aria-selected="' + (ui.theme === 'light') +
        '">Claro<i>' + (ui.theme === 'light' ? 'escolhido' : '') + '</i></button>' +
        '<button type="button" class="awis-pi" data-th="dark" aria-selected="' + (ui.theme === 'dark') +
        '">Escuro<i>' + (ui.theme === 'dark' ? 'escolhido' : '') + '</i></button>' +
        '<b>Árvore e estilos</b>' +
        sw('text', 'nós de texto', 'mostra o texto que vive entre os elementos') +
        sw('attrs', 'todos os atributos', 'até 16 atributos por linha em vez de 4') +
        sw('inherit', 'regras herdadas', 'pide as regras de cada antepassado, uma secção de cada vez') +
        '</div>';
    }
    if (ui.pop === 'kebab') {
      var it = function (a, label, nota) {
        return '<button type="button" class="awis-pi" data-act="' + a + '" title="' + esc(nota) + '">' +
          label + '<i>' + esc(nota) + '</i></button>';
      };
      return '<div class="awis-pop" style="right:8px"><b>Inspetor</b>' +
        it('html', 'Copiar HTML', 'o HTML medido deste elemento') +
        it('sel', 'Copiar seletor', 'o seletor CSS deste elemento') +
        it('url', 'Copiar endereço', 'o endereço desta página') +
        it('save', 'Descarregar HTML', 'guarda o elemento como ficheiro') +
        it('clear', 'Limpar consola', 'apaga o registo apanhado') +
        it('all', 'Voltar a medir tudo', 'repete todas as leituras desta página') +
        it('close', 'Fechar inspetor', 'devolve a largura à página') +
        '</div>';
    }
    return '';
  }

  function fmtTime(t) {
    if (!t) return '—';
    var d = new Date(t);
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  }

  function statusHtml() {
    var d = ui.desc || {};
    var nodes = ui.perf ? ui.perf.all : (ui.node ? document.getElementsByTagName('*').length : 0);
    return '<div class="awis-status">' +
      '<span>' + (ui.remote ? 'painel isolado' : 'nesta página') + '</span>' +
      '<span>elemento <b>' + esc(d.tag || '—') + '</b></span>' +
      (nodes ? '<span>DOM <b>' + nodes + '</b> elementos</span>' : '') +
      '<span>consola <b>' + ui.clog.length + '</b> linhas</span>' +
      '<span>medido às <b>' + fmtTime(ui.at) + '</b></span>' +
      '<span>painel <b>' + (ui.width || 0) + ' px</b></span>' +
      (ui.remote ? '<span>ponte por postMessage</span>' : '') +
      '</div>';
  }

  function mount() {
    var d = ui.desc;
    var keep = scrollState();
    if (ui.root) ui.root.remove();
    var r = document.createElement('div');
    r.className = 'awis' + (ui.theme ? ' awis-' + ui.theme : '');
    r.setAttribute('role', 'dialog');
    r.setAttribute('aria-label', 'Inspetor Area Way');
    r.innerHTML = '<div class="awis-grip" id="awisGrip" title="Arrastar para alargar"></div>' +
      barHtml() + bodyHtml() + statusHtml();
    document.body.appendChild(r);
    ui.root = r;
    if (ui.colw) r.style.setProperty('--awis-colw', ui.colw + '%');
    if (ui.dh) r.style.setProperty('--awis-dh', ui.dh + 'px');
    wirePanel(r);
    restoreScroll(keep);
    fitTabs(r);
    paint();
    scrollSelIntoView();
  }

  function scrollState() {
    if (!ui.root) return { tab: ui.tab, side: ui.side, tree: 0, body: 0, gav: 0 };
    var a = ui.root.querySelector('.awis-scroll'), b = ui.root.querySelector('.awis-sbody');
    var g = ui.root.querySelector('.awis-dbody');
    return { tab: ui.tab, side: ui.side, tree: a ? a.scrollTop : 0, body: b ? b.scrollTop : 0,
      gav: g ? g.scrollTop : 0 };
  }

  function restoreScroll(s) {
    if (!ui.root || s.tab !== ui.tab || s.side !== ui.side) return;
    var a = ui.root.querySelector('.awis-scroll'), b = ui.root.querySelector('.awis-sbody');
    var g = ui.root.querySelector('.awis-dbody');
    if (a && s.tree) a.scrollTop = s.tree;
    if (b && s.body) b.scrollTop = s.body;
    if (g && s.gav) g.scrollTop = s.gav;
  }

  // As separaturas que não cabem não desaparecem: vão para o «», que as lista
  // todas. É medido depois de pintadas, por isso acompanha o arrastar da
  // alça e o transbordar do painel.
  function fitTabs(r) {
    var tb = r.querySelector('#awisTb'), more = r.querySelector('#awisMore');
    if (!tb || !more) return;
    more.hidden = tb.scrollWidth <= tb.clientWidth + 4;
  }

  function wirePanel(r) {
    r.querySelector('#awisX').addEventListener('click', close);
    r.querySelector('#awisPick').addEventListener('click', function () {
      if (ui.pickFn) ui.pickFn(); else togglePick();
    });
    r.querySelector('#awisPhone').addEventListener('click', toggleNarrow);
    r.querySelector('#awisDrawer').addEventListener('click', toggleDrawer);
    on(r, 'click', '[data-warn]', function () { goTab('console'); });
    r.querySelector('#awisMore').addEventListener('click', function () { togglePop('tabs'); });
    r.querySelector('#awisGear').addEventListener('click', function () { togglePop('gear'); });
    r.querySelector('#awisKebab').addEventListener('click', function () { togglePop('kebab'); });
    on(r, 'click', '.awis-t[data-t]', function (e, t) { goTab(t.getAttribute('data-t')); });
    on(r, 'click', '.awis-st[data-s]', function (e, t) {
      ui.side = t.getAttribute('data-s');
      // Os eventos chegam na medição completa do elemento; se só tiver chegado
      // a medida leve do menu de contexto, pedimos a completa agora.
      if (ui.side === 'events' && ui.remote && ui.desc && !ui.desc.evt && ui.desc.id && ui.askDesc) {
        ui.askDesc(ui.desc.id);
      }
      mount();
    });
    on(r, 'click', '.awis-pi[data-t]', function (e, t) { ui.pop = null; goTab(t.getAttribute('data-t')); });
    on(r, 'click', '.awis-pi[data-th]', function (e, t) {
      ui.theme = t.getAttribute('data-th');
      mount();
    });
    on(r, 'click', '.awis-pi[data-sw]', function (e, t) { setOpt(t.getAttribute('data-sw')); });
    on(r, 'click', '.awis-pi[data-act]', function (e, t) {
      ui.pop = null;
      doAct(t.getAttribute('data-act'));
    });
    on(r, 'click', '[data-clear]', clearConsole);
    on(r, 'click', '[data-inh]', function (e, t) {
      inheritToggle(t.getAttribute('data-inh'), +t.getAttribute('data-lvl'));
    });
    on(r, 'click', '.awis-src[data-src]', function (e, t) { openSource(+t.getAttribute('data-src')); });
    on(r, 'click', '.awis-cb[data-k]', function (e, t) {
      var seg = (ui.remote ? remoteChain() : localChain())[+t.getAttribute('data-k')];
      if (!seg) return;
      if (seg.node) open(seg.node);
      else if (ui.askDesc) ui.askDesc(seg.id);
    });
    on(r, 'click', '.awis-tw', function (e, t) { toggleRow(+t.getAttribute('data-tw')); });
    on(r, 'click', '.awis-row[data-r]', function (e, t) {
      var row = ui.rows[+t.getAttribute('data-r')];
      if (!row) return;
      ui.cur = +t.getAttribute('data-r');
      if (row.el) open(row.el);
      else if (row.id && ui.askDesc) ui.askDesc(row.id);
    });
    // Um toque fora de um cartão suspenso fecha-o.
    r.addEventListener('click', function (e) {
      if (!ui.pop) return;
      if (e.target.closest && (e.target.closest('.awis-pop') || e.target.closest('#awisGear,' +
          '#awisKebab,#awisMore'))) return;
      ui.pop = null;
      mount();
    });
    var f = r.querySelector('#awisF');
    if (f) f.addEventListener('input', function () {
      ui.filters[ui.tab] = f.value;
      var body = r.querySelector('.awis-sbody');
      if (!body) return;
      body.innerHTML = FULL[ui.tab] ? tabBody()
        : ui.side === 'styles' ? stylesHtml(ui.desc)
        : ui.side === 'computed' ? computedHtml(ui.desc)
        : ui.side === 'events' ? eventsHtml(ui.desc) : boxHtml(ui.desc);
    });
    var g2 = r.querySelector('#awisF2');
    if (g2) g2.addEventListener('input', function () {
      ui.filters.console = g2.value;
      var b = r.querySelector('.awis-dbody');
      if (b) b.innerHTML = consoleHtml();
    });
    on(r, 'click', '#awisDx', function () { ui.gaveta = false; mount(); });
    grip(r.querySelector('#awisGrip'));
    split(r.querySelector('#awisSplit'));
    dgrip(r.querySelector('#awisDgrip'));
  }

  function goTab(k) {
    ui.tab = k;
    ui.pop = null;
    pull(k);
    mount();
  }

  function togglePop(k) {
    ui.pop = ui.pop === k ? null : k;
    mount();
  }

  // Estreitar a página usa a mesma variável da alça, por isso a página
  // recompõe-se mesmo a 420 px. Não há emulação de telemóvel: o user agent e o
  // toque continuam os deste browser, e é isso que o cartão diz.
  function toggleNarrow() {
    if (ui.narrow) {
      ui.narrow = false;
      dock(ui.wantes || 0);
    } else {
      ui.wantes = ui.width;
      ui.narrow = true;
      dock(Math.max(360, vidro().w - 420));
    }
    mount();
  }

  // A gaveta mostra a consola por baixo da árvore, como no Chrome; sobre a
  // consola inteira não faria nada, por isso salta para os Elementos.
  function toggleDrawer() {
    ui.gaveta = !ui.gaveta;
    if (ui.gaveta && FULL[ui.tab]) goTab('elements');
    else mount();
  }

  // As opções de árvore mudam o que a página manda: pedimos de novo o elemento
  // inteiro para a lista se refazer com a opção nova.
  function setOpt(k) {
    ui.opts[k] = !ui.opts[k];
    if (k === 'inherit') { mount(); return; }
    ui.rkids = {};
    ui.rmeta = {};
    ui.trunc = {};
    ui.awaited = {};
    if (ui.remote && ui.askOpt) {
      ui.askOpt({ text: ui.opts.text ? 1 : 0, attrs: ui.opts.attrs ? 1 : 0 });
      if (ui.desc && ui.desc.id && ui.askDesc) ui.askDesc(ui.desc.id);
      else mount();
      return;
    }
    if (ui.node) ui.desc = describe(ui.node);
    mount();
  }

  function doAct(a) {
    if (a === 'html') copyHtml();
    else if (a === 'sel') copySel();
    else if (a === 'url') copyUrl();
    else if (a === 'save') downloadHtml();
    else if (a === 'clear') clearConsole();
    else if (a === 'all') remeasure(true);
    else if (a === 'close') close();
  }

  function copyHtml() {
    var html = ui.node ? ui.node.outerHTML.slice(0, 20000) : (ui.desc && ui.desc.html) || '';
    if (window.AwContext) AwContext.copy(html, html ? 'HTML copiado' : 'Sem HTML para copiar');
  }

  function copySel() {
    if (!ui.remote) {
      var s = ui.node ? selOf(ui.node) : '';
      if (window.AwContext) AwContext.copy(s, s ? 'Seletor copiado' : 'Sem elemento selecionado');
      return;
    }
    if (!ui.desc || !ui.desc.id) return;
    if (ui.desc.sel) {
      if (window.AwContext) AwContext.copy(ui.desc.sel, 'Seletor copiado');
      return;
    }
    if (ui.askSel) ui.askSel(ui.desc.id);
  }

  function copyUrl() {
    if (!ui.remote) {
      if (window.AwContext) AwContext.copy(location.href, 'Endereço copiado');
      return;
    }
    if (ui.app && ui.app.url) {
      if (window.AwContext) AwContext.copy(ui.app.url, 'Endereço copiado');
      return;
    }
    ui.needUrl = true;
    if (ui.askApp) ui.askApp();
    if (window.AwContext) AwContext.copy('', 'A pedir o endereço à página…');
  }

  function downloadHtml() {
    var html = ui.node ? ui.node.outerHTML : (ui.desc && ui.desc.html) || '';
    if (!html) {
      if (window.AwContext) AwContext.copy('', 'Sem HTML para guardar');
      return;
    }
    try {
      var blob = new Blob(['<!DOCTYPE html>\n' + html], { type: 'text/html;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = ((ui.desc && ui.desc.tag) || 'elemento') + '-area-way.html';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    } catch (e) {
      if (window.AwContext) AwContext.copy(html, 'Download indisponível: HTML copiado');
    }
  }

  function openSource(i) {
    ui.srcSel = ui.srcSel === i ? -1 : i;
    if (ui.srcSel < 0) { mount(); return; }
    var row = srcRowAt(i);
    if (!row || String(row.note).indexOf('legível') < 0) { mount(); return; }
    if (ui.srcText[i] != null) { mount(); return; }
    if (ui.remote) {
      if (ui.askSrc && !ui.srcAsk[i]) { ui.srcAsk[i] = true; ui.askSrc(i); }
    } else {
      ui.srcText[i] = srcTextLocal(i);
    }
    mount();
  }

  function clearConsole() {
    if (ui.remote && ui.askClear) { ui.askClear(); return; }
    clog.length = 0;
    cdrop = 0;
    ui.clog = clog;
    ui.cSeen = 0;
    ui.pop = null;
    mount();
  }

  // O que cada separatura precisa, pedido uma vez e repetido com a tecla R.
  function pull(t, force) {
    if (t === 'network') {
      if (ui.remote && (force || !ui.net) && ui.askNet) ui.askNet();
      return;
    }
    if (t === 'console') {
      if (ui.remote && ui.askConsole) ui.askConsole(ui.cSeen);
      else if (force) { ui.clog = clog; }
      return;
    }
    if (t === 'sources') {
      if (ui.remote) { if (force || !ui.sources) ui.askSources && ui.askSources(); }
      else if (force || !ui.sources) ui.sources = sourcesLocal();
      return;
    }
    if (t === 'timings' || t === 'memory') {
      if (ui.remote) { if (force || !ui.perf) ui.askPerf && ui.askPerf(); }
      else ui.perf = perfLocal();
      return;
    }
    if (t === 'app') {
      if (ui.remote) { if (force || !ui.app) ui.askApp && ui.askApp(); }
      else if (force || !ui.app) {
        appLocal(function (a) { ui.app = a; if (ui.root && ui.tab === 'app') mount(); });
      }
      return;
    }
  }

  function remeasure(all) {
    if (all) {
      ui.sources = null; ui.net = null; ui.app = null; ui.perf = null;
      ui.srcText = {}; ui.srcAsk = {}; ui.inh = {}; ui.inhAsk = {};
      if (ui.remote) { ui.cSeen = 0; ui.clog = []; }
      else { ui.clog = clog; ui.cSeen = clog.length; }
    }
    if (ui.node) ui.desc = describe(ui.node);
    else if (ui.remote && ui.askDesc && ui.desc) ui.askDesc(ui.desc.id);
    if (!ui.remote) ui.perf = perfLocal();
    pull(ui.tab, !!all);
    if (all && ui.remote) {
      if (ui.askNet) ui.askNet();
      if (ui.askSources) ui.askSources();
      if (ui.askApp) ui.askApp();
      if (ui.askPerf) ui.askPerf();
      if (ui.askConsole) ui.askConsole(0);
    }
    ui.at = Date.now();
    mount();
  }

  function toggleRow(i) {
    var r = ui.rows[i];
    if (!r) return;
    var key = ui.remote ? r.id : r.el;
    var at = ui.open.indexOf(key);
    if (at >= 0) ui.open.splice(at, 1);
    else {
      ui.open.push(key);
      if (ui.remote && !ui.rkids[r.id] && ui.askNode) ui.askNode(r.id);
    }
    mount();
  }

  function ancestors() {
    var chain = [];
    for (var n = ui.node; n && n.nodeType === 1; n = n.parentNode) chain.push(n);
    return chain.reverse();
  }

  function scrollSelIntoView() {
    var sel = ui.root && ui.root.querySelector('.awis-row.sel');
    if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'center' });
  }

  function on(root, type, sel, fn) {
    root.addEventListener(type, function (e) {
      var t = e.target.closest ? e.target.closest(sel) : null;
      if (t && root.contains(t)) fn(e, t);
    });
  }

  // Arrastar a alça da esquerda: a página volta a recompor-se com a nova
  // largura, porque é a mesma variável que encolhe o `html`.
  function grip(handle) {
    if (!handle) return;
    var start = 0, w0 = 0;
    handle.addEventListener('pointerdown', function (e) {
      start = e.clientX; w0 = ui.width;
      handle.setPointerCapture(e.pointerId);
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', up);
      handle.addEventListener('pointercancel', up);
    });
    function move(e) {
      var w = Math.max(dockMin(), Math.min(dockMax(), w0 - (e.clientX - start) / vidro().z));
      ui.width = w;
      dock(w);
      paint();
    }
    function up(e) {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
    }
  }

  // Limites da largura do painel. Numa janela grande fica sempre uma faixa de
  // página à esquerda — é para isso que ele existe. Abaixo dos 700 px o painel
  // toma a janela toda: 360 px partidos ao meio não se lêem, e o CSS esconde a
  // alça porque já não há para onde a arrastar.
  // O painel é desenhado em píxeis de layout; o rato e a janela chegam em
  // píxeis de janela quando as Definições põem a escala diferente de 1.
  function vidro() {
    return window.AwConfig ? window.AwConfig.vidro() : { w: window.innerWidth, h: window.innerHeight, z: 1 };
  }

  function dockMax() {
    var vw = vidro().w;
    return vw <= 700 ? vw : Math.max(360, vw - 320);
  }

  function dockMin() {
    return Math.min(360, vidro().w);
  }

  function dock(w) {
    var width = w || ui.width || Math.round(Math.min(760, vidro().w * 0.55));
    width = Math.max(dockMin(), Math.min(dockMax(), width));
    ui.width = width;
    document.documentElement.style.setProperty('--awis-w', width + 'px');
    document.documentElement.classList.add('awis-dock');
    if (ui.root) fitTabs(ui.root);
    remeasureRemote();
  }

  // Divisor entre a árvore e o painel: as duas colunas ficam com a largura
  // que o utilizador escolher, e a página continua a recompor-se com a do
  // painel.
  function split(handle) {
    if (!handle || !ui.root) return;
    var body = ui.root.querySelector('.awis-body');
    if (!body) return;
    var start = 0, w0 = 0;
    handle.addEventListener('pointerdown', function (e) {
      var col = ui.root.querySelector('.awis-tree-col');
      start = e.clientX;
      w0 = col ? col.getBoundingClientRect().width : 300;
      handle.setPointerCapture(e.pointerId);
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', up);
      e.preventDefault();
    });
    function move(e) {
      var total = body.getBoundingClientRect().width || 1;
      var px = Math.max(160, Math.min(total - 200, w0 + (e.clientX - start) / vidro().z));
      ui.colw = Math.round(px / total * 1000) / 10;
      ui.root.style.setProperty('--awis-colw', ui.colw + '%');
      paint();
    }
    function up() {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
    }
  }

  // Altura da gaveta: arrasta-se para cima e para baixo e a árvore cede o
  // espaço que ela ganhar, porque é flexível dos dois lados.
  function dgrip(handle) {
    if (!handle || !ui.root) return;
    var start = 0, h0 = 0;
    handle.addEventListener('pointerdown', function (e) {
      var d = ui.root.querySelector('.awis-drawer');
      start = e.clientY;
      h0 = d ? d.getBoundingClientRect().height : ui.dh;
      handle.setPointerCapture(e.pointerId);
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', up);
      e.preventDefault();
    });
    function move(e) {
      ui.dh = Math.max(90, Math.min(vidro().h - 200, h0 - (e.clientY - start) / vidro().z));
      ui.root.style.setProperty('--awis-dh', ui.dh + 'px');
    }
    function up() {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
    }
  }

  // Encolher a página mexe com o que está lá dentro: ao mudar a largura do
  // painel pedimos à página que volte a medir o elemento, senão o realce
  // ficava com coordenadas de uma layout que já não existe.
  function remeasureRemote() {
    if (!ui.remote || !ui.desc || !ui.desc.id || !ui.askDesc) return;
    clearTimeout(ui.rtimer);
    ui.rtimer = setTimeout(function () {
      if (ui.remote && ui.root && ui.desc && ui.desc.id) ui.askDesc(ui.desc.id);
    }, 160);
  }

  function undock() {
    document.documentElement.classList.remove('awis-dock');
    // A largura que o utilizador arrastou fica em `ui.width`; a variável só
    // faz sentido enquanto o painel está montado, por isso sai do `html`.
    document.documentElement.style.removeProperty('--awis-w');
  }

  // -----------------------------------------------------------------------
  // Realce
  // -----------------------------------------------------------------------
  function rectOf() {
    if (ui.node && ui.node.nodeType === 1) {
      var r = ui.node.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height, box: boxOf(getComputedStyle(ui.node)) };
    }
    if (ui.node && ui.node.nodeType === 3) {
      var rr = rangeRect(ui.node);
      return { x: rr.left, y: rr.top, w: rr.width, h: rr.height,
        box: { m: [0, 0, 0, 0], b: [0, 0, 0, 0], p: [0, 0, 0, 0] } };
    }
    var d = ui.desc;
    if (!d) return null;
    var o = typeof ui.ofs === 'function' ? ui.ofs() : (ui.ofs || { x: 0, y: 0 });
    return { x: o.x + d.x, y: o.y + d.y, w: d.w, h: d.h, box: d.box || { m: [0, 0, 0, 0], b: [0, 0, 0, 0], p: [0, 0, 0, 0] } };
  }

  // Caixa de um nó de texto: só um Range a sabe medir.
  function rangeRect(n) {
    try {
      var rg = document.createRange();
      rg.selectNodeContents(n);
      return rg.getBoundingClientRect();
    } catch (e) { return { left: 0, top: 0, width: 0, height: 0 }; }
  }

  function paint() {
    var q = rectOf();
    if (!q || !ui.hl || !ui.desc) return;
    var m = q.box.m, b = q.box.b, p = q.box.p;
    var L = [
      [ui.hl.children[0], q.x - m[3], q.y - m[0], q.w + m[1] + m[3], q.h + m[0] + m[2]],
      [ui.hl.children[1], q.x + b[3], q.y + b[0], Math.max(0, q.w - b[1] - b[3]), Math.max(0, q.h - b[0] - b[2])],
      [ui.hl.children[2], q.x + b[3] + p[3], q.y + b[0] + p[0],
        Math.max(0, q.w - b[1] - b[3] - p[1] - p[3]), Math.max(0, q.h - b[0] - b[2] - p[0] - p[2])],
      [ui.hl.children[3], q.x + b[3] + p[3], q.y + b[0] + p[0],
        Math.max(0, q.w - b[1] - b[3] - p[1] - p[3]), Math.max(0, q.h - b[0] - b[2] - p[0] - p[2])]
    ];
    L.forEach(function (layer) {
      var s = layer[0].style;
      s.left = layer[1] + 'px'; s.top = layer[2] + 'px';
      s.width = Math.max(0, layer[3]) + 'px'; s.height = Math.max(0, layer[4]) + 'px';
    });
    ui.hl.classList.add('on');
    label(ui.desc.tag + ' ' + q.w + '×' + q.h, q.x, q.y, q.h);
  }

  function label(text, x, y, h) {
    if (!ui.lbl) return;
    ui.lbl.textContent = text;
    var v = vidro();
    x = x / v.z; y = y / v.z;
    ui.lbl.style.left = Math.max(4, Math.min(v.w - (ui.width || 0) - 130, x)) + 'px';
    ui.lbl.style.top = (y - 24 < 4 ? y + h + 6 : y - 24) + 'px';
    ui.lbl.classList.add('on');
  }

  function follow() {
    cancelAnimationFrame(ui.raf);
    if (!ui.node) return;
    ui.raf = requestAnimationFrame(function tick() {
      if (!ui.root) return;
      paint();
      ui.raf = requestAnimationFrame(tick);
    });
  }

  function hoverOn(node) {
    if (!ui.hov) return;
    var r = node.getBoundingClientRect();
    var s = ui.hov.style;
    s.left = r.left + 'px'; s.top = r.top + 'px'; s.width = r.width + 'px'; s.height = r.height + 'px';
    ui.hov.classList.add('on');
    label(brief(node) + ' ' + Math.round(r.width) + '×' + Math.round(r.height), r.left, r.top, r.height);
  }

  function hoverOff() {
    if (ui.hov) ui.hov.classList.remove('on');
    if (ui.lbl) ui.lbl.classList.remove('on');
    if (ui.root) paint();
  }

  function prepare() {
    ensureCss();
    if (ui.hl) return;
    ui.hl = document.createElement('div');
    ui.hl.className = 'awis-hl';
    ui.hl.innerHTML = '<i class="awis-mg"></i><i class="awis-bd"></i><i class="awis-pd"></i><i class="awis-ct"></i>';
    document.body.appendChild(ui.hl);
    ui.lbl = document.createElement('div');
    ui.lbl.className = 'awis-taglbl';
    document.body.appendChild(ui.lbl);
    ui.hov = document.createElement('div');
    ui.hov.className = 'awis-hover';
    document.body.appendChild(ui.hov);
  }

  // -----------------------------------------------------------------------
  // Abrir / fechar
  // -----------------------------------------------------------------------
  function expandChain(n) {
    ui.open = [];
    var start = n && n.nodeType === 3 ? n.parentNode : n;
    for (var p = start; p && p.nodeType === 1; p = p.parentNode) ui.open.push(p);
    ui.open.push(n);
  }

  // Estado que é só desta página: ao mudar de elemento limpa-se o que veio de
  // outra, para não mostrar medidas de uma página que já não é esta.
  function resetTabs() {
    ui.filters = {};
    ui.net = null;
    ui.sources = null;
    ui.srcText = {}; ui.srcAsk = {}; ui.srcSel = -1;
    ui.inh = {}; ui.inhAsk = {};
    ui.perf = null;
    ui.app = null;
    ui.cur = -1;
    ui.pop = null;
    ui.at = Date.now();
  }

  function open(node) {
    if (!node || (node.nodeType !== 1 && node.nodeType !== 3)) return;
    stopPick();
    ui.remote = false;
    ui.tab = 'elements';
    ui.side = 'styles';
    ui.node = node;
    ui.desc = describe(node);
    ui.ofs = null;
    ui.pickFn = null;
    ui.askNode = ui.askDesc = ui.askNet = null;
    ui.askConsole = ui.askClear = ui.askSources = ui.askSrc = ui.askPerf = null;
    ui.askApp = ui.askSel = ui.askRules = ui.askOpt = null;
    resetTabs();
    ui.clog = clog;
    ui.cDrop = cdrop;
    ui.cSeen = clog.length;
    ui.perf = perfLocal();
    expandChain(node);
    prepare();
    dock();
    mount();
    follow();
    startPoll();
  }

  // Elemento medido dentro do painel isolado. `desc` é o que a página mediu à
  // pressa (sem cadeia nem estilos); `ofs` é o canto do `iframe` (função,
  // porque a barra mexe quando a página se recompõe); `bridge` são as funções
  // que falam com o script lá dentro.
  function showElement(desc, ofs, pickFn, bridge) {
    if (!desc || !desc.tag) return;
    stopPick();
    ui.remote = true;
    ui.tab = 'elements';
    ui.side = 'styles';
    ui.node = null;
    ui.desc = desc;
    ui.ofs = ofs || null;
    ui.pickFn = pickFn || null;
    ui.awaited = {};
    resetTabs();
    seedRemote(desc);
    bridge = bridge || {};
    ui.askNode = bridge.node || null;
    ui.askDesc = bridge.desc || null;
    ui.askNet = bridge.net || null;
    ui.askConsole = bridge.console || null;
    ui.askClear = bridge.clear || null;
    ui.askSources = bridge.sources || null;
    ui.askSrc = bridge.src || null;
    ui.askPerf = bridge.perf || null;
    ui.askApp = bridge.app || null;
    ui.askSel = bridge.sel || null;
    ui.askRules = bridge.rules || null;
    ui.askOpt = bridge.opt || null;
    if (ui.opts.text || ui.opts.attrs) {
      if (ui.askOpt) ui.askOpt({ text: ui.opts.text ? 1 : 0, attrs: ui.opts.attrs ? 1 : 0 });
    }
    prepare();
    dock();
    mount();
    follow();
    startPoll();
    // Meça-se o resto na própria página: é o único lado de onde se vê.
    if (!desc.chain && desc.id && ui.askDesc) ui.askDesc(desc.id);
    if (ui.askConsole) ui.askConsole(0);
    if (ui.askPerf) ui.askPerf();
  }

  // Respostas do script injetado: filhos de um nível, `describe` de um nó,
  // tempos de recurso, consola, fontes, tempos, aplicação, seletor e regras.
  function gotKids(msg) {
    if (!msg || msg.id == null) return;
    delete ui.awaited[msg.id];
    var kids = adopt(msg.kids || []);
    if (msg.more) kids = kids.concat([{ more: msg.more, depth: 0 }]);
    ui.rkids[msg.id] = kids;
    if (ui.root) mount();
  }

  function gotDesc(msg) {
    if (!msg || !msg.desc || !msg.desc.tag) return;
    ui.desc = msg.desc;
    ui.at = Date.now();
    ui.awaited = {};
    seedRemote(msg.desc);
    if (ui.root) mount();
    paint();
  }

  function gotNet(msg) {
    ui.net = (msg && msg.rows) || [];
    if (ui.root && ui.tab === 'network') mount();
  }

  // A consola é a única separatura que vive em direto: de dois em dois segundos
  // se pedem as linhas novas desde a última que já cá está.
  function gotConsole(msg) {
    if (!msg) return;
    var rows = msg.rows || [];
    if (msg.since > msg.n) { ui.clog = []; ui.cSeen = 0; }
    for (var i = 0; i < rows.length; i++) ui.clog.push(rows[i]);
    ui.cSeen = msg.n;
    ui.cCap = msg.cap || CMAX;
    ui.cDrop = msg.drop || 0;
    if (!rows.length) { badgeOnly(); return; }
    if (ui.root && busyTyping()) { badgeOnly(); return; }
    if (ui.root) mount();
  }

  function gotClear() {
    ui.clog = [];
    ui.cSeen = 0;
    ui.cDrop = 0;
    if (ui.root) mount();
  }

  function gotSources(msg) {
    ui.sources = (msg && msg.rows) || [];
    if (ui.root && ui.tab === 'sources') mount();
  }

  function gotSrc(msg) {
    if (!msg) return;
    delete ui.srcAsk[msg.i];
    ui.srcText[msg.i] = msg.gone ? '(o nó já não está no documento)' : String(msg.text || '');
    if (ui.root && ui.tab === 'sources') mount();
  }

  function gotPerf(msg) {
    if (!msg || !msg.perf) return;
    ui.perf = msg.perf;
    if (ui.root && (ui.tab === 'timings' || ui.tab === 'memory')) mount();
    else if (ui.root) setStatus();
  }

  function gotApp(msg) {
    if (!msg || !msg.app) return;
    ui.app = msg.app;
    if (ui.needUrl && ui.app.url) {
      ui.needUrl = false;
      if (window.AwContext) AwContext.copy(ui.app.url, 'Endereço copiado');
    }
    if (ui.root && ui.tab === 'app') mount();
  }

  function gotSel(msg) {
    if (!window.AwContext) return;
    if (msg && msg.sel) AwContext.copy(msg.sel, 'Seletor copiado');
    else AwContext.copy('', msg && msg.gone ? 'o nó saiu do documento' : 'sem seletor para este nó');
  }

  function gotRules(msg) {
    if (!msg || msg.id == null || !msg.bundle) return;
    delete ui.inhAsk[msg.id];
    ui.inh[msg.id] = msg.bundle;
    if (ui.root) mount();
  }

  function busyTyping() {
    var a = document.activeElement;
    return !!(a && ui.root && ui.root.contains(a) && a.tagName === 'INPUT');
  }

  // Só os cartões de contagem e a barra de estado, quando o utilizador está a
  // escrever no filtro: uma montagem nova deitava fora o cursor e o texto.
  function badgeOnly() {
    if (!ui.root) return;
    var b = ui.root.querySelector('#awisChips');
    if (b) b.innerHTML = badgeHtml();
    setStatus();
  }

  function setStatus() {
    if (!ui.root) return;
    var s = ui.root.querySelector('.awis-status');
    if (s) s.outerHTML = statusHtml();
  }

  function startPoll() {
    clearInterval(ui.timer);
    ui.timer = setInterval(function () {
      if (!ui.root) { clearInterval(ui.timer); return; }
      if (ui.remote) { if (ui.askConsole) ui.askConsole(ui.cSeen); }
      else { ui.clog = clog; ui.cDrop = cdrop; badgeOnly(); }
      if (ui.tab === 'timings' || ui.tab === 'memory') pull(ui.tab, true);
    }, 2000);
  }

  function close() {
    stopPick();
    clearInterval(ui.timer);
    ui.timer = 0;
    if (ui.root) { ui.root.remove(); ui.root = null; }
    if (ui.hl) ui.hl.classList.remove('on');
    if (ui.lbl) ui.lbl.classList.remove('on');
    if (ui.hov) ui.hov.classList.remove('on');
    ui.node = null;
    ui.desc = null;
    ui.pop = null;
    ui.cur = -1;
    ui.narrow = false;
    cancelAnimationFrame(ui.raf);
    undock();
  }

  function isOpen() { return !!ui.root; }
  function isPicking() { return ui.picking; }

  // -----------------------------------------------------------------------
  // Teclado na árvore
  // -----------------------------------------------------------------------
  // As setas andam pela árvore como no DevTools: em cima e em baixo muda de
  // linha, a direita desenrola, a esquerda enrola ou sobe ao pai, o Enter
  // escolhe. Só com o painel aberto e sem ninguém a escrever num campo.
  function selectable(r) { return !!(r && (r.el || r.id || r.tx)); }

  function step(d) {
    var rows = ui.rows;
    var k = ui.cur < 0 ? (d > 0 ? -1 : rows.length) : ui.cur;
    for (;;) {
      k += d;
      if (k < 0 || k >= rows.length) return;
      if (selectable(rows[k])) break;
    }
    ui.cur = k;
    mount();
    var el = ui.root && ui.root.querySelector('.awis-row[data-r="' + k + '"]');
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
  }

  function cursorRow() { return ui.rows[ui.cur]; }

  function keyArrow(d) {
    if (d > 0) { step(1); return; }
    step(-1);
  }

  function keyExpand() {
    var r = cursorRow();
    if (!r) { step(1); return; }
    if (r.kids && !r.open) toggleRow(ui.cur);
  }

  function keyCollapse() {
    var r = cursorRow();
    if (!r) return;
    if (r.open) { toggleRow(ui.cur); return; }
    for (var k = ui.cur - 1; k >= 0; k--) {
      if (selectable(ui.rows[k]) && ui.rows[k].depth === r.depth - 1) {
        ui.cur = k;
        mount();
        return;
      }
    }
  }

  function keyEnter() {
    var r = cursorRow();
    if (!r) return;
    if (r.el) open(r.el);
    else if (r.id && ui.askDesc) ui.askDesc(r.id);
  }

  document.addEventListener('keydown', function (e) {
    if (!ui.root || ui.picking) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (ui.pop && e.key === 'Escape') { ui.pop = null; mount(); e.preventDefault(); return; }
    var t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    if (ui.tab !== 'elements') return;
    if (e.key === 'ArrowDown') { keyArrow(1); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { keyArrow(-1); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { keyExpand(); e.preventDefault(); }
    else if (e.key === 'ArrowLeft') { keyCollapse(); e.preventDefault(); }
    else if (e.key === 'Enter') { keyEnter(); e.preventDefault(); }
  });

  // -----------------------------------------------------------------------
  // Selecionar outro elemento
  // -----------------------------------------------------------------------
  function own(node) {
    return !!(node && node.closest && node.closest('.awis,.awis-hl,.awis-hover,.awis-taglbl,.awctx'));
  }

  function togglePick() { if (ui.picking) stopPick(); else startPick(); }

  function startPick() {
    if (ui.pickFn) { ui.pickFn(); return; }
    ui.picking = true;
    document.body.classList.add('awis-picking');
    syncPickBtn();
    ui.off = {
      move: function (e) {
        if (own(e.target)) { hoverOff(); return; }
        if (e.target.nodeType === 1) hoverOn(e.target);
      },
      down: function (e) {
        if (own(e.target)) return;
        e.preventDefault(); e.stopPropagation();
        var t = e.target;
        stopPick();
        if (t && t.nodeType === 1) open(t);
      },
      key: function (e) {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        stopPick();
      }
    };
    document.addEventListener('mousemove', ui.off.move, true);
    document.addEventListener('mousedown', ui.off.down, true);
    document.addEventListener('keydown', ui.off.key, true);
  }

  function stopPick() {
    ui.picking = false;
    document.body.classList.remove('awis-picking');
    if (ui.off) {
      document.removeEventListener('mousemove', ui.off.move, true);
      document.removeEventListener('mousedown', ui.off.down, true);
      document.removeEventListener('keydown', ui.off.key, true);
      ui.off = null;
    }
    syncPickBtn();
    hoverOff();
  }

  function syncPickBtn() {
    if (!ui.root) return;
    var b = ui.root.querySelector('#awisPick');
    if (b) b.setAttribute('aria-pressed', ui.picking ? 'true' : 'false');
  }

  window.addEventListener('resize', function () {
    if (!ui.root) return;
    dock(Math.min(ui.width, Math.round(vidro().w * 0.8)));
    paint();
  });

  window.AwInspect = {
    open: open, showElement: showElement, close: close, isOpen: isOpen,
    isPicking: isPicking, pick: startPick, selOf: selOf,
    gotKids: gotKids, gotDesc: gotDesc, gotNet: gotNet, gotConsole: gotConsole,
    gotClear: gotClear, gotSources: gotSources, gotSrc: gotSrc, gotPerf: gotPerf,
    gotApp: gotApp, gotSel: gotSel, gotRules: gotRules
  };
})();
