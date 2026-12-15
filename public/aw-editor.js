/* aw-editor.js — o editor que vive dentro da pré-visualização.

   Este ficheiro só faz sentido carregado dentro do `<iframe>` das Definições,
   que é uma página real do Area Way na mesma origem. É aí que a pessoa põe as
   mãos: arrasta as peças (isso é o aw-layout.js), escolhe as cores em cima do
   que está pintado, muda o tipo de letra e as medidas, e edita uma peça ao lado
   dela em vez de ir procurá-la numa lista fora do ecrã.

   Fora da pré-visualização — nas páginas abertas a sério — nada disto aparece:
   quem usa as páginas não está a personalizá-las, e uma barra de ferramentas a
   flutuar numa página normal seria enfeite. Por isso o ficheiro sai logo se
   `window.parent === window`.

   Tudo o que aqui se escreve passa pelo AwConfig, que é quem decide o que se
   guarda (só a diferença face ao estado de fábrica) e a quem se avisa.
 */
(function () {
  'use strict';

  var C = window.AwConfig;
  if (!C || !C.TOKENS) return;
  if (window.parent === window) return;

  var raiz = document.documentElement;

  var modo = false;           // o painel das Definições ligou o modo de arrasto
  var aba = null;             // 'pintar' | 'letra' | 'medidas' | null
  var painelAberto = false;   // o painel estava aberto no desenho anterior
  var peçaAberta = null;      // o id da peça com o cartão aberto
  var escolhida = null;       // {elem, tok, prop} depois de carregar numa parte
  var cacheRaiz = null;       // var -> cor resolvida, para a adivinha
  var cacheElem = null;       // WeakMap de elem -> resultado da adivinha
  var filas = {};             // var -> nós da régua, para a pega actualizar o deslize
  var livreAlvo = null;       // o elemento escolhido na aba «Livre»
  var livreGeo = null;        // {x,y,w,h} em unidades da folha, o que os campos mostram
  var arrastoLivre = null;    // o arrasto em curso, se houver
  var camposLivre = {};       // letra -> input, para os números seguirem o gesto
  var alçasLivre = {};        // 'd' | 'b' | 'c' -> a alça que estica o elemento
  var listaLivreNó = null;    // o contentor da lista do que já foi movido
  var listaApagadosNó = null; // o contentor da lista do que já foi apagado
  var botãoAutoLivre = null;  // o «Tamanho da página», que só faz sentido com um tamanho escrito
  var notaLivreNó = null;     // onde se diz quando a página não deixa crescer
  var apanhar = null;         // a função que recebe o próximo clique na página
  var blocoAberto = null;     // o id do bloco em edição na aba «Blocos»
  var botãoMais = null;       // o «...» que abre o menu das ferramentas recolhidas
  var painelMais = null;      // o menu: a escala e o repor quando a barra não cabe
  var maisAberto = false;
  var gEscala = null, gRepor = null, gMais = null;  // os grupos que o «mais» move

  // ---------------------------------------------------------------
  // Estilos do editor. Vêm daqui e não de cada página porque o editor é uma
  // camada só da pré-visualização; as cinco páginas já carregam este JS e não
  // têm de carregar mais um CSS que nunca lhes serve para nada.
  var CSS = [
    '.aw-ed{position:fixed;left:50%;bottom:10px;transform:translateX(-50%);z-index:2147483000;',
    'display:none;align-items:center;justify-content:center;flex-wrap:wrap;gap:5px 9px;padding:5px;',
    'max-width:calc(var(--aw-vw,100vw) - 16px);background:var(--bg-elevated);',
    'border:1px solid var(--border);border-radius:var(--r-lg);box-shadow:0 10px 26px rgba(0,0,0,.35);',
    'font-family:var(--font);color:var(--text)}',
    '.aw-ed[data-ligado="1"]{display:flex}',
    /* Um grupo não se parte: ou cabe inteiro na linha, ou passa para a seguinte.
       É o que faz a barra dobrar em telemóvel em vez de cortar os botões. */
    '.aw-ed-g{display:flex;align-items:center;gap:5px;flex-shrink:0}',
    /* A barra é de icones: 34×34, sem legenda escrita. O nome de cada botão vive
       no `aria-label` e na medalha que aparece ao ponteiro ou por teclado. */
    '.aw-ed-b{display:flex;align-items:center;justify-content:center;width:34px;height:34px;padding:0;',
    'background:transparent;border:1px solid transparent;border-radius:var(--r);color:var(--text-secondary);',
    'cursor:pointer;flex-shrink:0}',
    '.aw-ed-b:hover{background:var(--bg-hover);color:var(--text)}',
    '.aw-ed-b:focus-visible{outline:2px solid var(--plasma-1);outline-offset:1px}',
    '.aw-ed-b[aria-pressed="true"]{border-color:var(--plasma-1);color:var(--plasma-1);background:var(--bg-hover)}',
    '.aw-ed-b svg{width:17px;height:17px}',
    '.aw-ed-zoom{display:flex;align-items:center}',
    '.aw-ed-zoom output{min-width:48px;text-align:center;font-size:11.5px;color:var(--text-secondary);',
    'font-family:var(--mono,ui-monospace,monospace);cursor:default}',
    /* O menu «mais»: quando a barra não cabe numa linha — num telemóvel, com os
       sete separadores à vista — a escala e o repor recolhem-se para aqui e a
       barra fica só com os separadores principais, uma linha, onze icones a
       menos. Abre centrado por cima da barra e nunca sai da janela. */
    '.aw-ed-mais{position:fixed;left:50%;transform:translateX(-50%);z-index:2147483001;',
    'display:none;flex-direction:column;gap:6px;padding:8px;background:var(--bg-elevated);',
    'border:1px solid var(--border);border-radius:var(--r-lg);box-shadow:0 14px 34px rgba(0,0,0,.4);',
    'font-family:var(--font);color:var(--text)}',
    '.aw-ed-mais[data-aberto="1"]{display:flex}',
    /* Dentro do menu há lugar para o nome por extenso, que na barra de icones
       não cabe: cada ferramenta recolhida é uma fila com o rótulo à esquerda e
       o controlo à direita. O rótulo vem de `data-rotulo`, e só se vê aqui — na
       barra os mesmos grupos voltam a ser só icones. */
    '.aw-ed-mais>.aw-ed-g{width:100%;justify-content:space-between;gap:12px;',
    'padding:2px 4px;border-radius:var(--r)}',
    '.aw-ed-mais>.aw-ed-g::before{content:attr(data-rotulo);flex:1;min-width:0;',
    'font-size:12px;color:var(--text-secondary)}',
    /* O botão `···` diz que está algo escondido, e mais ainda quando o menu está
       aberto: pinta-se como um separador ligado. */
    '.aw-ed-b[aria-expanded="true"]{border-color:var(--plasma-1);color:var(--plasma-1);background:var(--bg-hover)}',
    '.aw-ed-p{position:fixed;z-index:2147483001;',
    'display:none;flex-direction:column;width:min(430px,94vw);max-height:min(360px,55vh);overflow:hidden;',
    'padding:12px 14px 14px;background:var(--bg-elevated);border:1px solid var(--border);',
    'border-radius:var(--r-lg);box-shadow:0 14px 34px rgba(0,0,0,.4);font-family:var(--font);color:var(--text)}',
    '.aw-ed-p[data-aberto="1"]{display:flex}',
    '.aw-ed-corpo{flex:1;min-height:0;overflow:auto}',
    /* Aberto, o painel tem sempre `left`/`top` escritos: abre no meio da janela e
       o gesto da pessoa muda-os daí. O `data-livre` fica só como marca de estado,
       para o CSS de fora saber que a caixa saiu do sítio automático. */
    '.aw-ed-p[data-livre="1"]{bottom:auto;transform:none}',
    '.aw-ed-t{display:flex;align-items:center;gap:8px;margin:0 0 10px}',
    '.aw-ed-cabo{display:flex;align-items:center;justify-content:center;width:16px;height:20px;',
    'color:var(--text-tertiary);cursor:grab;flex-shrink:0}',
    '.aw-ed-cabo[data-a="1"]{cursor:grabbing}',
    '.aw-ed-cabo svg{width:14px;height:14px}',
    '.aw-ed-t b{font-size:13px;font-weight:600}',
    '.aw-ed-t span{font-size:11.5px;color:var(--text-tertiary)}',
    '.aw-ed-x{margin-left:auto;background:transparent;border:0;color:var(--text-tertiary);cursor:pointer;',
    'display:flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:var(--r);padding:0}',
    '.aw-ed-x:hover{color:var(--text);background:var(--bg-hover)}',
    '.aw-ed-x svg{width:14px;height:14px}',
    /* Os cabos de puxar: à direita, em baixo e no canto, colados às arestas por
       dentro, porque a caixa faz `overflow:hidden` e cortaria o que saísse. São
       finos e só se vêem pelo cursor, como no Figma. */
    '.aw-ed-puxa{position:absolute;z-index:3;border:0;background:transparent;padding:0;opacity:.55;',
    'display:flex;align-items:flex-end;justify-content:flex-end;color:var(--text-tertiary)}',
    '.aw-ed-puxa-d{right:0;top:12px;bottom:18px;width:8px;cursor:ew-resize}',
    '.aw-ed-puxa-b{bottom:0;left:12px;right:18px;height:8px;cursor:ns-resize}',
    '.aw-ed-puxa-c{right:0;bottom:0;width:16px;height:16px;cursor:nwse-resize}',
    '.aw-ed-puxa:hover{opacity:1;color:var(--plasma-1)}',
    '.aw-ed-puxa-c svg{width:12px;height:12px}',
    '.aw-ed-l{font-size:11.5px;color:var(--text-tertiary);margin:0 0 6px;line-height:1.45}',
    '.aw-ed-título{display:flex;align-items:center;gap:6px;margin:0 0 7px;font-size:12.5px;',
    'font-weight:600;color:var(--text)}',
    '.aw-ed-título svg{width:14px;height:14px;color:var(--text-tertiary);flex-shrink:0}',
    '.aw-ed-nota{font-size:11.5px;color:var(--text-tertiary);line-height:1.5;margin:10px 0 0}',
    '.aw-ed-fila{display:flex;align-items:center;gap:8px;margin:9px 0}',
    /* A legenda da fila é o icone: o nome lê o leitor de ecrã pelo `aria-label`
       do deslize e vê-se na medalha, pelo que o texto ao lado era duplicado. */
    '.aw-ed-ic{display:flex;align-items:center;justify-content:center;width:20px;height:20px;',
    'color:var(--text-tertiary);flex-shrink:0}',
    '.aw-ed-ic svg{width:15px;height:15px}',
    '.aw-ed-fila output{font-size:11.5px;color:var(--text-tertiary);min-width:48px;text-align:right}',
    '.aw-ed-cor{display:flex;flex-wrap:wrap;gap:6px}',
    '.aw-ed-sw{width:30px;height:30px;border-radius:var(--r);border:1px solid var(--border);cursor:pointer;padding:0}',
    '.aw-ed-sw[aria-pressed="true"]{outline:2px solid var(--plasma-1);outline-offset:2px}',
    '.aw-ed-in{display:flex;align-items:center;gap:8px;margin:0 0 10px}',
    '.aw-ed-cor-in{width:44px;height:32px;padding:0;border:1px solid var(--border);border-radius:var(--r);',
    'background:transparent;cursor:pointer}',
    '.aw-ed-txt{flex:1;min-width:0;padding:7px 9px;background:var(--bg-input);border:1px solid var(--border);',
    'border-radius:var(--r);color:var(--text);font:inherit;font-size:12.5px}',
    '.aw-ed-letra{display:flex;flex-direction:column;gap:6px}',
    '.aw-ed-op{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 11px;',
    'background:transparent;border:1px solid var(--border-soft);border-radius:var(--r);color:var(--text);',
    'font-size:13px;cursor:pointer;text-align:left}',
    '.aw-ed-op:hover{background:var(--bg-hover)}',
    '.aw-ed-op[aria-pressed="true"]{border-color:var(--plasma-1);background:var(--bg-hover)}',
    '.aw-ed-op em{font-style:normal;font-size:11px;color:var(--text-tertiary)}',
    /* A aba «Partilha»: uma fila por família com o interruptor Partilhado / Por
       modo. A escolha do aparelho não vive aqui — está na barra de cima da
       pré-visualização, ao lado do selector de página. */
    '.aw-ed-partilha{display:flex;flex-direction:column;gap:4px}',
    '.aw-ed-fam{padding:9px 0 2px;border-top:1px solid var(--border-soft);margin-top:8px}',
    '.aw-ed-fam-t{display:flex;align-items:center;gap:7px;font-size:12.5px;color:var(--text)}',
    '.aw-ed-seg{display:flex;gap:6px;margin:7px 0 0}',
    '.aw-ed-seg button{flex:1;display:flex;align-items:center;justify-content:center;gap:5px;',
    'padding:6px 8px;background:transparent;border:1px solid var(--border-soft);border-radius:var(--r);',
    'color:var(--text-secondary);font:inherit;font-size:11.5px;cursor:pointer}',
    '.aw-ed-seg button svg{width:13px;height:13px}',
    '.aw-ed-seg button:hover{border-color:var(--border);color:var(--text)}',
    '.aw-ed-seg button[aria-pressed="true"]{border-color:var(--plasma-1);color:var(--text);',
    'background:var(--bg-hover)}',
    '.aw-ed-fam .aw-ed-nota{margin:6px 0 0}',
    'input[type=range].aw-ed-r{flex:1;min-width:0;accent-color:var(--plasma-1);height:22px}',
    '.aw-ed-mini{padding:5px 8px;background:transparent;border:1px solid var(--border-soft);border-radius:var(--r);',
    'color:var(--text-secondary);font:inherit;font-size:11.5px;cursor:pointer;flex-shrink:0}',
    '.aw-ed-mini:hover{border-color:var(--border);color:var(--text)}',
    /* Um botão desligado tem de se ver desligado: o browser não o pinta por nós */
    /* quando o fundo e a cor vêm daqui, e o tooltip nativo nem aparece. */
    '.aw-ed button:disabled,.aw-ed-p button:disabled,.aw-ed-c button:disabled{opacity:.42;cursor:not-allowed}',
    '.aw-ed-p button:disabled:hover{border-color:var(--border-soft);color:var(--text-secondary)}',
    /* Apagar é o único gesto daqui que tira coisas da página: pinta-se com o */
    /* acento para que não se carregue nele a pensar que é outro botão. */
    '.aw-ed-mini-perigo{color:var(--plasma-3)}',
    '.aw-ed-mini-perigo:hover{border-color:var(--plasma-3);color:var(--plasma-3)}',
    '.aw-ed-mini-perigo:disabled:hover{border-color:var(--border-soft);color:var(--plasma-3)}',
    '.aw-ed-ib{display:flex;align-items:center;justify-content:center;width:30px;height:30px;padding:0;',
    'flex-shrink:0;background:transparent;border:1px solid var(--border-soft);border-radius:var(--r);',
    'color:var(--text-secondary);cursor:pointer}',
    '.aw-ed-ib:hover{border-color:var(--border);color:var(--text)}',
    '.aw-ed-ib:focus-visible{outline:2px solid var(--plasma-1);outline-offset:1px}',
    '.aw-ed-ib svg{width:15px;height:15px}',
    '.aw-ed-ib[disabled]{opacity:.4;cursor:default}',
    '.aw-ed-blo{display:flex;gap:6px;margin-top:10px}',
    /* O contorno do que está debaixo do ponteiro enquanto se pinta, e a ficha
       com o nome da parte. Desenham-se por cima de tudo e não apanham ratos. */
    '.aw-ed-marco{position:fixed;z-index:2147482998;display:none;pointer-events:none;',
    'border:1px dashed var(--plasma-1)}',
    '.aw-ed-marco[data-v="1"]{display:block}',
    '.aw-ed-ficha{position:fixed;z-index:2147482999;display:none;pointer-events:none;padding:4px 8px;',
    'background:var(--bg-elevated);border:1px solid var(--border);border-radius:var(--r);font-size:11.5px;',
    'color:var(--text);white-space:nowrap;max-width:92vw;overflow:hidden;text-overflow:ellipsis}',
    '.aw-ed-ficha[data-v="1"]{display:block}',
    'html.aw-ed-pintando,html.aw-ed-pintando *{cursor:crosshair!important}',
    'html.aw-ed-arrasto,html.aw-ed-arrasto *{user-select:none}',
    /* A pega da largura das linhas: só aparece com a régua aberta e só quando o
       teto está mesmo a limitar a coluna. */
    '.aw-ed-pega{position:fixed;z-index:2147482997;display:none;width:24px;cursor:ew-resize;',
    'align-items:center;justify-content:center;transform:translateX(-50%)}',
    '.aw-ed-pega[data-v="1"]{display:flex}',
    '.aw-ed-pega span{display:block;width:2px;height:100%;background:var(--plasma-1);opacity:.65}',
    '.aw-ed-pega b{position:absolute;width:22px;height:22px;border-radius:50%;background:var(--plasma-1);',
    'border:2px solid var(--bg-elevated)}',
    /* O cartão de uma peça: abre no meio da janela e vai para onde a pessoa o
       arrastar pelo cabeçalho, sempre inteiro lá dentro. */
    '.aw-ed-c{position:fixed;z-index:2147483001;display:none;flex-direction:column;width:280px;max-height:70vh;',
    'overflow:hidden;padding:11px 12px 12px;background:var(--bg-elevated);border:1px solid var(--border);',
    'border-radius:var(--r-lg);box-shadow:0 14px 34px rgba(0,0,0,.4);font-family:var(--font);color:var(--text)}',
    '.aw-ed-c[data-aberto="1"]{display:flex}',
    '.aw-ed-auto{margin-left:auto;background:transparent;border:1px solid transparent;color:var(--text-tertiary);',
    'display:flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:var(--r);',
    'cursor:pointer;padding:0;flex-shrink:0}',
    '.aw-ed-auto:hover{color:var(--text);background:var(--bg-hover)}',
    '.aw-ed-auto svg{width:14px;height:14px}',
    '.aw-ed-simbolos{display:flex;flex-wrap:wrap;gap:5px;margin:2px 0 4px}',
    '.aw-ed-s{display:flex;align-items:center;justify-content:center;width:34px;height:34px;padding:0;',
    'background:transparent;border:1px solid var(--border-soft);border-radius:var(--r);color:var(--text-secondary);cursor:pointer}',
    '.aw-ed-s:hover{color:var(--text);border-color:var(--border)}',
    '.aw-ed-s[aria-pressed="true"]{border-color:var(--plasma-1);color:var(--plasma-1)}',
    '.aw-ed-s svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.7}',
    /* A aba «Imagens»: o seletor do disco é um `input[type=file]` a sério, com
       uma etiqueta por cima — é o vidro que abre a janela, porque é ele que
       aplica a imagem. */
    '.aw-ed-img{margin:0 0 15px}',
    '.aw-ed-img + .aw-ed-img{border-top:1px solid var(--border-soft);padding-top:13px}',
    '.aw-ed-img-l{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:6px}',
    '.aw-ed-img-l .aw-ed-txt{flex:1 1 170px;margin:0}',
    '.aw-ed-escolher{position:relative;overflow:hidden}',
    '.aw-ed-ficheiro{position:absolute;left:0;top:0;width:100%;height:100%;opacity:0;cursor:pointer}',
    '.aw-ed-escolher:has(.aw-ed-ficheiro:focus-visible){border-color:var(--plasma-1);color:var(--text)}',
    '.aw-ed-miniatura{display:block;max-width:100%;max-height:78px;object-fit:contain;margin:8px 0 0;',
    'padding:2px;background:var(--bg-input);border:1px solid var(--border-soft);border-radius:var(--r)}',
    '.aw-ed-aviso{margin:8px 0 0;font-size:12px;line-height:1.5;color:#ffb43e;overflow-wrap:anywhere}',
    '.aw-ed-net{margin-top:9px;padding:11px;background:var(--bg-input);border:1px solid var(--border-soft);',
    'border-radius:var(--r)}',
    '.aw-ed-grelha{display:grid;grid-template-columns:repeat(auto-fill,minmax(74px,1fr));gap:6px;margin-top:9px}',
    '.aw-ed-res{position:relative;aspect-ratio:1;padding:0;overflow:hidden;cursor:pointer;',
    'border:1px solid var(--border-soft);border-radius:var(--r);background:var(--bg-card)}',
    '.aw-ed-res img{display:block;width:100%;height:100%;object-fit:cover}',
    '.aw-ed-res:hover{border-color:var(--plasma-1)}',
    '.aw-ed-res-t{position:absolute;left:0;right:0;bottom:0;padding:3px 5px;font-size:10.5px;color:#fff;',
    'background:rgba(0,0,0,.72);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    /* A aba «Livre»: o contorno do elemento escolhido e as três alças que o
       esticam. A caixa não apanha ponteiros — só as alças — para que o arrasto
       comece no próprio elemento, como no Figma. */
    '.aw-ed-lv{position:fixed;z-index:2147482996;display:none;pointer-events:none;',
    'border:1px solid var(--plasma-1)}',
    '.aw-ed-lv[data-v="1"]{display:block}',
    '.aw-ed-lvp{position:absolute;pointer-events:auto;border:0;padding:0;background:var(--plasma-1);opacity:.75}',
    '.aw-ed-lvp:hover{opacity:1}',
    '.aw-ed-lvp:focus-visible{outline:2px solid var(--bg-elevated);outline-offset:1px;opacity:1}',
    '.aw-ed-lvp-d{right:-4px;top:6px;bottom:6px;width:8px;cursor:ew-resize}',
    '.aw-ed-lvp-b{bottom:-4px;left:6px;right:6px;height:8px;cursor:ns-resize}',
    '.aw-ed-lvp-c{right:-7px;bottom:-7px;width:14px;height:14px;border-radius:50%;',
    'border:2px solid var(--bg-elevated);cursor:nwse-resize}',
    /* Os quatro números do elemento, como no inspector do Figma: a letra diz qual
       é e o `aria-label` diz o nome inteiro. */
    '.aw-ed-lvg{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:8px 0 2px}',
    '.aw-ed-cel{display:flex;align-items:center;gap:6px;min-width:0}',
    '.aw-ed-cel b{width:13px;flex-shrink:0;font-size:11px;font-weight:600;color:var(--text-tertiary)}',
    '.aw-ed-cel input{flex:1;min-width:0;padding:5px 7px;background:var(--bg-input);border:1px solid var(--border);',
    'border-radius:var(--r);color:var(--text);font-size:12px;font-family:var(--mono,ui-monospace,monospace)}',
    '.aw-ed-sel{margin:7px 0 0;font-size:11px;line-height:1.45;color:var(--text-tertiary);',
    'font-family:var(--mono,ui-monospace,monospace);overflow-wrap:anywhere}',
    '.aw-ed-lista{display:flex;flex-direction:column;gap:5px;margin:9px 0 0}',
    '.aw-ed-li{display:flex;align-items:center;gap:6px;padding:5px 7px;background:var(--bg-input);',
    'border:1px solid var(--border-soft);border-radius:var(--r)}',
    '.aw-ed-li[data-a="1"]{border-color:var(--plasma-1)}',
    '.aw-ed-li-nome{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:2px 0;',
    'background:transparent;border:0;color:var(--text);font:inherit;font-size:12px;text-align:left;cursor:pointer}',
    '.aw-ed-li-nome:hover{color:var(--plasma-1)}',
    '.aw-ed-li-geo{flex-shrink:0;font-size:11px;color:var(--text-tertiary);',
    'font-family:var(--mono,ui-monospace,monospace)}',
    /* A aba «Blocos» */
    '.aw-ed-tipos{display:flex;flex-wrap:wrap;gap:5px;margin:4px 0 9px}',
    '.aw-ed-campos{display:flex;flex-direction:column;gap:9px}',
    '.aw-ed-campo-l{display:block;margin:0 0 4px;font-size:11.5px;color:var(--text-tertiary)}',
    '.aw-ed-area{width:100%;box-sizing:border-box;min-height:104px;padding:7px 9px;background:var(--bg-input);',
    'border:1px solid var(--border);border-radius:var(--r);color:var(--text);font-size:12px;',
    'font-family:var(--mono,ui-monospace,monospace);resize:vertical}',
    /* Código a sério lê-se com a indentação onde a pessoa a pôs: dobrar as linhas
       à largura da caixa desfazia a estrutura de um script grande. */
    '.aw-ed-area.aw-ed-codigo{min-height:236px;line-height:1.5;white-space:pre;overflow-wrap:normal;',
    'overflow-x:auto;tab-size:2}',
    'select.aw-ed-txt{cursor:pointer}',
    '.aw-ed-apanhar{display:flex;gap:6px;align-items:center}',
    '.aw-ed-apanhar .aw-ed-txt{flex:1;min-width:0;margin:0}',
    /* As pilhas do programa: cada família de blocos tem a sua cor, como no
       Scratch, para se ler de longe o que é evento, o que é controlo e o que é
       ação sobre a página. */
    '.aw-ed-pilhas{display:flex;flex-direction:column;gap:10px;margin:2px 0 0}',
    '.aw-ed-pilha{border:1px solid var(--border-soft);border-radius:var(--r);overflow:hidden;',
    '--aw-bk-ev:#f2c14e;--aw-bk-ct:#f09a3e;--aw-bk-ap:#8f6fd8;--aw-bk-pg:#3f9be0;--aw-bk-dd:#57b26a}',
    '.aw-ed-chapeu,.aw-ed-bloco{display:flex;flex-wrap:wrap;align-items:center;gap:5px;',
    'padding:6px 8px;font-size:11.5px;line-height:1.35;color:#1b1408}',
    '.aw-ed-chapeu{background:var(--aw-bk-ev)}',
    '.aw-ed-chapeu b{font-weight:600}',
    '.aw-ed-corpo-pilha{display:flex;flex-direction:column;gap:4px;padding:6px;background:var(--bg-input)}',
    '.aw-ed-bloco{background:var(--aw-bk-pg)}',
    '.aw-ed-bloco-ev{background:var(--aw-bk-ev)}',
    '.aw-ed-bloco-ct{background:var(--aw-bk-ct)}',
    '.aw-ed-bloco-ap{background:var(--aw-bk-ap);color:#f4eeff}',
    '.aw-ed-bloco-dd{background:var(--aw-bk-dd)}',
    '.aw-ed-bloco-n{font-weight:600}',
    '.aw-ed-bloco input,.aw-ed-bloco select,.aw-ed-chapeu input,.aw-ed-chapeu select{',
    'min-width:0;padding:3px 6px;background:rgba(255,255,255,.85);border:1px solid rgba(0,0,0,.18);',
    'border-radius:999px;color:#141414;font:inherit;font-size:11px}',
    '.aw-ed-bloco-ap input{background:rgba(255,255,255,.9)}',
    '.aw-ed-bloco-nm{width:52px;text-align:center}',
    '.aw-ed-bloco-tx{flex:1;min-width:90px}',
    '.aw-ed-bloco-a{display:flex;gap:2px;margin-left:auto}',
    '.aw-ed-bloco-a button{width:20px;height:20px;padding:0;background:rgba(255,255,255,.35);border:0;',
    'border-radius:var(--r);color:inherit;display:flex;align-items:center;justify-content:center;cursor:pointer}',
    '.aw-ed-bloco-a button:hover{background:rgba(255,255,255,.6)}',
    '.aw-ed-bloco-a button:disabled{opacity:.35;cursor:default}',
    '.aw-ed-bloco-a svg{width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:1.8;',
    'stroke-linecap:round;stroke-linejoin:round}',
    '.aw-ed-dentro{flex-basis:100%;display:flex;flex-direction:column;gap:4px;margin:2px 0 2px 14px;',
    'padding:6px;border-left:3px solid rgba(0,0,0,.22)}',
    '.aw-ed-bloco-codigo{flex-basis:100%;min-height:120px;border-radius:var(--r);white-space:pre;',
    'overflow-wrap:normal;overflow-x:auto;tab-size:2;line-height:1.45;',
    'font-family:var(--mono,ui-monospace,monospace)}',
    '.aw-ed-junta{display:flex;gap:6px;align-items:center}',
    '.aw-ed-junta select{flex:1;min-width:0}'
  ].join('\n');

  // ---------------------------------------------------------------
  // Utilitários

  function el(tag, classe, texto) {
    var n = document.createElement(tag);
    if (classe) n.className = classe;
    if (texto != null) n.textContent = texto;
    return n;
  }

  function botão(classe, texto, título) {
    var b = el('button', classe, texto);
    b.type = 'button';
    if (título) { b.title = título; b.setAttribute('aria-label', título); }
    return b;
  }

  // O botão da ferramenta: só icone, com o nome em `aria-label` (lê-o o leitor
  // de ecrã) e na medalha (vê-o quem usa o rato). Se o nome não estiver no
  // catálogo de icones, fica o texto escrito — nunca um quadrado vazio.
  function botãoIcone(nome, título, classe) {
    var b = el('button', classe || 'aw-ed-b');
    b.type = 'button';
    var svg = C.icone(nome);
    if (!svg) return botão(classe || 'aw-ed-b', título, título);
    svg.setAttribute('aria-hidden', 'true');
    b.appendChild(svg);
    b.setAttribute('aria-label', título);
    C.ligarDica(b, título);
    return b;
  }

  // Um grupo da barra: acrescenta-se à barra e passa a receber os botões que
  // vierem a seguir. É a unidade que não se parte quando a barra dobra.
  var grupoAtual = null;

  function grupo() {
    var g = el('div', 'aw-ed-g');
    barra.appendChild(g);
    grupoAtual = g;
    return g;
  }

  // Repor os grupos na barra, pela ordem certa: a escala e o repor antes do
  // «mais», que é sempre o último botão da barra.
  function gruposNaBarra() {
    if (!barra || !gMais) return;
    if (gEscala && gEscala.parentNode !== barra) barra.insertBefore(gEscala, gMais);
    if (gRepor && gRepor.parentNode !== barra) barra.insertBefore(gRepor, gMais);
    gMais.style.display = 'none';
  }

  // Recolher a escala e o repor para o menu «mais» e mostrar o botão «...».
  function gruposNoMais() {
    if (!painelMais || !gMais) return;
    if (gEscala) painelMais.appendChild(gEscala);
    if (gRepor) painelMais.appendChild(gRepor);
    gMais.style.display = '';
  }

  // A largura de uma linha só, com as casas decimais que `scrollWidth` corta —
  // foi esse corte que deixou a barra uma fração de píxel mais curta do que o
  // conteúdo e a fez dobrar. Devolve-se em unidades da folha, não de ecrã: a
  // página tem `zoom`, `getBoundingClientRect` dá píxeis já escalados, e a
  // comparação é com a largura da janela em unidades da folha — a mesma que se
  // escreve no `style.width`. Sem dividir pela escala, a 90% a barra media mais
  // estreita do que era e dobrava sozinha.
  function medirLinha() {
    var z = C.escala() || 1;
    barra.style.flexWrap = 'nowrap';
    barra.style.maxWidth = 'none';
    var w = barra.getBoundingClientRect().width / z;
    barra.style.flexWrap = '';
    barra.style.maxWidth = '';
    return w;
  }

  // Enquanto a barra cabe numa linha, deixa-se que encolha para o conteúdo: é o
  // pill compacto de sempre. Quando não cabe, há dois males a evitar: o browser
  // resolver a largura pela linha mais larga e dobrar a barra em tiras estreitas
  // e altas (medido num quadro de 390 px: 187×163, uma fila por grupo, a tapar
  // metade da página); e — mesmo dobrada em duas filas — deixar onze icones à
  // vista de uma vez, que foi o que a pessoa achou demais («desformatam a barra,
  // são muitos de uma vez»). Por isso, quando não cabe, a escala e o repor
  // recolhem-se para o menu «mais» e a barra fica com os sete separadores
  // principais numa linha só. Mede-se com o `wrap` desligado, porque uma caixa
  // `flex` com `wrap` não sabe dizer a largura de que precisa.
  function caberBarra() {
    if (!barra) return;
    gruposNaBarra();
    barra.style.width = '';
    if (!barra.getClientRects().length) { fecharMais(); return; }  // desligada
    var livre = Math.floor(C.vidro().w) - 16;     // o mesmo que o `max-width`
    var precisa = medirLinha();
    var recolhe = precisa > livre;
    if (recolhe) {
      gruposNoMais();
      precisa = medirLinha();
    }
    barra.style.width = Math.ceil(Math.min(precisa, livre)) + 'px';
    // Cabe tudo: o menu já não tem nada dentro, fecha-se. Não cabe e estava
    // aberto — como ao carregar no `−`/`+` da escala, que volta a chamar esta
    // função pelo `onChange` — volta a posicionar-se, em vez de fechar e
    // obrigar a reabrir a cada clique.
    if (recolhe) { if (maisAberto) pôrMais(); }
    else fecharMais();
  }

  // O menu «mais»: abre e fecha pelo botão «...», e fecha sozinho quando se
  // carrega fora dele ou se prime `Escape` — como qualquer menu.
  function abrirMais() {
    maisAberto = !maisAberto;
    if (painelMais) painelMais.setAttribute('data-aberto', maisAberto ? '1' : '0');
    if (botãoMais) botãoMais.setAttribute('aria-expanded', maisAberto ? 'true' : 'false');
    if (maisAberto) pôrMais();
  }

  function fecharMais() {
    if (!maisAberto) return;
    maisAberto = false;
    if (painelMais) painelMais.setAttribute('data-aberto', '0');
    if (botãoMais) botãoMais.setAttribute('aria-expanded', 'false');
  }

  // O menu abre por cima da barra, centrado sobre ela, e não sai da janela: se
  // não couber entre o topo da barra e o cimo da folha, encosta-se ao cimo com a
  // folga do costume; se a barra estiver perto de um lado, o menu corre para
  // dentro. É a mesma regra dos outros popups — nada abre fora do limite.
  function pôrMais() {
    if (!painelMais || !barra) return;
    var z = C.escala() || 1;
    var l = janelas();
    var br = barra.getBoundingClientRect();
    var med = painelMais.getBoundingClientRect();
    var w = med.width / z, h = med.height / z;
    // Centro da barra em unidades da folha; o menu alinha por ele.
    var esq = (br.left + br.width / 2) / z - w / 2;
    esq = Math.max(FOLGA, Math.min(esq, l.w - FOLGA - w));
    painelMais.style.transform = 'none';
    painelMais.style.left = Math.round(esq) + 'px';
    var acima = (window.innerHeight - br.top) / z + 6;  // do fundo da folha ao topo da barra
    var baixo = Math.min(acima, l.h - FOLGA - h);
    if (baixo < FOLGA) baixo = FOLGA;
    painelMais.style.bottom = Math.round(baixo) + 'px';
  }

  // A fila de uma medida: icone, deslize, valor, repor. O `título` é o nome
  // completo da peça e vai no `aria-label` do deslize e na medalha do icone.
  function linha(título, iconeNome, controlo, saída, repor) {
    var l = el('div', 'aw-ed-fila');
    var i = el('span', 'aw-ed-ic');
    var svg = C.icone(iconeNome);
    if (svg) i.appendChild(svg);
    C.ligarDica(i, título);
    controlo.setAttribute('aria-label', título);
    l.appendChild(i);
    l.appendChild(controlo);
    if (saída) l.appendChild(saída);
    if (repor) l.appendChild(repor);
    return l;
  }

  // ---------------------------------------------------------------
  // As medidas da ferramenta.
  //
  // Guardam-se numa chave à parte do `aw-ui`, porque não são escolhas de
  // personalização: são o tamanho e o lugar dos painéis desta sala de edição.
  // Misturá-las no `aw-ui` faria «Repor tudo» apagar o que alguém organizou na
  // janela, e o contador diria que há uma cor alterada quando não há.
  var CHAVE = 'aw-vidro';

  function lerSala() {
    try { return JSON.parse(localStorage.getItem(CHAVE)) || {}; } catch (e) { return {}; }
  }

  function gravarSala() {
    try { localStorage.setItem(CHAVE, JSON.stringify(sala)); } catch (e) {}
  }

  var sala = lerSala();

  // O gesto de puxar é o mesmo da sala das Definições e vive em aw-config.js,
  // para que a regra das unidades da folha esteja escrita uma só vez.
  var cabo = C.cabo;

  // A caixa de um nó em unidades da folha.
  function recorte(nó, z) {
    var r = nó.getBoundingClientRect();
    return { x: r.left / z, y: r.top / z, w: r.width / z, h: r.height / z };
  }

  function apertar(v, mínimo, máximo) {
    return Math.max(mínimo, Math.min(v, máximo));
  }

  // «#0d0e12», «rgb(13, 14, 18)» e «rgba(13,14,18,.7)» viram a mesma coisa.
  function paraCor(s) {
    var t = String(s == null ? '' : s).trim();
    var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(t);
    if (m) {
      var h = m[1];
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      var n = parseInt(h, 16);
      return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1, hex: '#' + h.toLowerCase() };
    }
    var r = /^rgba?\(([^)]+)\)$/i.exec(t);
    if (!r) return null;
    var p = r[1].split(/[,\s/]+/).filter(function (x) { return x !== ''; });
    if (p.length < 3) return null;
    var ver = function (x) { return /%$/.test(x) ? Math.round(parseFloat(x) * 2.55) : Math.round(parseFloat(x)); };
    var c = { r: ver(p[0]), g: ver(p[1]), b: ver(p[2]), a: p.length > 3 ? parseFloat(p[3]) : 1 };
    c.hex = '#' + [c.r, c.g, c.b].map(function (x) {
      var d = Math.max(0, Math.min(255, x)).toString(16);
      return d.length < 2 ? '0' + d : d;
    }).join('');
    return c;
  }

  function igual(a, b) { return !!a && !!b && a.r === b.r && a.g === b.g && a.b === b.b; }

  function porVar(v) {
    for (var i = 0; i < C.TOKENS.length; i++) if (C.TOKENS[i].v === v) return C.TOKENS[i];
    return null;
  }

  var CORES = (function () {
    var out = [];
    for (var i = 0; i < C.TOKENS.length; i++) if (C.TOKENS[i].t === 'cor') out.push(C.TOKENS[i]);
    return out;
  })();

  // O valor que está a pintar agora, resolvido: o que a folha de estilos tem
  // para o tema activo mais o que a pessoa escolheu.
  function valorNaRaiz(v) {
    if (!cacheRaiz) {
      cacheRaiz = {};
      var cs = getComputedStyle(raiz);
      for (var i = 0; i < CORES.length; i++) cacheRaiz[CORES[i].v] = paraCor(cs.getPropertyValue(CORES[i].v));
    }
    return cacheRaiz[v];
  }

  // ---------------------------------------------------------------
  // As peças flutuantes

  var barra, painel, marco, ficha, cartão, pega, zoomSaída, livreOverlay;
  var painelCorpo, painelCabo, painelTítulo, painelSub, painelFechar, painelPuxas;
  var cartãoCorpo, cartãoCabo, cartãoTítulo, cartãoBorda, cartãoAuto, cartãoFechar, cartãoPuxas;

  // A caixa flutuante: cabeçalho com cabo para arrastar e fecho, corpo que se
  // reescreve a cada desenho, e os três cabos de puxar colados às arestas. É a
  // mesma peça para o painel da aba e para o cartão da peça, que é como no
  // Figma: tudo o que flutua se move e se estica.
  // «de» + o nome da caixa, contraído: as alças dizem «Alargar em largura do
  // painel», não «de o painel».
  function doNome(nome) {
    return /^o /.test(nome) ? 'do ' + nome.slice(2) : /^a /.test(nome) ? 'da ' + nome.slice(2) : 'de ' + nome;
  }

  function caixaFlutuante(cls, nome) {
    var nó = el('div', cls);
    nó.setAttribute('data-aberto', '0');
    var cab = el('div', 'aw-ed-t');
    var arrastar = el('span', 'aw-ed-cabo');
    var ic = C.icone('pegar');
    if (ic) { ic.setAttribute('aria-hidden', 'true'); arrastar.appendChild(ic); }
    arrastar.setAttribute('role', 'button');
    arrastar.setAttribute('tabindex', '0');
    arrastar.setAttribute('aria-label', 'Mover ' + nome);
    C.ligarDica(arrastar, 'Arrasta para mover ' + nome + ' · com este cabo em foco, ← → ↑ ↓ ' +
      'movem e Enter devolve-o ao meio da janela');
    var título = el('b');
    var sub = el('span');
    var fechar = el('button', 'aw-ed-x');
    fechar.type = 'button';
    var icf = C.icone('fechar');
    if (icf) { icf.setAttribute('aria-hidden', 'true'); fechar.appendChild(icf); }
    fechar.setAttribute('aria-label', 'Fechar ' + nome);
    C.ligarDica(fechar, 'Fechar ' + nome);
    cab.appendChild(arrastar);
    cab.appendChild(título);
    cab.appendChild(sub);
    cab.appendChild(fechar);
    var corpo = el('div', 'aw-ed-corpo');
    nó.appendChild(cab);
    nó.appendChild(corpo);
    var puxas = {};
    ['d', 'b', 'c'].forEach(function (v) {
      var p = el('button', 'aw-ed-puxa aw-ed-puxa-' + v);
      p.type = 'button';
      p.setAttribute('data-puxa', v);
      var nom = v === 'd' ? 'Alargar em largura' : v === 'b' ? 'Alargar em altura' : 'Alargar para os dois';
      // Cada alça só diz quais são as suas setas: na de largura, ↑ ↓ não fazem
      // nada e a medalha não pode prometê-las.
      var setas = v === 'd' ? '← →' : v === 'b' ? '↑ ↓' : '← → ↑ ↓';
      p.setAttribute('aria-label', nom + ' ' + doNome(nome));
      C.ligarDica(p, nom + ' ' + doNome(nome) + ' — ou ' + setas + ' com esta alça em foco');
      if (v === 'c') {
        var i = C.icone('alargar');
        if (i) { i.setAttribute('aria-hidden', 'true'); p.appendChild(i); }
      }
      puxas[v] = p;
      nó.appendChild(p);
    });
    return { nó: nó, cab: cab, arrastar: arrastar, título: título, sub: sub,
      fechar: fechar, corpo: corpo, puxas: puxas };
  }

  function montar() {
    var estilo = document.createElement('style');
    estilo.id = 'aw-ed-css';
    estilo.textContent = CSS;

    barra = el('div', 'aw-ed');
    barra.setAttribute('role', 'toolbar');
    barra.setAttribute('aria-label', 'Editor da pré-visualização');

    var P = caixaFlutuante('aw-ed-p', 'o painel');
    painel = P.nó; painelCorpo = P.corpo; painelCabo = P.arrastar; painelPuxas = P.puxas;
    painelTítulo = P.título; painelSub = P.sub; painelFechar = P.fechar;
    marco = el('div', 'aw-ed-marco');
    ficha = el('div', 'aw-ed-ficha');
    var C2 = caixaFlutuante('aw-ed-c', 'o cartão');
    cartão = C2.nó; cartãoCorpo = C2.corpo; cartãoCabo = C2.arrastar; cartãoPuxas = C2.puxas;
    cartãoTítulo = C2.título; cartãoBorda = C2.sub;
    cartãoAuto = botãoIcone('auto', 'Devolver o cartão ao meio da janela', 'aw-ed-auto');
    cartãoAuto.style.marginLeft = 'auto';
    C2.cab.insertBefore(cartãoAuto, C2.fechar);
    cartãoFechar = C2.fechar;
    cartãoFechar.style.marginLeft = '2px';
    pega = el('div', 'aw-ed-pega');
    pega.appendChild(el('span'));
    pega.appendChild(el('b'));

    // O contorno do elemento escolhido na aba «Livre», com as três alças que o
    // esticam. Vive por cima da página e só as alças apanham ponteiros: o resto
    // da caixa tem de deixar passar o gesto que começa no próprio elemento.
    livreOverlay = el('div', 'aw-ed-lv');
    livreOverlay.setAttribute('data-v', '0');
    var nomesAlça = {
      d: ['Esticar em largura o elemento escolhido', '← →'],
      b: ['Esticar em altura o elemento escolhido', '↑ ↓'],
      c: ['Esticar para os dois o elemento escolhido', '← → ↑ ↓']
    };
    ['d', 'b', 'c'].forEach(function (v) {
      var p = el('button', 'aw-ed-lvp aw-ed-lvp-' + v);
      p.type = 'button';
      p.setAttribute('aria-label', nomesAlça[v][0]);
      C.ligarDica(p, nomesAlça[v][0] + ' — ou ' + nomesAlça[v][1] + ' com esta alça em foco');
      alçasLivre[v] = p;
      livreOverlay.appendChild(p);
    });

    painelFechar.addEventListener('click', function () {
      aba = null;
      escolhida = null;
      desenharAba();
    });
    cartãoFechar.addEventListener('click', fecharCartão);
    cartãoAuto.addEventListener('click', function () {
      if (caixasPorChave.cartão) aoCentro(caixasPorChave.cartão);
    });

    // O tema (claro/escuro) saiu daqui e foi para a barra de cima da
    // pré-visualização, ao lado do aparelho: tal como ele, é uma escolha sobre o
    // que se está a ver, não uma ferramenta de edição. A barra divide-se em
    // grupos, e cada grupo é uma caixa que não se parte — sem isto, num telemóvel
    // (390 px, com a barra `fixed` ao centro) os últimos botões ficavam cortados.
    var gAparência = grupo();
    abaButton('pintar', 'pintar', 'Pintar', 'Carrega numa parte da página para escolher a cor dela');
    abaButton('letra', 'letra', 'Letra', 'O tipo de letra de todo o interface');
    abaButton('medidas', 'medidas', 'Medidas', 'Escala, solidez, cantos, largura das linhas e alvo de toque');
    abaButton('imagens', 'imagens', 'Imagens', 'A imagem de fundo e o logótipo: do disco, por endereço ou procurados na net');

    var gPágina = grupo();
    abaButton('livre', 'mover', 'Livre', 'Arrastar para outro sítio e esticar qualquer parte da página');
    abaButton('blocos', 'blocos', 'Blocos', 'Criar botões novos com uma ação à escolha');
    abaButton('partilha', 'partilhar', 'Partilha', 'O que passa de um modo para o outro: computador, tablet e telemóvel');

    gEscala = grupo();
    gEscala.appendChild(grupoZoom());
    gEscala.setAttribute('data-rotulo', 'Escala');

    gRepor = grupo();
    var repor = botãoIcone('repor', 'Apagar todas as escolhas e voltar ao estado de fábrica');
    repor.addEventListener('click', reporTudo);
    gRepor.appendChild(repor);
    gRepor.setAttribute('data-rotulo', 'Repor tudo');

    // O último botão da barra é o «...»: esconde-se quando tudo cabe numa linha
    // e aparece quando a escala e o repor têm de se recolher para o menu.
    gMais = grupo();
    botãoMais = botãoIcone('pontos', 'Mais ferramentas: a escala e o repor');
    botãoMais.setAttribute('aria-expanded', 'false');
    botãoMais.setAttribute('aria-haspopup', 'true');
    botãoMais.addEventListener('click', abrirMais);
    gMais.appendChild(botãoMais);
    gMais.style.display = 'none';

    painelMais = el('div', 'aw-ed-mais');
    painelMais.setAttribute('data-aberto', '0');
    painelMais.setAttribute('role', 'group');
    painelMais.setAttribute('aria-label', 'Ferramentas recolhidas do editor');
    // O menu fecha quando se carrega fora dele ou se prime `Escape`, como
    // qualquer menu; carregar nos botões de dentro não o fecha.
    document.addEventListener('click', function (e) {
      if (!maisAberto) return;
      if (painelMais.contains(e.target) || (botãoMais && botãoMais.contains(e.target))) return;
      fecharMais();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') fecharMais();
    });

    document.body.appendChild(estilo);
    document.body.appendChild(barra);
    document.body.appendChild(painelMais);
    document.body.appendChild(painel);
    document.body.appendChild(marco);
    document.body.appendChild(ficha);
    document.body.appendChild(cartão);
    document.body.appendChild(pega);
    document.body.appendChild(livreOverlay);

    moldarPainel();
    moldarCartão();
    ligarAlçasLivre();
    pôrGeometria();
  }

  // O grupo da escala, no meio da barra: menos, valor, mais. Não é um relógio
  // decorativo — escreve no token `--aw-zoom`, que é o mesmo deslize da aba
  // «Medidas» e o `zoom` de toda a página.
  function grupoZoom() {
    var tok = porVar('--aw-zoom');
    var g = el('div', 'aw-ed-zoom');
    var menos = botãoIcone('menos', 'Reduzir a escala de toda a interface');
    zoomSaída = el('output', null, '');
    zoomSaída.id = 'aw-ed-zoom-saida';
    C.ligarDica(zoomSaída, 'Escala de toda a interface');
    var mais = botãoIcone('mais', 'Aumentar a escala de toda a interface');
    var passo = function (direcção) {
      var val = apertar(Number(C.valor('--aw-zoom')) + direcção * tok.step, tok.min, tok.max);
      C.definir('--aw-zoom', val);
      pintarBarra();
      var fila = filas['--aw-zoom'];
      if (fila) fila.pôr(val);
      posicionarPega();
      // A escala mudou, e com ela o que cabe na janela: as caixas voltam a
      // medir-se e nenhuma pode ficar de fora.
      pôrGeometria();
    };
    menos.addEventListener('click', function () { passo(-1); });
    mais.addEventListener('click', function () { passo(1); });
    g.appendChild(menos);
    g.appendChild(zoomSaída);
    g.appendChild(mais);
    return g;
  }

  // ---------------------------------------------------------------
  // Mover e esticar as caixas.
  //
  // As medidas são unidades da folha, não píxeis vistos: a página tem `zoom`, e
  // escrever `left:200px` numa folha a 150% é pô-la em 300. Por isso tudo o que
  // se mede do ecrã se divide por `C.escala()` antes de guardar.

  var caixas = [], caixasPorChave = {};

  function estadoDe(chave) {
    if (!sala[chave] || typeof sala[chave] !== 'object') sala[chave] = { l: false };
    var e = sala[chave];
    e.l = !!e.l;
    return e;
  }

  // A janela de personalização, em unidades da folha. Nada do que flutua sai
  // daqui: nem ao abrir, nem arrastado, nem quando a janela encolhe.
  var FOLGA = 6;

  function janelas() {
    var z = C.escala() || 1;
    return { w: window.innerWidth / z, h: window.innerHeight / z };
  }

  // Prende a caixa dentro da janela. É a mesma regra no arrasto, nas setas, na
  // estica e na leitura do que ficou guardado de outra vez: um painel que já não
  // cabe, porque a janela encolheu ou a escala subiu, volta para dentro em vez
  // de ficar pendurado onde já não se vê nem se agarra.
  function conter(c) {
    var e = c.e, l = janelas(), z = C.escala() || 1;
    var r = recorte(c.caixa.nó, z);
    // Fechada não se mede: `display:none` dá zero, e apertar com zero atirava a
    // caixa para o canto. Quando abrir, centra-se e volta a medir-se.
    if (!r.w || !r.h) return;
    if (typeof e.x !== 'number' || typeof e.y !== 'number') return;
    var máximoW = l.w - FOLGA * 2, máximoH = l.h - FOLGA * 2;
    var w = e.w || Math.round(r.w), h = (c.altura && e.h) || Math.round(r.h);
    // Só se escreve a medida quando ela já estava escrita ou quando a caixa não
    // cabe: inventar uma altura fixa aqui congelava o painel no tamanho de uma
    // aba e a seguinte já não crescia com o conteúdo que tem.
    if (e.w || w > máximoW) { e.w = Math.round(apertar(w, Math.min(240, máximoW), máximoW)); w = e.w; }
    if (c.altura && (e.h || h > máximoH)) {
      e.h = Math.round(apertar(h, Math.min(140, máximoH), máximoH));
      h = e.h;
    }
    e.x = Math.round(apertar(e.x, FOLGA, Math.max(FOLGA, l.w - w - FOLGA)));
    e.y = Math.round(apertar(e.y, FOLGA, Math.max(FOLGA, l.h - h - FOLGA)));
  }

  // Um popup abre no meio da janela: é o único sítio de que se pode afirmar que
  // nunca fica fora dela, seja qual for a largura da pré-visualização ou a
  // escala. Daí a pessoa leva-o para onde quiser, sempre preso lá dentro.
  function centrar(c) {
    var e = c.e, l = janelas(), z = C.escala() || 1;
    e.l = true;
    // Um lugar válido antes de medir: sem ele a caixa ficava sem `left` nenhum e
    // a medida que se lia a seguir não era a do lugar onde ela vai abrir.
    if (typeof e.x !== 'number') e.x = FOLGA;
    if (typeof e.y !== 'number') e.y = FOLGA;
    pôrGeometria();
    var r = recorte(c.caixa.nó, z);
    if (!r.w || !r.h) return;
    var w = e.w || Math.round(r.w), h = (c.altura && e.h) || Math.round(r.h);
    e.x = Math.round((l.w - w) / 2);
    e.y = Math.round((l.h - h) / 2);
    conter(c);
    pôrGeometria();
    gravarSala();
  }

  function pôrGeometria() {
    for (var i = 0; i < caixas.length; i++) {
      var c = caixas[i];
      var nó = c.caixa.nó, e = c.e;
      if (e.l) {
        conter(c);
        nó.setAttribute('data-livre', '1');
        nó.style.left = e.x + 'px';
        nó.style.top = e.y + 'px';
        if (e.w) nó.style.width = e.w + 'px';
        if (c.altura && e.h) { nó.style.height = e.h + 'px'; nó.style.maxHeight = 'none'; }
      } else {
        nó.removeAttribute('data-livre');
        nó.style.left = ''; nó.style.top = ''; nó.style.width = '';
        nó.style.height = ''; nó.style.maxHeight = '';
      }
    }
  }

  // Devolve a caixa ao meio da janela, que é o lugar de onde ela abriu. A medida
  // que a pessoa escolheu fica: pedir o centro não é pedir o tamanho de fábrica.
  function aoCentro(c) {
    c.e.l = true;
    centrar(c);
  }

  function moldar(caixa, chave, altura) {
    var e = estadoDe(chave);
    var c = { caixa: caixa, e: e, altura: altura };
    caixas.push(c);
    caixasPorChave[chave] = c;

    var base = null;
    function tomar() {
      if (e.l && typeof e.x === 'number') return;
      var r = recorte(caixa.nó, C.escala() || 1);
      e.l = true;
      e.x = Math.round(r.x);
      e.y = Math.round(r.y);
      e.w = Math.round(r.w);
      if (altura) e.h = Math.round(r.h);
    }

    // Arrastar pelo cabo do cabeçalho. O limite não é escrito aqui: `conter` é a
    // única porta, para que o arrasto, as setas e uma janela que encolheu obedeçam
    // todos à mesma regra — a caixa fica inteira dentro da pré-visualização.
    cabo(caixa.arrastar, function () {
      tomar();
      base = { x: e.x, y: e.y };
    }, function (dx, dy) {
      e.x = Math.round(base.x + dx);
      e.y = Math.round(base.y + dy);
      conter(c);
      pôrGeometria();
    }, gravarSala);

    // Teclado no mesmo cabo: as setas movem, Enter devolve ao meio. Sem isto,
    // mover uma caixa seria um gesto só de ponteiro.
    caixa.arrastar.addEventListener('keydown', function (ev) {
      var k = ev.key;
      var passo = k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown';
      if (!passo && k !== 'Enter' && k !== ' ') return;
      ev.preventDefault();
      if (k === 'Enter' || k === ' ') { aoCentro(c); return; }
      tomar();
      e.x = Math.round(e.x + (k === 'ArrowRight' ? 16 : k === 'ArrowLeft' ? -16 : 0));
      e.y = Math.round(e.y + (k === 'ArrowDown' ? 16 : k === 'ArrowUp' ? -16 : 0));
      conter(c);
      pôrGeometria();
      gravarSala();
    });
    caixa.arrastar.addEventListener('dblclick', function () { aoCentro(c); });

    // Os três cabos de puxar. O do canto mexe nas duas dimensões.
    var dimensões = { d: ['x'], b: ['y'], c: ['x', 'y'] };
    Object.keys(caixa.puxas).forEach(function (variante) {
      var p = caixa.puxas[variante];
      cabo(p, function () {
        tomar();
        base = { w: e.w, h: e.h || recorte(caixa.nó, C.escala() || 1).h };
      }, function (dx, dy) {
        if (dimensões[variante].indexOf('x') >= 0) e.w = Math.max(240, Math.round(base.w + dx));
        if (altura && dimensões[variante].indexOf('y') >= 0) {
          e.h = Math.max(140, Math.round((base.h || 0) + dy));
        }
        conter(c);
        pôrGeometria();
      }, gravarSala);
      p.addEventListener('keydown', function (ev) {
        var k = ev.key;
        if (k !== 'ArrowLeft' && k !== 'ArrowRight' && k !== 'ArrowUp' && k !== 'ArrowDown') return;
        ev.preventDefault();
        tomar();
        // Uma tecla, uma direção. A alça do canto pode mexer nas duas dimensões,
        // mas ao carregar em → o que se espera é mais largura, não menos altura.
        var x = k === 'ArrowRight' ? 16 : k === 'ArrowLeft' ? -16 : 0;
        var y = k === 'ArrowDown' ? 16 : k === 'ArrowUp' ? -16 : 0;
        if (x && dimensões[variante].indexOf('x') >= 0) e.w = Math.max(240, Math.round((e.w || 240) + x));
        if (y && altura && dimensões[variante].indexOf('y') >= 0) {
          e.h = Math.max(140, Math.round((e.h || 140) + y));
        }
        conter(c);
        pôrGeometria();
        gravarSala();
      });
    });
  }

  function moldarPainel() {
    moldar({ nó: painel, arrastar: painelCabo, fechar: painelFechar, puxas: painelPuxas }, 'painel', true);
  }

  function moldarCartão() {
    // O cartão também se estica em altura: o corpo dele é que passa a correr, a
    // moldura fica onde a pessoa pôs. Uma alça que não fizesse nada era um
    // desenho mentiroso.
    moldar({ nó: cartão, arrastar: cartãoCabo, fechar: cartãoFechar, puxas: cartãoPuxas }, 'cartão', true);
  }

  var TÍTULOS = { pintar: 'Pintar', letra: 'Letra', medidas: 'Medidas', imagens: 'Imagens',
    livre: 'Livre', blocos: 'Blocos', partilha: 'Partilha' };

  function abaButton(id, iconeNome, título, dica) {
    var b = botãoIcone(iconeNome, título + ' — ' + dica);
    b.setAttribute('data-aba', id);
    b.addEventListener('click', function () {
      cancelarApanhar();
      aba = aba === id ? null : id;
      escolhida = null;
      desenharAba();
    });
    (grupoAtual || barra).appendChild(b);
    return b;
  }

  function reporTudo() {
    // É a única coisa destrutiva do editor e apaga as escolhas todas, por isso
    // pede confirmação em vez de acontecer num clique distraído.
    if (!window.confirm('Apagar todas as escolhas e voltar ao estado de fábrica?')) return;
    C.reporTudo();
    aba = null;
    escolhida = null;
    blocoAberto = null;
    if (temLivre()) suspenderLivre(false);
    fecharCartão();
    esconderMarco();
    desenharAba();
    pintarBarra();
  }

  function pintarBarra() {
    var nós = barra.querySelectorAll('[data-aba]');
    for (var i = 0; i < nós.length; i++) {
      var id = nós[i].getAttribute('data-aba');
      nós[i].setAttribute('aria-pressed', id === aba ? 'true' : 'false');
    }
    if (zoomSaída) zoomSaída.textContent = Math.round(Number(C.valor('--aw-zoom')) * 100) + '%';
  }

  // ---------------------------------------------------------------
  // O painel da aba aberta

  function desenharAba() {
    // Abrir é uma vez só: quem troca de aba com o painel já aberto não o quer a
    // saltar para o meio outra vez.
    var abriuAgora = !!aba && !painelAberto;
    painelAberto = !!aba;
    painelCorpo.textContent = '';
    filas = {};
    camposLivre = {};
    listaLivreNó = null;
    listaApagadosNó = null;
    botãoAutoLivre = null;
    notaLivreNó = null;
    painel.setAttribute('data-aberto', aba ? '1' : '0');
    raiz.classList.toggle('aw-ed-pintando', modo && ((aba === 'pintar' && !escolhida) || !!apanhar));
    marcarModos();
    if (aba !== 'livre') soltarLivreAlvo();
    // A última aba aberta sobrevive à troca de página no selector, que é outro
    // documento a carregar. Só se guarda com o modo ligado: desligá-lo é coisa
    // do painel, não escolha de quem usa a ferramenta.
    if (modo) { sala.aba = aba; gravarSala(); }
    if (!aba) { posicionarPega(); pintarBarra(); return; }
    painelTítulo.textContent = escolhida && escolhida.tok ? escolhida.tok.l : TÍTULOS[aba];
    painelSub.textContent = escolhida
      ? (escolhida.tok ? escolhida.prop.diz : 'pinta-se com ' + escolhida.grupo.length + ' cores')
      : aba === 'livre' ? subLivre() : aba === 'blocos' ? subBlocos() : aba === 'partilha' ? subPartilha() : '';
    if (aba === 'pintar') painelCorpo.appendChild(painelPintar());
    else if (aba === 'letra') painelCorpo.appendChild(painelLetra());
    else if (aba === 'imagens') painelCorpo.appendChild(painelImagens());
    else if (aba === 'livre') painelCorpo.appendChild(painelLivre());
    else if (aba === 'blocos') painelCorpo.appendChild(painelBlocos());
    else if (aba === 'partilha') painelCorpo.appendChild(painelPartilha());
    else painelCorpo.appendChild(painelMedidas());
    // O corpo acabou de se escrever: é agora que a caixa tem a altura que vai
    // ter, e só com ela se sabe onde fica o meio.
    if (abriuAgora) { if (caixasPorChave.painel) centrar(caixasPorChave.painel); }
    else pôrGeometria();
    posicionarPega();
    posicionarLivre();
    pintarBarra();
  }

  // Os dois modos que a página à volta precisa de ver. O «Livre» faz o aw-livre
  // contornar o que já foi movido e dar cursor de arrasto ao que está debaixo do
  // ponteiro; o «Blocos» contorna a barra dos botões criados, que aqui dentro é
  // matéria-prima e não um botão a funcionar.
  function marcarModos() {
    raiz.setAttribute('data-aw-livre-modo', modo && aba === 'livre' ? '1' : '0');
    raiz.setAttribute('data-aw-blocos-modo', modo && aba === 'blocos' ? '1' : '0');
  }

  function subLivre() {
    if (!window.AwLivre) return '0 elementos movidos';
    var n = AwLivre.lista().length, a = AwLivre.apagados().length;
    var s = n === 1 ? '1 movido' : n + ' movidos';
    if (a) s += ' · ' + (a === 1 ? '1 apagado' : a + ' apagados');
    return s;
  }

  function subBlocos() {
    var n = C.blocos().itens.length;
    return n === 1 ? '1 botão criado' : n + ' botões criados';
  }

  // ---------------------------------------------------------------
  // Cores: adivinhar que token pinta o que está debaixo do ponteiro.
  //
  // Primeiro compara-se a cor do elemento com o valor resolvido de cada token —
  // sem mexer em nada, por isso pode seguir o ponteiro. Quando há mais de um
  // token com a mesma cor (--bg-card e --bg-block, --text e --link), ou quando
  // a cor vem de um degradê ou de um color-mix, então é que se pinta cada
  // candidato de uma cor impossível e se lê o que mudou: é o browser que diz o
  // que pinta o quê, não uma tabela nossa. Só acontece ao carregar, que uma
  // medição destas custa reflows e o ponteiro passa por dezenas de elementos.

  var PROPOR = [
    { p: 'background-color', diz: 'o fundo disto' },
    { p: 'background-image', diz: 'o degradê disto' },
    { p: 'color', diz: 'o texto disto' },
    { p: 'border-top-color', diz: 'o contorno disto' }
  ];

  function candidatosPorCor(cor) {
    var out = [];
    if (!cor || cor.a === 0) return out;
    for (var i = 0; i < CORES.length; i++) {
      var c = valorNaRaiz(CORES[i].v);
      // Um token translúcido pinta-se misturado com o chão, por isso a cor que
      // se vê não é a dele: só batem quando a alfa também é a mesma.
      if (igual(c, cor) && Math.abs(c.a - cor.a) < 0.02) out.push(CORES[i]);
    }
    return out;
  }

  // Devolve `{tok, prop}` quando é uma cor só; `{grupo: [toks], prop}` quando a
  // propriedade se pinta com várias, que é o que um degradê é; `{possíveis}`
  // quando mais de um token tem esta cor mas ainda não medimos; `{gradiente}`
  // quando há um degradê à espera de medição; `{vazio}` quando nada bate.
  // `medir` diz se temos licença para as medições caras, que custam um reflow
  // por token e só se pagam ao carregar, nunca a seguir ao ponteiro.
  function procurar(elem, medir) {
    var cs = getComputedStyle(elem);
    var i, prop, base, lista;
    for (i = 0; i < PROPOR.length; i++) {
      prop = PROPOR[i];
      base = cs[prop.p];
      if (!base) continue;
      if (prop.p === 'border-top-color' && parseFloat(cs.borderTopWidth) <= 0) continue;
      if (prop.p === 'background-image') {
        if (base === 'none') continue;
        // Um degradê nunca se reconhece por comparação: o browser escreve as
        // cores dele em `color(srgb …)`, com o alfa misturado. Só a medição diz
        // que tokens lá entram.
        if (!medir) return { gradiente: prop, prop: prop };
        var tintas = medidos(elem, prop, base, CORES);
        if (tintas.length === 1) return { tok: tintas[0], prop: prop };
        if (tintas.length > 1) return { grupo: tintas, prop: prop };
        continue;
      }
      lista = candidatosPorCor(paraCor(base));
      if (lista.length === 1) return { tok: lista[0], prop: prop };
      if (lista.length > 1) {
        if (!medir) return { possíveis: lista, prop: prop };
        var donos = medidos(elem, prop, base, lista);
        if (donos.length === 1) return { tok: donos[0], prop: prop };
        if (donos.length > 1) return { grupo: donos, prop: prop };
        // Nenhum dos que têm esta cor a pintou: o que se vê vem de um cálculo,
        // e é isso que a medição de baixo vai procurar em todo o catálogo.
      }
    }
    if (!medir) return { vazio: true };
    // Nada bateu por comparação: a cor veio de um color-mix. Ainda se pode
    // perguntar ao browser, token a token.
    for (i = 0; i < PROPOR.length; i++) {
      prop = PROPOR[i];
      if (prop.p === 'background-image') continue;
      base = cs[prop.p];
      if (!base) continue;
      if (prop.p === 'border-top-color' && parseFloat(cs.borderTopWidth) <= 0) continue;
      var todos = medidos(elem, prop, base, CORES);
      if (todos.length === 1) return { tok: todos[0], prop: prop };
      if (todos.length > 1) return { grupo: todos, prop: prop };
    }
    return { vazio: true };
  }

  var SENTINELA = 'rgb(3, 7, 11)';

  // Pinta cada candidato de uma cor que não existe na interface e vê o que a
  // propriedade faz. Devolve todos os que a mudam: um degradê é mesmo pintado
  // por vários, e dizê-lo é mais honesto do que escolher um ao calhas.
  function medidos(elem, prop, base, lista) {
    var mudados = [], direitos = [];
    for (var i = 0; i < lista.length; i++) {
      var tok = lista[i];
      var antes = raiz.style.getPropertyValue(tok.v);
      var prioridade = raiz.style.getPropertyPriority(tok.v);
      raiz.style.setProperty(tok.v, SENTINELA, 'important');
      var agora = getComputedStyle(elem)[prop.p];
      if (antes) raiz.style.setProperty(tok.v, antes, prioridade);
      else raiz.style.removeProperty(tok.v);
      if (agora === base) continue;
      mudados.push(tok);
      if (agora.indexOf('3, 7, 11') >= 0) direitos.push(tok);
    }
    // A sentinela à vista é prova directa; quando a cor se calcula (color-mix,
    // degradês com alfa), basta que o token a tenha movido.
    return direitos.length ? direitos : mudados;
  }

  function resultado(elem, medir) {
    if (!cacheElem) cacheElem = new WeakMap();
    if (!medir) {
      var guardado = cacheElem.get(elem);
      if (guardado && !guardado.medido) return guardado;
    }
    var r = procurar(elem, medir);
    r.medido = !!medir;
    if (!medir) cacheElem.set(elem, r);
    return r;
  }

  // ---------------------------------------------------------------
  // A aba «Pintar»

  var PALETA = [
    ['#0a0a0d', 'Preto azulado'], ['#1b1c22', 'Grafite'], ['#2e3140', 'Ardósia'], ['#4a4e63', 'Cinza'],
    ['#8b8c94', 'Prata'], ['#c9cad1', 'Névoa'], ['#f6f6f8', 'Quase branco'], ['#ffffff', 'Branco'],
    ['#3aa4ff', 'Azul'], ['#b06bff', 'Violeta'], ['#ffb43e', 'Âmbar'], ['#31d17f', 'Verde']
  ];

  function painelPintar() {
    if (!escolhida) return el('p', 'aw-ed-l',
      'Carrega em qualquer parte da pré-visualização: digo-te o que a pinta e dás-lhe outra cor.');
    if (escolhida.grupo) return escolherEntre(escolhida);
    return paleta(escolhida);
  }

  // Um degradê pinta-se com mais cor do que uma: em vez de decidir por ele,
  // mostram-se as que a medição encontrou e a pessoa escolhe qual move.
  function escolherEntre(info) {
    var caixa = el('div');
    caixa.appendChild(el('p', 'aw-ed-l',
      info.prop.diz + ' pinta-se com ' + info.grupo.length + ' cores. Escolhe a que queres mudar:'));
    for (var i = 0; i < info.grupo.length; i++) {
      (function (tok) {
        var b = botão('aw-ed-op', null, 'Pintar ' + tok.l);
        b.appendChild(el('span', null, tok.l));
        var amostra = el('em');
        var c = valorNaRaiz(tok.v);
        if (c) amostra.style.background = c.hex;
        b.appendChild(amostra);
        b.addEventListener('click', function () {
          escolhida = { elem: info.elem, tok: tok, prop: info.prop,
            base: getComputedStyle(info.elem)[info.prop.p] };
          desenharAba();
        });
        caixa.appendChild(b);
      })(info.grupo[i]);
    }
    return caixa;
  }

  function paleta(info) {
    var caixa = el('div');
    var tok = info.tok;
    var actual = paraCor(info.base) || paraCor('#000000');
    var decomposto = C.decompor(tok.v);
    var alterada = C.valor(tok.v) !== C.corCompleta(tok, C.tema());

    var cor = el('input', 'aw-ed-cor-in');
    cor.type = 'color';
    cor.value = actual.hex;
    cor.id = 'aw-ed-cor-' + tok.v.replace(/[^a-z]/gi, '');
    cor.setAttribute('aria-label', 'Escolher a cor de ' + tok.l);
    var campo = el('input', 'aw-ed-txt');
    campo.type = 'text';
    campo.value = actual.hex;
    campo.setAttribute('aria-label', 'Código da cor de ' + tok.l);
    var fila = el('div', 'aw-ed-in');
    fila.appendChild(cor);
    fila.appendChild(campo);
    caixa.appendChild(fila);

    var alfa = null;
    if (!decomposto.opaca) {
      // As superfícies que a Solidez pode levantar têm deslize de transparência;
      // os textos e os acentos não têm canal alfa no motor, por isso não se-lhes
      // promete um.
      alfa = el('input', 'aw-ed-r');
      alfa.type = 'range';
      alfa.id = 'aw-ed-alfa';
      alfa.min = '0'; alfa.max = '1'; alfa.step = '0.05';
      alfa.value = String(decomposto.alfa);
      alfa.setAttribute('aria-label', 'Transparência de ' + tok.l);
    }
    var alfaValor = function () { return alfa ? Number(alfa.value) : 1; };

    // O «Repor esta cor» só se mostra quando o que está guardado já não é o de
    // fábrica; escreve-se aqui porque é o `escreve` que sabe quando passou a ser.
    var rep = botãoIcone('repor', 'Repor ' + tok.l + ' na cor de fábrica', 'aw-ed-ib');
    rep.style.display = alterada ? '' : 'none';
    rep.addEventListener('click', function () {
      C.repor(tok.v);
      cacheRaiz = null;
      cacheElem = null;
      escolhida = null;
      desenharAba();
    });

    var escreve = function (hex, al) {
      var c = paraCor(hex);
      if (!c) return false;
      cor.value = c.hex;
      campo.value = c.hex;
      C.definirCor(tok.v, c.hex, al == null ? alfaValor() : al);
      cacheRaiz = null;
      cacheElem = null;
      rep.style.display = C.valor(tok.v) === C.corCompleta(tok, C.tema()) ? 'none' : '';
      return true;
    };

    cor.addEventListener('input', function () { escreve(cor.value); });
    campo.addEventListener('change', function () {
      if (!escreve(campo.value)) campo.value = cor.value;
    });

    var grelha = el('div', 'aw-ed-cor');
    var marcar = function (hex) {
      var sws = grelha.querySelectorAll('[aria-pressed]');
      for (var k = 0; k < sws.length; k++) {
        sws[k].setAttribute('aria-pressed', igual(paraCor(sws[k].getAttribute('data-cor')), paraCor(hex)) ? 'true' : 'false');
      }
    };
    for (var i = 0; i < PALETA.length; i++) {
      (function (sw) {
        var b = botão('aw-ed-sw', null, sw[1] + ' (' + sw[0] + ')');
        C.ligarDica(b, sw[1] + ' · ' + sw[0]);
        b.style.background = sw[0];
        b.setAttribute('data-cor', sw[0]);
        b.setAttribute('aria-pressed', 'false');
        b.addEventListener('click', function () { escreve(sw[0]); marcar(sw[0]); });
        grelha.appendChild(b);
      })(PALETA[i]);
    }
    marcar(actual.hex);
    caixa.appendChild(el('p', 'aw-ed-l', 'uma cor da palete, ou o seletor e o código em cima'));
    caixa.appendChild(grelha);

    if (alfa) {
      var saída = el('output', null, Math.round(Number(alfa.value) * 100) + '%');
      saída.id = 'aw-ed-alfa-saida';
      alfa.addEventListener('input', function () { saída.textContent = Math.round(Number(alfa.value) * 100) + '%'; });
      alfa.addEventListener('change', function () { escreve(cor.value, Number(alfa.value)); });
      caixa.appendChild(linha('Transparência de ' + tok.l, 'solidez', alfa, saída));
    }

    var blo = el('div', 'aw-ed-blo');
    blo.appendChild(rep);
    var outro = botãoIcone('pintar', 'Pintar outra parte — voltar a escolher ao ponteiro', 'aw-ed-ib');
    outro.addEventListener('click', function () { escolhida = null; desenharAba(); });
    blo.appendChild(outro);
    caixa.appendChild(blo);

    caixa.appendChild(el('p', 'aw-ed-nota',
      'A cor é só deste tema (' + (C.tema() === 'light' ? 'claro' : 'escuro') +
      '); o outro fica com as cores dele.'));
    return caixa;
  }

  // ---------------------------------------------------------------
  // A aba «Letra»

  function painelLetra() {
    var tok = porVar('--font');
    var caixa = el('div', 'aw-ed-letra');
    var actual = C.valor('--font');
    for (var i = 0; i < tok.opts.length; i++) {
      (function (op) {
        var b = botão('aw-ed-op', null, 'Pôr o tipo de letra ' + op[1]);
        b.appendChild(el('span', null, op[1]));
        b.appendChild(el('em', null, 'Aa'));
        b.style.fontFamily = op[0];
        b.setAttribute('aria-pressed', op[0] === actual ? 'true' : 'false');
        b.addEventListener('click', function () {
          C.definir('--font', op[0]);
          var marcados = caixa.querySelectorAll('[aria-pressed]');
          for (var k = 0; k < marcados.length; k++) marcados[k].setAttribute('aria-pressed', 'false');
          b.setAttribute('aria-pressed', 'true');
        });
        caixa.appendChild(b);
      })(tok.opts[i]);
    }
    caixa.appendChild(el('p', 'aw-ed-nota', 'É a letra de todo o interface, aqui e em todas as páginas.'));
    return caixa;
  }

  // ---------------------------------------------------------------
  // A aba «Partilha»
  //
  // A aplicação tem três aparelhos — computador, tablet e telemóvel — mas o
  // aparelho escolhe-se na barra de cima da pré-visualização, ao lado do selector
  // de página: é uma escolha de que página se está a ver, não uma ferramenta de
  // edição. Aqui decide-se outra coisa: que famílias guardam um ramo por modo e
  // quais passam para os outros dois. Uma posição desenhada num ecrã largo
  // desforma-se num ecrã pequeno, por isso quem usa escolhe. As cores, as imagens
  // e a letra não têm interruptor: são a mesma identidade em qualquer aparelho.

  function subPartilha() {
    return C.modoEscolhido()
      ? 'A editar o modo ' + C.modo(C.modoAtual()).l
      : 'A editar o modo ' + C.modo(C.modoAtual()).l + ', pela janela';
  }

  function painelPartilha() {
    var caixa = el('div', 'aw-ed-partilha');
    var escolhido = C.modoEscolhido(), i;

    caixa.appendChild(el('p', 'aw-ed-nota', escolhido
      ? 'Estás a editar o modo ' + C.modo(C.modoAtual()).l + ', escolhido na barra de cima da ' +
        'pré-visualização: fica assim em todas as páginas, seja qual for a largura da janela.'
      : 'Estás a editar o modo ' + C.modo(C.modoAtual()).l + ': em «Automático» é a largura da ' +
        'janela das Definições que decide. O aparelho escolhe-se na barra de cima da ' +
        'pré-visualização.'));

    caixa.appendChild(el('p', 'aw-ed-título', 'O que passa de um modo para o outro'));
    for (i = 0; i < C.FAMÍLIAS.length; i++) caixa.appendChild(filaFamília(C.FAMÍLIAS[i]));

    caixa.appendChild(el('p', 'aw-ed-nota',
      'Quando separas uma família, o computador fica com o que já tinha — foi lá que tudo foi feito — ' +
      'e o tablet e o telemóvel começam de fábrica: uma posição de ecrã largo não cabe num ecrã pequeno. ' +
      'Quando a voltas a partilhar, o que cada modo tinha continua guardado e volta a aplicar-se se a ' +
      'separares outra vez. As cores, as imagens e o tipo de letra passam sempre para os três modos.'));
    return caixa;
  }

  function filaFamília(f) {
    var bloco = el('div', 'aw-ed-fam');
    var t = el('div', 'aw-ed-fam-t');
    var ic = C.icone(f.i);
    if (ic) { ic.setAttribute('aria-hidden', 'true'); t.appendChild(ic); }
    t.appendChild(el('b', null, f.l));
    C.ligarDica(t, f.d);
    bloco.appendChild(t);

    var seg = el('div', 'aw-ed-seg');
    var separado = C.famíliaPorModo(f.id);
    var opções = [
      [false, 'partilhar', 'Partilhado',
        'Partilhar «' + f.l + '» pelos três modos: a mesma escolha no computador, no tablet e no telemóvel.'],
      [true, 'modos', 'Por modo',
        'Separar «' + f.l + '» por modo: cada aparelho guarda a sua.']
    ];
    for (var i = 0; i < opções.length; i++) {
      (function (op) {
        var b = botão(null, null, op[3]);
        var ico = C.icone(op[1]);
        if (ico) { ico.setAttribute('aria-hidden', 'true'); b.appendChild(ico); }
        b.appendChild(el('span', null, op[2]));
        b.setAttribute('aria-pressed', separado === op[0] ? 'true' : 'false');
        C.ligarDica(b, op[3]);
        b.addEventListener('click', function () { C.porFamíliaModo(f.id, op[0]); });
        seg.appendChild(b);
      })(opções[i]);
    }
    bloco.appendChild(seg);
    bloco.appendChild(el('p', 'aw-ed-nota', f.d));
    return bloco;
  }

  // ---------------------------------------------------------------
  // A aba «Medidas»

  var MEDIDAS = ['--aw-zoom', '--aw-solidez', '--r', '--r-lg', '--content', '--tap'];
  // Cada medida tem um icone em vez de legenda escrita. O nome completo fica no
  // `aria-label` do deslize e na medalha.
  var ICONE_MEDIDA = {
    '--aw-zoom': 'escala', '--aw-solidez': 'solidez', '--r': 'cantos',
    '--r-lg': 'cantos-grandes', '--content': 'largura', '--tap': 'toque'
  };
  var notaMedidas = null;

  function dizDaPega(serve) {
    return serve
      ? 'A largura das linhas tem também uma pega na margem direita da coluna: puxa-a.'
      : 'A largura máxima das linhas não se vê nesta pré-visualização: as linhas cabem todas ' +
        'antes do teto, por isso a pega só aparece quando ele está a limitar a coluna.';
  }

  function painelMedidas() {
    var caixa = el('div');
    for (var i = 0; i < MEDIDAS.length; i++) {
      var tok = porVar(MEDIDAS[i]);
      if (tok) caixa.appendChild(filaMedida(tok));
    }
    notaMedidas = el('p', 'aw-ed-nota', dizDaPega(pegaServe()));
    caixa.appendChild(notaMedidas);
    return caixa;
  }

  // O valor de uma medida escreve-se na folha sem unidade (o CSS dela acrescenta-
  // a); o que se mostra ao utilizador é percentagem ou píxeis, conforme a peça.
  function mostraMedida(tok, val) {
    return tok.pct ? Math.round(val * 100) + '%' : val + (tok.u || '');
  }

  function filaMedida(tok) {
    var actual = Number(C.valor(tok.v));
    var r = el('input', 'aw-ed-r');
    r.type = 'range';
    r.id = 'aw-ed-m-' + tok.v.replace(/[^a-z]/gi, '');
    r.min = String(tok.min); r.max = String(tok.max); r.step = String(tok.step);
    r.value = String(actual);
    var saída = el('output', null, mostraMedida(tok, actual));
    var rep = botãoIcone('repor', 'Repor ' + tok.l.toLowerCase() + ' no valor de fábrica', 'aw-ed-ib');
    rep.style.display = actual === Number(tok.d) ? 'none' : '';
    filas[tok.v] = { r: r, saída: saída, rep: rep, tok: tok };
    var pôr = function (val) {
      r.value = String(val);
      saída.textContent = mostraMedida(tok, val);
      rep.style.display = val === Number(tok.d) ? 'none' : '';
    };
    filas[tok.v].pôr = pôr;
    r.addEventListener('input', function () {
      var val = Number(r.value);
      pôr(val);
      C.definir(tok.v, val);
      posicionarPega();
    });
    rep.addEventListener('click', function () {
      C.repor(tok.v);
      pôr(Number(tok.d));
      posicionarPega();
    });
    return linha(tok.l, ICONE_MEDIDA[tok.v] || 'medidas', r, saída, rep);
  }

  // ---------------------------------------------------------------
  // A aba «Imagens»
  //
  // O seletor de ficheiros vive aqui e não no painel por um motivo medido: a
  // pré-visualização é uma página da mesma origem, por isso o `input[type=file]`
  // dela abre a janela do sistema normalmente — o que não acontece é *outro*
  // documento abrir a janela por este. Quem tem de estar ao lado da imagem é o
  // documento que a aplica.

  var ROTA_PESQUISA = '/.netlify/functions/search';

  // Antes de aplicar, carrega-se a imagem a sério: um link para a página onde a
  // imagem está não é o ficheiro, e sem este teste o ecrã ficava preto sem
  // explicação.
  function carregarImagem(u) {
    return new Promise(function (resolver) {
      var im = new Image();
      var feito = false;
      var t = setTimeout(function () { acabar({ ok: false, demora: true }); }, 15000);
      function acabar(r) { if (feito) return; feito = true; clearTimeout(t); resolver(r); }
      im.onload = function () { acabar({ ok: true, w: im.naturalWidth, h: im.naturalHeight }); };
      im.onerror = function () { acabar({ ok: false }); };
      im.src = u;
    });
  }

  function imagensDaNet(termo) {
    var p = new URLSearchParams();
    p.set('query', termo);
    p.set('start', '0');
    p.set('tab', 'images');
    p.set('lean', '1');
    return fetch(ROTA_PESQUISA + '?' + p.toString()).then(function (r) {
      if (!r.ok) throw new Error('Erro ' + r.status + ' a contactar a pesquisa.');
      return r.json();
    });
  }

  function painelImagens() {
    var caixa = el('div');
    var imgs = C.TOKENS.filter(function (t) { return t.t === 'imagem'; });
    for (var i = 0; i < imgs.length; i++) caixa.appendChild(filaImagem(imgs[i]));
    caixa.appendChild(el('p', 'aw-ed-nota',
      'A imagem de fundo fica por cima da cor de fundo. Se o texto começar a misturar-se com a foto, ' +
      'sobe «Solidez das superfícies» em Medidas. As páginas externas abrem no ' +
      'separador atual e mantêm as cores delas.'));
    return caixa;
  }

  var ICONE_IMAGEM = { '--bg-img': 'imagens', 'logotipo': 'marca' };

  function filaImagem(tok) {
    var bloco = el('div', 'aw-ed-img');
    var título = el('p', 'aw-ed-título');
    var ic = C.icone(ICONE_IMAGEM[tok.v] || 'imagens');
    if (ic) { ic.setAttribute('aria-hidden', 'true'); título.appendChild(ic); }
    título.appendChild(document.createTextNode(tok.l));
    bloco.appendChild(título);

    var linha1 = el('div', 'aw-ed-img-l');
    var campo = el('input', 'aw-ed-txt');
    campo.type = 'text';
    campo.placeholder = 'endereço do ficheiro: https://…/imagem.jpg';
    campo.value = C.valor(tok.v) || '';
    campo.setAttribute('aria-label', 'Endereço do ficheiro para ' + tok.l);
    var por = botãoIcone('aplicar', 'Verificar se carrega e pôr como ' + tok.l.toLowerCase(), 'aw-ed-ib');
    var tirar = botãoIcone('remover', 'Tirar a imagem escolhida', 'aw-ed-ib');

    // Um ficheiro do disco lê-se com FileReader e passa a `data:` URI — o mesmo
    // formato que urlSegura() já aceita. Não sai a lado nenhum: fica guardado
    // nesta página, em localStorage.
    var escolher = el('label', 'aw-ed-ib aw-ed-escolher');
    var icd = C.icone('disco');
    if (icd) { icd.setAttribute('aria-hidden', 'true'); escolher.appendChild(icd); }
    escolher.setAttribute('aria-label', 'Escolher um ficheiro de imagem do disco para ' + tok.l);
    C.ligarDica(escolher, 'Escolher um ficheiro de imagem do disco para ' + tok.l);
    var ficheiro = el('input');
    ficheiro.type = 'file';
    ficheiro.accept = 'image/*';
    ficheiro.className = 'aw-ed-ficheiro';
    ficheiro.setAttribute('aria-label', 'Escolher um ficheiro de imagem para ' + tok.l);
    escolher.appendChild(ficheiro);

    var net = botãoIcone('globo', 'Procurar imagens na net e tocar na que queres', 'aw-ed-ib');
    linha1.appendChild(campo);
    linha1.appendChild(por);
    linha1.appendChild(escolher);
    linha1.appendChild(net);
    linha1.appendChild(tirar);
    bloco.appendChild(linha1);

    var aviso = el('p', 'aw-ed-aviso');
    aviso.hidden = true;
    var mini = el('img', 'aw-ed-miniatura');
    mini.alt = '';
    mini.hidden = true;
    var fichaImg = el('p', 'aw-ed-nota');
    fichaImg.hidden = true;
    bloco.appendChild(aviso);
    bloco.appendChild(mini);
    bloco.appendChild(fichaImg);

    // A grelha da procura só se abre quando é pedida: imagens de fora em cada
    // linha, à partida, seria tudo em cima de uma vez.
    var caixa = el('div', 'aw-ed-net');
    caixa.hidden = true;
    var termo = el('input', 'aw-ed-txt');
    termo.type = 'text';
    termo.placeholder = 'descreve a imagem que queres (ex.: jungkook arirang)';
    termo.setAttribute('aria-label', 'Descrição da imagem a procurar para ' + tok.l);
    var ir = botãoIcone('lupa', 'Procurar imagens com este termo', 'aw-ed-ib');
    var linhaIr = el('div', 'aw-ed-img-l');
    linhaIr.appendChild(termo);
    linhaIr.appendChild(ir);
    var estado = el('p', 'aw-ed-nota');
    var grelha = el('div', 'aw-ed-grelha');
    caixa.appendChild(linhaIr);
    caixa.appendChild(estado);
    caixa.appendChild(grelha);
    bloco.appendChild(caixa);

    function dizer(t) { aviso.hidden = !t; aviso.textContent = t || ''; }

    // O que está posto, mostrado com o que se mede: a miniatura é a imagem de
    // verdade e o tamanho vem dos bytes reais ou da imagem carregada.
    function fichaDe(u, w, h) {
      var partes = [];
      if (u.indexOf('data:') === 0) {
        var bytes = 0;
        try { bytes = atob(u.slice(u.indexOf(',') + 1)).length; } catch (e) {}
        partes.push('imagem do disco, guardada nesta página');
        if (bytes) partes.push(bytes < 1024 ? bytes + ' B' : Math.round(bytes / 1024) + ' KB');
      } else {
        partes.push(u);
      }
      if (w) partes.push(w + '×' + h + ' px');
      return partes.join(' · ');
    }

    function mostrarMostra() {
      var atual = C.valor(tok.v);
      if (!atual) {
        mini.hidden = true;
        fichaImg.hidden = true;
        mini.removeAttribute('src');
        return;
      }
      fichaImg.textContent = fichaDe(atual, 0, 0);
      fichaImg.hidden = false;
      mini.src = atual;
      mini.hidden = false;
    }

    mini.addEventListener('load', function () {
      var atual = C.valor(tok.v);
      if (!atual) return;
      fichaImg.textContent = fichaDe(atual, mini.naturalWidth, mini.naturalHeight);
    });
    mini.addEventListener('error', function () {
      fichaImg.textContent = 'não deu para carregar esta imagem';
    });

    function guardou(u) {
      if (C.definir(tok.v, u) !== false) return true;
      dizer('O browser não guardou esta imagem — o armazenamento desta página está cheio.');
      mostrarMostra();
      return false;
    }

    function aplicar(u, falha) {
      dizer('a verificar se carrega…');
      carregarImagem(u).then(function (r) {
        dizer('');
        if (!r.ok) {
          dizer(falha || 'Esse endereço não carregou como imagem'
            + (r.demora ? ' e o site não respondeu a tempo.' : '.')
            + ' Se copiaste o link da página, usa em vez dele o endereço do ficheiro '
            + '(botão direito sobre a imagem → Copiar endereço da imagem), ou procura-a '
            + 'no botão «Procurar na net».');
          mostrarMostra();
          return;
        }
        campo.value = u;
        estado.textContent = '';
        if (guardou(u)) mostrarMostra();
      });
    }

    por.addEventListener('click', function () {
      var limpa = C.urlSegura(campo.value);
      if (limpa === null) { dizer('Não dá para usar esse endereço: só links http(s) ou uma imagem em base64.'); return; }
      if (!limpa) { dizer('Escreve primeiro o endereço da imagem.'); return; }
      aplicar(limpa);
    });

    tirar.addEventListener('click', function () {
      campo.value = '';
      dizer('');
      C.definir(tok.v, '');
      mostrarMostra();
    });

    ficheiro.addEventListener('change', function () {
      var fl = ficheiro.files && ficheiro.files[0];
      ficheiro.value = '';
      if (!fl) return;
      if (!/^image\//i.test(fl.type || '')) { dizer('Escolhe um ficheiro de imagem.'); return; }
      var fr = new FileReader();
      fr.onload = function () {
        var limpa = C.urlSegura(String(fr.result));
        if (limpa === null) { dizer('Não deu para ler esse ficheiro como imagem.'); return; }
        if (!guardou(limpa)) return;
        dizer('');
        campo.value = '';
        mostrarMostra();
      };
      fr.onerror = function () { dizer('Não deu para ler esse ficheiro.'); };
      fr.readAsDataURL(fl);
    });

    net.addEventListener('click', function () {
      caixa.hidden = !caixa.hidden;
      if (!caixa.hidden) termo.focus();
    });

    function pintaResultado(r) {
      var b = botão('aw-ed-res', null, null);
      var im = el('img');
      im.alt = '';
      im.loading = 'lazy';
      im.src = r.thumbnail || r.image_url;
      im.addEventListener('error', function () { b.hidden = true; });
      // O título vem cheio de texto de rede social e por vezes com links dentro
      // — nas medalhas usa-se o domínio. As dimensões verdadeiras leem-se na
      // imagem que carregar, não no que a pesquisa anunciou.
      var legenda = r.width && r.height ? r.width + '×' + r.height + ' px' : (r.domain || 'imagem');
      b.appendChild(im);
      b.appendChild(el('span', 'aw-ed-res-t', legenda));
      b.title = (r.title || '') + '\n' + r.image_url;
      b.setAttribute('aria-label', 'Pôr esta imagem como ' + tok.l.toLowerCase() + ': ' + legenda);
      b.addEventListener('click', function () {
        estado.textContent = 'a verificar «' + (r.title || r.image_url) + '»…';
        aplicar(r.image_url, 'Esta imagem não carregou a partir daqui — o site de origem não deixa usar a imagem noutra página, ou entretanto mudou de endereço.');
      });
      grelha.appendChild(b);
    }

    function procurar() {
      var t = termo.value.trim();
      grelha.textContent = '';
      if (!t) { estado.textContent = 'Escreve o que procurar.'; return; }
      estado.textContent = 'a procurar «' + t + '»…';
      ir.disabled = true;
      imagensDaNet(t).then(function (d) {
        ir.disabled = false;
        var rs = (d && d.results) || [];
        if (!rs.length) { estado.textContent = 'A pesquisa não devolveu imagens.'; return; }
        estado.textContent = rs.length + ' imagens — toca na que queres pôr.';
        for (var i = 0; i < rs.length && i < 24; i++) pintaResultado(rs[i]);
      }).catch(function (e) {
        ir.disabled = false;
        estado.textContent = 'Não deu para procurar: ' + String((e && e.message) || e);
      });
    }

    ir.addEventListener('click', procurar);
    termo.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); procurar(); }
    });

    mostrarMostra();
    return bloco;
  }

  // ---------------------------------------------------------------
  // A pega da largura das linhas

  function coluna() {
    return document.querySelector('.aw-body') || document.querySelector('.g-body');
  }

  function larguraDeColuna() {
    var col = coluna();
    if (!col) return 0;
    return col.getBoundingClientRect().width / C.escala();
  }

  // A pega só serve quando o teto está mesmo a cortar a coluna: se a
  // pré-visualização for mais estreita que o valor, puxar não muda nada e a
  // pega seria um convite para um gesto que não responde.
  function pegaServe() {
    var col = coluna();
    if (!col || aba !== 'medidas') return false;
    var teto = Number(C.valor('--content'));
    return Math.abs(larguraDeColuna() - teto) <= 2 && larguraDeColuna() > 120;
  }

  function posicionarPega() {
    if (notaMedidas && aba === 'medidas') notaMedidas.textContent = dizDaPega(pegaServe());
    if (!pega) return;
    if (aba !== 'medidas' || !pegaServe()) { pega.setAttribute('data-v', '0'); return; }
    var r = coluna().getBoundingClientRect(), z = C.escala();
    pega.setAttribute('data-v', '1');
    pega.style.left = r.right / z + 'px';
    pega.style.top = r.top / z + 'px';
    pega.style.height = Math.max(40, Math.min(r.height / z, 420)) + 'px';
  }

  function ligarPega() {
    var arrasto = null;
    pega.addEventListener('pointerdown', function (e) {
      if (aba !== 'medidas') return;
      e.preventDefault();
      e.stopPropagation();
      arrasto = { x: e.clientX, base: Number(C.valor('--content')), z: C.escala() };
      try { pega.setPointerCapture(e.pointerId); } catch (err) {}
      raiz.classList.add('aw-ed-arrasto');
    });
    pega.addEventListener('pointermove', function (e) {
      if (!arrasto) return;
      var tok = porVar('--content');
      var val = arrasto.base + (e.clientX - arrasto.x) / arrasto.z;
      val = Math.round(val / tok.step) * tok.step;
      val = Math.max(tok.min, Math.min(tok.max, val));
      if (val === Number(C.valor('--content'))) return;
      C.definir('--content', val);
      var fila = filas['--content'];
      if (fila) fila.pôr(val);
      posicionarPega();
    });
    var soltar = function () {
      arrasto = null;
      raiz.classList.remove('aw-ed-arrasto');
    };
    pega.addEventListener('pointerup', soltar);
    pega.addEventListener('pointercancel', soltar);
  }

  // ---------------------------------------------------------------
  // Seguir o ponteiro e carregar numa superfície

  function éEditor(nó) {
    while (nó && nó !== document.body) {
      if (nó.nodeType === 1 && nó.classList &&
        (nó.classList.contains('aw-ed') || nó.classList.contains('aw-ed-p') ||
          nó.classList.contains('aw-ed-c') || nó.classList.contains('aw-ed-pega') ||
          nó.classList.contains('aw-ed-lv'))) return true;
      nó = nó.parentNode;
    }
    return false;
  }

  function seguir(e) {
    if (!modo) return;
    if (apanhar) { seguirLivre(e, ' · carrega para meter neste campo'); return; }
    if (aba === 'pintar' && !escolhida) { seguirPintar(e); return; }
    if (aba === 'livre') { seguirLivre(e, ' · carrega para escolher e arrastar'); return; }
  }

  function seguirPintar(e) {
    var elem = e.target;
    if (éEditor(elem)) { esconderMarco(); return; }
    var r = elem.getBoundingClientRect();
    if (!r.width && !r.height) { esconderMarco(); return; }
    // As caixas que se medem são visuais e o `zoom` da página multiplica tudo o
    // que se vê; as posições que se escrevem na folha de estilos são anteriores ao
    // zoom. Sem esta divisão, o marco e a ficha ficavam ao lado do que apontam
    // sempre que a escala não é 100%.
    var z = C.escala() || 1;
    var esq = r.left / z, topo = r.top / z, largo = window.innerWidth / z;
    marco.style.left = esq + 'px';
    marco.style.top = topo + 'px';
    marco.style.width = r.width / z + 'px';
    marco.style.height = r.height / z + 'px';
    marco.setAttribute('data-v', '1');
    var s = resultado(elem, false);
    ficha.textContent = textoDaFicha(s);
    ficha.style.left = Math.max(4, Math.min(esq, largo - 190)) + 'px';
    ficha.style.top = (topo > 28 ? topo - 24 : r.bottom / z + 4) + 'px';
    ficha.setAttribute('data-v', '1');
  }

  // O que se pode afirmar sem medir: com uma cor só há um dono; com várias
  // hipóteses diz-se quais são, em vez de se escolher uma ao calhas.
  function textoDaFicha(s) {
    if (s.tok) return s.tok.l + ' · ' + s.prop.diz;
    if (s.grupo) return s.prop.diz + ': ' + s.grupo.map(function (t) { return t.l; }).join(' · ');
    if (s.possíveis) return 'pode ser: ' + s.possíveis.map(function (t) { return t.l; }).join(' · ');
    if (s.gradiente) return s.gradiente.diz + ' · carrega para ver as cores que lá entram';
    // Sem medição, «nada bate» ainda pode ser uma cor calculada: dizemos que há
    // que carregar, em vez de afirmar que não há cor nenhuma aqui.
    if (s.vazio && !s.medido) return 'carrega para medir o que pinta isto';
    return 'nada aqui tem cor do interface';
  }

  function esconderMarco() {
    if (!marco) return;
    marco.setAttribute('data-v', '0');
    ficha.setAttribute('data-v', '0');
    if (alvoMarcado) { alvoMarcado.removeAttribute('data-aw-livre-alvo'); alvoMarcado = null; }
  }

  function carregar(e) {
    if (éEditor(e.target)) return;
    // Enquanto se pinta, nada do que se carrega navega nem abre menu: o ponteiro
    // serve só para escolher a superfície.
    e.preventDefault();
    e.stopPropagation();
    var s = resultado(e.target, true);
    esconderMarco();
    if (!s.tok && !s.grupo) {
      ficha.textContent = textoDaFicha(s);
      var z = C.escala() || 1;
      ficha.style.left = Math.max(4, Math.min(e.clientX / z, window.innerWidth / z - 260)) + 'px';
      ficha.style.top = (e.clientY / z + 14) + 'px';
      ficha.setAttribute('data-v', '1');
      window.setTimeout(esconderMarco, 2600);
      return;
    }
    escolhida = { elem: e.target, tok: s.tok, grupo: s.grupo, prop: s.prop,
      base: s.tok ? getComputedStyle(e.target)[s.prop.p] : null };
    desenharAba();
  }

  // ---------------------------------------------------------------
  // O cartão de uma peça

  function abrirCartão(id) {
    var tok = C.peca(id);
    if (!tok) return;
    // Reabrir a mesma peça — é o que faz um estado que veio de fora — não pode
    // arrancar o cartão do sítio onde a pessoa o deixou.
    var jáAberto = peçaAberta === id && cartão.getAttribute('data-aberto') === '1';
    peçaAberta = id;
    // O click chega aqui antes de chegar ao aw-layout, porque este documento o
    // intercepta à entrada: é daqui que a peça fica marcada com o contorno que
    // é dele.
    if (window.AwLayout) window.AwLayout.selecionar(id);
    cartãoCorpo.textContent = '';
    cartão.setAttribute('data-aberto', '1');
    cartãoTítulo.textContent = tok.l;
    cartãoBorda.textContent = C.BORDA_L[C.layout().borda[id]];

    cartãoCorpo.appendChild(el('p', 'aw-ed-l',
      'Arrasta esta peça para outra borda, ou para outro lugar da fila.'));

    if (tok.s) {
      cartãoCorpo.appendChild(el('p', 'aw-ed-l', 'Nome'));
      var campo = el('input', 'aw-ed-txt');
      campo.type = 'text';
      campo.maxLength = 22;
      campo.value = C.layout().rotulo[id] || '';
      campo.placeholder = 'nome por baixo do ícone';
      campo.setAttribute('aria-label', 'Rótulo de ' + tok.l);
      var aviso = el('p', 'aw-ed-l');
      campo.addEventListener('input', function () {
        var limpo = C.textoLimpo(campo.value, 22);
        C.porPeca(id, 'rotulo', limpo);
        aviso.textContent = limpo === campo.value.trim()
          ? '' : 'guardado como: ' + (limpo || 'o nome de fábrica');
      });
      cartãoCorpo.appendChild(campo);
      cartãoCorpo.appendChild(aviso);

      var grelha = el('div', 'aw-ed-simbolos');
      var actual = C.layout().simbolo[id];
      for (var i = 0; i < C.SIMBOLOS.length; i++) {
        (function (def) {
          var b = botãoIcone(def.id, 'Símbolo ' + def.l, 'aw-ed-s');
          b.setAttribute('aria-pressed', actual && actual.id === def.id ? 'true' : 'false');
          b.addEventListener('click', function () {
            C.porPeca(id, 'simbolo', def.id);
            var marcados = grelha.querySelectorAll('[aria-pressed]');
            for (var k = 0; k < marcados.length; k++) marcados[k].setAttribute('aria-pressed', 'false');
            b.setAttribute('aria-pressed', 'true');
          });
          grelha.appendChild(b);
        })(C.SIMBOLOS[i]);
      }
      cartãoCorpo.appendChild(el('p', 'aw-ed-l', 'Símbolo'));
      cartãoCorpo.appendChild(grelha);
    } else if (id === 'logotipo') {
      cartãoCorpo.appendChild(el('p', 'aw-ed-nota',
        'A imagem do logótipo troca-se na aba «Imagens», onde o endereço é verificado antes de ficar guardado.'));
    } else {
      cartãoCorpo.appendChild(el('p', 'aw-ed-nota',
        'Esta peça só tem lugar para mudar: não tem nome nem símbolo, porque não é feita de ícone e texto.'));
    }

    var rep = botãoIcone('repor', 'Repor a peça: nome, símbolo e borda de fábrica', 'aw-ed-ib');
    rep.addEventListener('click', function () {
      C.reporPeca(id);
      fecharCartão();
    });
    var blo = el('div', 'aw-ed-blo');
    blo.appendChild(rep);
    cartãoCorpo.appendChild(blo);
    if (jáAberto) pôrGeometria(); else centrar(caixasPorChave.cartão);
  }

  function fecharCartão() {
    peçaAberta = null;
    if (window.AwLayout) window.AwLayout.selecionar(null);
    if (!cartão) return;
    cartão.setAttribute('data-aberto', '0');
    cartãoCorpo.textContent = '';
  }

  // O cartão não se cola à peça: abre no meio da janela de personalização, como
  // os outros popups, e fica preso lá dentro. Colado a uma peça do topo ou do
  // fundo, numa pré-visualização estreita ou com a escala em 150%, metade dele
  // caía fora do ecrã e não havia maneira de o agarrar.

  // ---------------------------------------------------------------
  // Livre: levar qualquer elemento para outro sítio
  //
  // O gesto é o do Figma, mas o que se agarra é a página real: um clique escolhe
  // o elemento e arrastá-lo desloca-o; as alças do contorno esticam-no; os quatro
  // números fazem o mesmo para quem prefere escrever. Nada disto desenha uma
  // cópia nem inventa uma maqueta — escreve-se no aw-livre, que guarda por página
  // e volta a aplicar quando a página abre, aqui dentro ou numa separação a sério.

  function temLivre() { return !!window.AwLivre; }

  // O aw-livre fica calado enquanto um gesto nosso está no ar, para não voltar a
  // aplicar por baixo do que a pessoa está a arrastar. O estado é nosso e não
  // dele: chamar `suspender(false)` duas vezes seguidas reaplicaria tudo outra
  // vez sem razão, e isto acontece a cada desenho do painel.
  var livreSuspenso = false;

  function suspenderLivre(v) {
    if (!temLivre() || livreSuspenso === !!v) return;
    livreSuspenso = !!v;
    AwLivre.suspender(livreSuspenso);
  }

  function éCampo(nó) {
    if (!nó || nó.nodeType !== 1) return false;
    var t = String(nó.tagName).toLowerCase();
    return t === 'input' || t === 'textarea' || t === 'select' || t === 'button' ||
      nó.isContentEditable === true;
  }

  function éAlçaLivre(nó) {
    return !!(nó && nó.nodeType === 1 && nó.classList && nó.classList.contains('aw-ed-lvp'));
  }

  // O nome que a ficha mostra é o que o elemento é de verdade — etiqueta, id, as
  // duas primeiras classes e o começo do texto — e não um número de sessão, que
  // não significa nada para quem está a olhar para a página.
  function nomeDoElemento(nó) {
    if (!nó || nó.nodeType !== 1) return '';
    var t = String(nó.tagName).toLowerCase();
    var id = nó.id ? '#' + nó.id : '';
    var cl = nó.classList && nó.classList.length
      ? '.' + Array.prototype.slice.call(nó.classList, 0, 2).join('.') : '';
    var txt = C.textoLimpo(String(nó.textContent || '').replace(/\s+/g, ' ').trim(), 34);
    return t + id + cl + (txt ? ' · «' + txt + '»' : '');
  }

  function geoTexto(e) {
    var s = (e.x >= 0 ? '+' : '') + e.x + ' ' + (e.y >= 0 ? '+' : '') + e.y;
    if (e.w || e.h) s += ' · ' + (e.w || 'auto') + '×' + (e.h || 'auto');
    return s;
  }

  function escolherLivre(nó) {
    if (!nó || nó.nodeType !== 1) return;
    if (livreAlvo === nó) return;
    livreAlvo = nó;
    livreGeo = temLivre() ? AwLivre.geometria(nó) : { x: 0, y: 0, w: 0, h: 0 };
    desenharAba();
  }

  function soltarLivreAlvo() {
    if (arrastoLivre) return;
    // Sair da aba devolve o motor ao normal: um aw-livre suspenso para sempre
    // deixava de aplicar o que está guardado, e nada mais se via na página.
    suspenderLivre(false);
    livreAlvo = null;
    livreGeo = null;
    camposLivre = {};
    listaLivreNó = null;
    listaApagadosNó = null;
    botãoAutoLivre = null;
    notaLivreNó = null;
    if (livreOverlay) livreOverlay.setAttribute('data-v', '0');
  }

  function posicionarLivre() {
    if (!livreOverlay) return;
    if (!modo || aba !== 'livre' || !livreAlvo || !livreAlvo.isConnected) {
      livreOverlay.setAttribute('data-v', '0');
      return;
    }
    var r = recorte(livreAlvo, C.escala() || 1);
    livreOverlay.style.left = r.x + 'px';
    livreOverlay.style.top = r.y + 'px';
    livreOverlay.style.width = r.w + 'px';
    livreOverlay.style.height = r.h + 'px';
    livreOverlay.setAttribute('data-v', '1');
    if (!livreGeo) return;
    pôrCampo('x', Math.round(livreGeo.x));
    pôrCampo('y', Math.round(livreGeo.y));
    pôrCampo('w', Math.round(livreGeo.w));
    pôrCampo('h', Math.round(livreGeo.h));
  }

  // O campo com o foco é da pessoa: escrever-lhe por baixo enquanto ela digita
  // era partir o gesto ao meio.
  function pôrCampo(letra, v) {
    var c = camposLivre[letra];
    if (c && document.activeElement !== c) c.value = v;
  }

  // As medidas que já estão guardadas. Mover não as fixa: escrever uma largura
  // que a pessoa nunca pediu transformava um elemento fluido num elemento
  // congelado, e isso só deve acontecer quando ela puxa uma alça.
  function geoGuardada() {
    var g = temLivre() && livreAlvo ? AwLivre.de(livreAlvo) : null;
    return { w: g && Number(g.w) > 0 ? Number(g.w) : 0, h: g && Number(g.h) > 0 ? Number(g.h) : 0 };
  }

  function moverLivre(x, y, guardar) {
    if (!livreAlvo || !temLivre()) return;
    var m = geoGuardada();
    livreGeo.x = Math.round(x);
    livreGeo.y = Math.round(y);
    var geo = { x: livreGeo.x, y: livreGeo.y, w: m.w, h: m.h };
    AwLivre.provisório(livreAlvo, geo);
    posicionarLivre();
    if (guardar) gravarLivre(geo);
  }

  // `0` numa das medidas quer dizer «nesta não escrevas»: puxar a alça da largura
  // não pode congelar também a altura, que a pessoa não pediu.
  function esticarLivre(w, h, guardar) {
    if (!livreAlvo || !temLivre()) return;
    var m = geoGuardada();
    if (w > 0) livreGeo.w = Math.max(20, Math.round(w));
    if (h > 0) livreGeo.h = Math.max(20, Math.round(h));
    var geo = { x: livreGeo.x, y: livreGeo.y,
      w: w > 0 ? livreGeo.w : m.w, h: h > 0 ? livreGeo.h : m.h };
    AwLivre.provisório(livreAlvo, geo);
    posicionarLivre();
    if (guardar) gravarLivre(geo);
  }

  // O tamanho escrito pode não mandar: um `max-width` da página ou uma caixa
  // flexível limitam o elemento, e o que se mede é o que conta. Diz-se o limite
  // que se mediu em vez de fingir que o gesto funcionou.
  function notaTamanho() {
    if (!livreAlvo || !temLivre() || !livreAlvo.isConnected) return '';
    var m = geoGuardada();
    if (!m.w && !m.h) return '';
    var z = C.escala() || 1;
    var r = livreAlvo.getBoundingClientRect();
    var cs = window.getComputedStyle(livreAlvo);
    var partes = [];
    if (m.w && Math.abs(r.width / z - m.w) > 1) {
      partes.push('a largura fica em ' + Math.round(r.width / z) + 'px' +
        (cs.maxWidth !== 'none' ? ', limitada por max-width: ' + cs.maxWidth : ''));
    }
    if (m.h && Math.abs(r.height / z - m.h) > 1) {
      partes.push('a altura fica em ' + Math.round(r.height / z) + 'px' +
        (cs.maxHeight !== 'none' ? ', limitada por max-height: ' + cs.maxHeight : ''));
    }
    if (!partes.length) return '';
    return 'Escrevi o tamanho mas ' + partes.join(' e ') + '. É a página que manda neste elemento.';
  }

  // A razão pela qual o motor não deixa apagar o elemento escolhido, escrita para
  // se ler. Vazia quando não há nada a explicar.
  function notaRecusa() {
    if (!livreAlvo || !temLivre()) return '';
    var r = AwLivre.recusa(livreAlvo);
    return r ? 'Não apago este elemento: ' + r + '.' : '';
  }

  // Guardar é sempre a última coisa do gesto. Enquanto o ponteiro não solta, o
  // que está no ecrã é provisório e o aw-livre fica calado, para não voltar a
  // aplicar por baixo do que a pessoa está a arrastar.
  function gravarLivre(geo) {
    if (!livreAlvo || !temLivre()) return;
    AwLivre.gravar(AwLivre.selDe(livreAlvo), geo);
    suspenderLivre(false);
    livreGeo = AwLivre.geometria(livreAlvo);
    posicionarLivre();
    refrescarLivre();
  }

  function reporLivreAlvo() {
    if (!livreAlvo || !temLivre()) return;
    AwLivre.repor(AwLivre.selDe(livreAlvo));
    suspenderLivre(false);
    livreGeo = AwLivre.geometria(livreAlvo);
    posicionarLivre();
    refrescarLivre();
  }

  function reporTudoLivre() {
    if (!temLivre()) return;
    if (!window.confirm('Devolver ao sítio todos os elementos que moveste e apagaste nesta página?')) return;
    soltarLivreAlvo();
    AwLivre.reporTudo();
    suspenderLivre(false);
    desenharAba();
  }

  // Apagar é o gesto do Figma com o mesmo nome: o elemento some-se da página e
  // fica na lista dos apagados, de onde «Mostrar outra vez» o devolve. Não se tira
  // do DOM — a página tem scripts ligados ao que lá está — e por isso volta inteiro.
  function apagarLivreAlvo() {
    if (!livreAlvo || !temLivre()) return;
    var sel = AwLivre.selDe(livreAlvo);
    if (!sel) return;
    // O botão já vem desligado quando o motor recusa; isto é o caminho do teclado,
    // onde não há botão nenhum para desligar. A razão está na nota do painel.
    if (AwLivre.recusa(livreAlvo)) { refrescarLivre(); return; }
    // O motor tem de estar a ouvir para esconder agora: é o `onChange` da escrita
    // que reaplica tudo, e suspenso não reaplica nada.
    suspenderLivre(false);
    AwLivre.apagar(sel);
    // Já não há nada para arrastar nem esticar: o elemento não se vê.
    livreAlvo = null;
    livreGeo = null;
    camposLivre = {};
    botãoAutoLivre = null;
    notaLivreNó = null;
    if (livreOverlay) livreOverlay.setAttribute('data-v', '0');
    desenharAba();
  }

  function mostrarApagado(sel) {
    if (!temLivre()) return;
    suspenderLivre(false);
    AwLivre.mostrar(sel);
    refrescarLivre();
  }

  // ---------------------------------------------------------------------
  // O gesto: escolher e arrastar num só movimento

  function livrePointerDown(e) {
    if (!modo || aba !== 'livre' || apanhar || arrastoLivre || !temLivre()) return;
    if (e.button !== 0) return;
    var nó = e.target;
    if (!nó || nó.nodeType !== 1) return;
    if (éEditor(nó) || éAlçaLivre(nó)) return;
    var t = String(nó.tagName).toLowerCase();
    // Mover a página inteira não é um gesto com sentido: o que se move é uma
    // parte dela. Diz-se isto na ficha em vez de deixar acontecer.
    if (t === 'html' || t === 'body') return;
    e.preventDefault();
    e.stopPropagation();
    // O `preventDefault` deixa o foco onde estava, e se estava num campo ou num
    // botão do painel as setas e o Delete iam para ele em vez de irem para o
    // elemento escolhido. Escolher uma parte da página é passar a trabalhar nela.
    var foc = document.activeElement;
    if (foc && foc !== document.body && éEditor(foc) && foc.blur) foc.blur();
    escolherLivre(nó);
    var z = C.escala() || 1;
    arrastoLivre = {
      z: z, x0: e.clientX / z, y0: e.clientY / z,
      bx: livreGeo.x, by: livreGeo.y, mexeu: false
    };
    suspenderLivre(true);
    raiz.classList.add('aw-ed-arrasto');
    document.addEventListener('pointermove', livrePointerMove, true);
    document.addEventListener('pointerup', livrePointerUp, true);
    document.addEventListener('pointercancel', livrePointerUp, true);
  }

  function livrePointerMove(e) {
    if (!arrastoLivre) return;
    var a = arrastoLivre;
    var dx = e.clientX / a.z - a.x0, dy = e.clientY / a.z - a.y0;
    // Dois píxeis de tolerância: um clique que treme não é um arrasto, e sem isto
    // cada escolha escrevia um deslocamento de 1 px que a pessoa não pediu.
    if (!a.mexeu && Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
    a.mexeu = true;
    moverLivre(a.bx + dx, a.by + dy, false);
  }

  function livrePointerUp() {
    if (!arrastoLivre) return;
    var a = arrastoLivre;
    arrastoLivre = null;
    raiz.classList.remove('aw-ed-arrasto');
    document.removeEventListener('pointermove', livrePointerMove, true);
    document.removeEventListener('pointerup', livrePointerUp, true);
    document.removeEventListener('pointercancel', livrePointerUp, true);
    if (!a.mexeu) { suspenderLivre(false); return; }
    var m = geoGuardada();
    gravarLivre({ x: livreGeo.x, y: livreGeo.y, w: m.w, h: m.h });
  }

  function seguirLivre(e, dica) {
    if (arrastoLivre) return;
    var nó = e.target;
    if (!nó || nó.nodeType !== 1 || éEditor(nó)) { esconderMarco(); return; }
    var t = String(nó.tagName).toLowerCase();
    if (t === 'html' || t === 'body') { esconderMarco(); return; }
    var r = nó.getBoundingClientRect();
    if (!r.width && !r.height) { esconderMarco(); return; }
    var z = C.escala() || 1;
    var esq = r.left / z, topo = r.top / z, largo = window.innerWidth / z;
    marco.style.left = esq + 'px';
    marco.style.top = topo + 'px';
    marco.style.width = r.width / z + 'px';
    marco.style.height = r.height / z + 'px';
    marco.setAttribute('data-v', '1');
    var já = temLivre() ? AwLivre.de(nó) : null;
    ficha.textContent = nomeDoElemento(nó) + (já ? ' · já movido ' + geoTexto(já) : '') +
      (nó === livreAlvo ? ' · escolhido' : dica);
    ficha.style.left = Math.max(4, Math.min(esq, largo - 190)) + 'px';
    ficha.style.top = (topo > 28 ? topo - 24 : r.bottom / z + 4) + 'px';
    ficha.setAttribute('data-v', '1');
    if (alvoMarcado && alvoMarcado !== nó) alvoMarcado.removeAttribute('data-aw-livre-alvo');
    alvoMarcado = nó;
    nó.setAttribute('data-aw-livre-alvo', '1');
  }

  var alvoMarcado = null;

  function ligarAlçasLivre() {
    var dims = { d: ['w'], b: ['h'], c: ['w', 'h'] };
    Object.keys(alçasLivre).forEach(function (v) {
      var p = alçasLivre[v], base = null;
      cabo(p, function () {
        if (!livreAlvo || !temLivre()) return;
        suspenderLivre(true);
        base = { w: livreGeo.w, h: livreGeo.h };
      }, function (dx, dy) {
        if (!base || !livreAlvo) return;
        esticarLivre(
          dims[v].indexOf('w') >= 0 ? base.w + dx : 0,
          dims[v].indexOf('h') >= 0 ? base.h + dy : 0, false);
      }, function () {
        if (!base) return;
        base = null;
        if (!livreAlvo || !temLivre()) return;
        // Só se guarda o que esta alça manda. Puxar a da largura escrevia também a
        // altura que se estava a ver, e o elemento ficava congelado numa medida que
        // a pessoa nunca pediu.
        var m = geoGuardada();
        gravarLivre({ x: livreGeo.x, y: livreGeo.y,
          w: dims[v].indexOf('w') >= 0 ? livreGeo.w : m.w,
          h: dims[v].indexOf('h') >= 0 ? livreGeo.h : m.h });
      });
      p.addEventListener('keydown', function (ev) {
        var k = ev.key;
        if (k !== 'ArrowLeft' && k !== 'ArrowRight' && k !== 'ArrowUp' && k !== 'ArrowDown') return;
        if (!livreAlvo || !temLivre()) return;
        ev.preventDefault();
        // Uma tecla, uma direção: a alça do canto mexe nas duas, mas ao carregar
        // em → o que se espera é mais largura, não menos altura.
        var passo = ev.shiftKey ? 24 : 8;
        var x = k === 'ArrowRight' ? passo : k === 'ArrowLeft' ? -passo : 0;
        var y = k === 'ArrowDown' ? passo : k === 'ArrowUp' ? -passo : 0;
        esticarLivre(
          dims[v].indexOf('w') >= 0 ? livreGeo.w + x : 0,
          dims[v].indexOf('h') >= 0 ? livreGeo.h + y : 0, true);
      });
    });
  }

  // ---------------------------------------------------------------------
  // O painel da aba «Livre»

  function campoLivre(letra, rótulo, título) {
    var c = el('label', 'aw-ed-cel');
    c.appendChild(el('b', null, rótulo));
    var i = el('input');
    i.type = 'number';
    i.step = '1';
    i.setAttribute('aria-label', título);
    C.ligarDica(i, título);
    i.addEventListener('focus', function () { suspenderLivre(true); });
    i.addEventListener('input', function () { escreverCampoLivre(letra, i.value, false); });
    i.addEventListener('change', function () { escreverCampoLivre(letra, i.value, true); });
    // Sair sem mudar nada também tem de devolver o motor ao normal, senão o
    // aw-livre ficava suspenso para sempre e nada mais se aplicava.
    i.addEventListener('blur', function () {
      if (!arrastoLivre) suspenderLivre(false);
    });
    c.appendChild(i);
    camposLivre[letra] = i;
    return c;
  }

  function escreverCampoLivre(letra, valor, guardar) {
    if (!livreAlvo || !temLivre()) return;
    var n = Math.round(Number(valor));
    if (!isFinite(n)) n = 0;
    if (letra === 'x') { moverLivre(n, livreGeo.y, guardar); return; }
    if (letra === 'y') { moverLivre(livreGeo.x, n, guardar); return; }
    // Largura ou altura a zero querem dizer «tamanho da página»: deixa-se de
    // escrever nessa medida e o elemento volta ao que a página lhe dá.
    if (n <= 0) {
      if (!guardar) return;
      var m = geoGuardada();
      gravarLivre({ x: livreGeo.x, y: livreGeo.y,
        w: letra === 'w' ? 0 : m.w, h: letra === 'h' ? 0 : m.h });
      return;
    }
    esticarLivre(letra === 'w' ? n : 0, letra === 'h' ? n : 0, guardar);
  }

  function linhaLivre(e) {
    var fila = el('div', 'aw-ed-li');
    var nó = null;
    try { nó = document.querySelector(e.s); } catch (err) { nó = null; }
    var nome = botão('aw-ed-li-nome', nó ? nomeDoElemento(nó) : e.s,
      nó ? 'Escolher este elemento' : 'Este elemento não está na página agora');
    if (nó) nome.addEventListener('click', function () { escolherLivre(nó); });
    else nome.disabled = true;
    fila.appendChild(nome);
    fila.appendChild(el('span', 'aw-ed-li-geo', geoTexto(e)));
    var rep = botãoIcone('repor', 'Devolver este elemento ao sítio', 'aw-ed-ib');
    rep.addEventListener('click', function () {
      if (!temLivre()) return;
      AwLivre.repor(e.s);
      suspenderLivre(false);
      if (livreAlvo) { livreGeo = AwLivre.geometria(livreAlvo); posicionarLivre(); }
      refrescarLivre();
    });
    fila.appendChild(rep);
    if (nó && nó === livreAlvo) fila.setAttribute('data-a', '1');
    return fila;
  }

  // Um elemento apagado não se pode escolher — não se vê. A linha dá-lhe o nome
  // que ele tem de verdade (o nó continua no DOM, só está escondido) e um botão
  // para o devolver. Devolver é tirar o seletor da lista: o elemento reaparece já,
  // e volta a aparecer sempre que a página o desenhar outra vez.
  function linhaApagado(sel) {
    var fila = el('div', 'aw-ed-li');
    var nó = temLivre() ? AwLivre.nóDe(sel) : null;
    var nome = botão('aw-ed-li-nome', nó ? nomeDoElemento(nó) : sel,
      nó ? 'Deixar de apagar este elemento' : 'Este elemento não está na página agora — o seletor fica guardado');
    if (nó) nome.addEventListener('click', function () { mostrarApagado(sel); });
    else nome.disabled = true;
    fila.appendChild(nome);
    // Se o elemento também tinha sido movido, o deslocamento continua guardado e
    // volta com ele: diz-se aqui, para o regresso não surpreender ninguém.
    var mov = null, tudo = temLivre() ? AwLivre.lista() : [], i;
    for (i = 0; i < tudo.length; i++) if (tudo[i].s === sel) mov = tudo[i];
    fila.appendChild(el('span', 'aw-ed-li-geo', mov ? 'apagado · ' + geoTexto(mov) : 'apagado'));
    var ver = botãoIcone('olho', 'Deixar de apagar este elemento', 'aw-ed-ib');
    ver.addEventListener('click', function () { mostrarApagado(sel); });
    fila.appendChild(ver);
    return fila;
  }

  // O que muda sem ser preciso redesenhar o painel: a lista, o contador do
  // cabeçalho, o botão do tamanho e a nota. Um redesenho a cada arrasto atirava o
  // foco e o deslocamento da barra de rolamento para o início.
  function refrescarLivre() {
    if (painelSub) painelSub.textContent = subLivre();
    if (botãoAutoLivre) {
      var m = geoGuardada();
      botãoAutoLivre.style.display = m.w || m.h ? '' : 'none';
    }
    if (notaLivreNó) notaLivreNó.textContent = notaRecusa() || notaTamanho();
    if (listaLivreNó) {
      listaLivreNó.textContent = '';
      var tudo = temLivre() ? AwLivre.lista() : [], i;
      if (!tudo.length) listaLivreNó.appendChild(el('p', 'aw-ed-l', 'Ainda não moveste nada nesta página.'));
      else for (i = 0; i < tudo.length; i++) listaLivreNó.appendChild(linhaLivre(tudo[i]));
    }
    if (!listaApagadosNó) return;
    listaApagadosNó.textContent = '';
    var fora = temLivre() ? AwLivre.apagados() : [], j;
    if (!fora.length) listaApagadosNó.appendChild(el('p', 'aw-ed-l', 'Não apagaste nada nesta página.'));
    else for (j = 0; j < fora.length; j++) listaApagadosNó.appendChild(linhaApagado(fora[j]));
  }

  function painelLivre() {
    var nóRaiz = el('div');
    nóRaiz.appendChild(el('p', 'aw-ed-l',
      'Carrega numa parte da página para a escolher e arrasta-a para onde quiseres. ' +
      'As alças do contorno esticam, aqui em baixo escrevem-se os números, e a tecla ' +
      'Delete apaga o elemento escolhido — a lista em baixo devolve-o.'));
    if (!temLivre()) {
      nóRaiz.appendChild(el('p', 'aw-ed-aviso',
        'O aw-livre.js não está carregado nesta página, por isso não há onde guardar o que moveres.'));
      return nóRaiz;
    }
    if (livreAlvo && livreAlvo.isConnected) {
      var g = el('div', 'aw-ed-lvg');
      g.appendChild(campoLivre('x', 'X', 'Deslocamento na horizontal, em píxeis da folha'));
      g.appendChild(campoLivre('y', 'Y', 'Deslocamento na vertical, em píxeis da folha'));
      g.appendChild(campoLivre('w', 'W', 'Largura escrita no elemento, em píxeis'));
      g.appendChild(campoLivre('h', 'H', 'Altura escrita no elemento, em píxeis'));
      nóRaiz.appendChild(g);
      nóRaiz.appendChild(el('p', 'aw-ed-sel', AwLivre.selDe(livreAlvo)));

      var blo = el('div', 'aw-ed-blo');
      var rep = botãoIcone('repor', 'Devolver este elemento ao sítio e ao tamanho de fábrica', 'aw-ed-ib');
      rep.addEventListener('click', reporLivreAlvo);
      blo.appendChild(rep);
      // Existe sempre e mostra-se só quando há um tamanho escrito: aparecer e
      // desaparecer entre desenhos do painel deixava-o por encontrar.
      botãoAutoLivre = botão('aw-ed-mini', 'Tamanho da página',
        'Deixar de escrever largura e altura: o elemento volta ao tamanho que a página lhe dá');
      botãoAutoLivre.addEventListener('click', function () {
        gravarLivre({ x: livreGeo.x, y: livreGeo.y, w: 0, h: 0 });
      });
      blo.appendChild(botãoAutoLivre);
      // Um botão com o nome escrito, e não só um icone: apagar é o gesto que faz a
      // página mudar de forma, e um icone ao lado do «devolver» convidava ao erro.
      // Quando o motor recusa o elemento, o botão fica desligado e a nota em baixo
      // diz porquê — o tooltip nativo não aparece num botão desligado, e «não se
      // pode» sem razão deixava a pessoa a carregar em vão.
      var ap = botão('aw-ed-mini aw-ed-mini-perigo', 'Apagar elemento',
        AwLivre.recusa(livreAlvo)
          ? 'Não apago este elemento: ' + AwLivre.recusa(livreAlvo) + '.'
          : 'Esconder este elemento da página, aqui e fora daqui. A tecla Delete faz o mesmo, ' +
            'e a lista dos apagados devolve-o.');
      ap.disabled = !!AwLivre.recusa(livreAlvo);
      if (!ap.disabled) ap.addEventListener('click', apagarLivreAlvo);
      blo.appendChild(ap);
      nóRaiz.appendChild(blo);
      notaLivreNó = el('p', 'aw-ed-aviso');
      nóRaiz.appendChild(notaLivreNó);
    } else {
      nóRaiz.appendChild(el('p', 'aw-ed-nota', 'Ainda não escolheste nenhum elemento.'));
    }

    var título = el('p', 'aw-ed-título', 'Movidos nesta página');
    nóRaiz.appendChild(título);
    listaLivreNó = el('div', 'aw-ed-lista');
    nóRaiz.appendChild(listaLivreNó);

    nóRaiz.appendChild(el('p', 'aw-ed-título', 'Apagados nesta página'));
    listaApagadosNó = el('div', 'aw-ed-lista');
    nóRaiz.appendChild(listaApagadosNó);

    var tudo = botão('aw-ed-mini', 'Repor tudo nesta página',
      'Devolver ao sítio todos os elementos que moveste e todos os que apagaste aqui');
    tudo.style.marginTop = '9px';
    tudo.addEventListener('click', reporTudoLivre);
    nóRaiz.appendChild(tudo);

    nóRaiz.appendChild(el('p', 'aw-ed-nota',
      'Com esta aba aberta, arrastar uma peça do canto move-a livremente em vez de a mudar de borda. ' +
      'O que fizeres — mover, esticar ou apagar — fica guardado por página e volta a ser aplicado ' +
      'quando ela abrir, aqui e fora daqui. Apagar esconde o elemento e não o arranca do DOM: ' +
      'os scripts da página continuam a poder mexer nele, e «Repor tudo» traz tudo de volta.'));
    refrescarLivre();
    return nóRaiz;
  }

  // ---------------------------------------------------------------
  // Blocos: os botões que a pessoa cria
  //
  // A barra onde eles aparecem é desenhada pelo aw-blocos.js em todas as páginas;
  // aqui só se escreve o que cada um é. As ações simples são uma lista fechada, e
  // as duas abertas — o código próprio e o programa de pilhas — correm com o
  // alcance que a pessoa própria tem neste browser, como um marcador de código.

  var BLOCO_L = {
    painel: 'Abrir página',
    janela: 'Abrir numa janela',
    pesquisar: 'Pesquisar',
    copiar: 'Copiar texto',
    tema: 'Alternar o tema',
    token: 'Escrever num token',
    esconder: 'Esconder um elemento',
    codigo: 'Código próprio',
    programa: 'Programa de blocos'
  };
  var BLOCO_D = {
    painel: 'abre o endereço no separador atual',
    janela: 'abre o endereço numa janela nova do browser',
    pesquisar: 'pesquisa o termo no Area Way',
    copiar: 'copia o texto para a área de transferência',
    tema: 'troca entre o tema claro e o escuro',
    token: 'escreve um valor numa variável do tema',
    esconder: 'esconde ou mostra um elemento até recarregar a página',
    codigo: 'corre o JavaScript que escreveres neste bloco',
    programa: 'corre pilhas de blocos empilhados, ao jeito do Scratch'
  };
  var BLOCO_IC = {
    painel: 'painel', janela: 'janela', pesquisar: 'lupa', copiar: 'copiar',
    tema: 'lua', token: 'medidas', esconder: 'olho', codigo: 'codigo', programa: 'blocos'
  };

  function descriçãoBloco(it) {
    return window.AwBlocos && AwBlocos.descrição ? AwBlocos.descrição(it) : BLOCO_L[it.tipo] || it.tipo;
  }

  // Guarda o bloco na lista toda sem redesenhar nada: o que a pessoa está a
  // escrever não pode perder o foco a cada letra, e a barra dos blocos refaz-se
  // sozinha porque também ouve o motor.
  function gravarBloco(it) {
    var todos = C.blocos().itens, k;
    for (k = 0; k < todos.length; k++) if (todos[k].id === it.id) { todos[k] = it; break; }
    C.porBlocos(todos);
  }

  function idLivre(itens) {
    var n = itens.length + 1;
    for (;;) {
      var id = 'bloco-' + n, achado = false;
      for (var i = 0; i < itens.length; i++) if (itens[i].id === id) { achado = true; break; }
      if (!achado) return id;
      n++;
    }
  }

  function novoBloco() {
    var itens = C.blocos().itens;
    itens.push({ id: idLivre(itens), nome: '', icone: '', tipo: 'pesquisar', alvo: '', valor: '' });
    C.porBlocos(itens);
    blocoAberto = itens[itens.length - 1].id;
    desenharAba();
  }

  function blocoSeta(itens, i, dir) {
    var para = i + dir;
    var b = botãoIcone(dir < 0 ? 'seta-cima' : 'seta-baixo',
      dir < 0 ? 'Mover este botão para trás na barra' : 'Mover este botão para a frente na barra', 'aw-ed-ib');
    if (para < 0 || para >= itens.length) { b.disabled = true; return b; }
    b.addEventListener('click', function () {
      var t = itens[i];
      itens[i] = itens[para];
      itens[para] = t;
      C.porBlocos(itens);
      desenharAba();
    });
    return b;
  }

  function linhaBloco(itens, i) {
    var it = itens[i];
    var fila = el('div', 'aw-ed-li');
    if (it.id === blocoAberto) fila.setAttribute('data-a', '1');
    var nome = botão('aw-ed-li-nome',
      (C.textoLimpo(it.nome, 26) || 'sem nome') + ' — ' + descriçãoBloco(it), 'Editar este botão');
    nome.addEventListener('click', function () { blocoAberto = it.id; desenharAba(); });
    fila.appendChild(nome);
    fila.appendChild(blocoSeta(itens, i, -1));
    fila.appendChild(blocoSeta(itens, i, 1));
    var ap = botãoIcone('remover', 'Apagar este botão', 'aw-ed-ib');
    ap.addEventListener('click', function () {
      if (!window.confirm('Apagar o botão «' + (C.textoLimpo(it.nome, 26) || 'sem nome') + '»?')) return;
      itens.splice(i, 1);
      if (blocoAberto === it.id) blocoAberto = null;
      C.porBlocos(itens);
      desenharAba();
    });
    fila.appendChild(ap);
    return fila;
  }

  function campoBlocoTexto(f, it, chave, rótulo, sítio, nota) {
    var id = 'aw-ed-bl-' + chave + '-' + it.id;
    var l = el('label', 'aw-ed-campo-l', rótulo);
    l.setAttribute('for', id);
    f.appendChild(l);
    var i = el('input', 'aw-ed-txt');
    i.type = 'text';
    i.id = id;
    i.maxLength = chave === 'alvo' ? 2000 : 200;
    i.placeholder = sítio || '';
    i.value = it[chave] || '';
    i.addEventListener('input', function () { it[chave] = i.value; gravarBloco(it); });
    f.appendChild(i);
    if (nota) f.appendChild(el('p', 'aw-ed-l', nota));
    return i;
  }

  // O seletor do elemento a esconder aceita-se escrito ou apanhado na página, e
  // diz logo se acha alguma coisa com aquilo — um seletor que não apanha nada é
  // um botão que não faz nada, e é melhor sabê-lo aqui.
  function campoBlocoSeletor(f, it) {
    var id = 'aw-ed-bl-alvo-' + it.id;
    var l = el('label', 'aw-ed-campo-l', 'Elemento a esconder');
    l.setAttribute('for', id);
    f.appendChild(l);
    var aviso = el('p', 'aw-ed-l');
    var caixa = el('div', 'aw-ed-apanhar');
    var i = el('input', 'aw-ed-txt');
    i.type = 'text';
    i.id = id;
    i.maxLength = 2000;
    i.placeholder = '#id, .classe ou etiqueta';
    i.value = it.alvo || '';
    function mostrar() {
      if (!i.value) { aviso.textContent = ''; return; }
      var n = null;
      try { n = document.querySelector(i.value); } catch (e) { n = null; }
      aviso.textContent = n
        ? 'Acho nesta página: ' + nomeDoElemento(n)
        : 'Não acho nada com isto nesta página.';
    }
    function verificar() {
      it.alvo = i.value;
      gravarBloco(it);
      mostrar();
    }
    i.addEventListener('input', verificar);
    var ap = botãoIcone('apontar', 'Escolher o elemento na página: carrega aqui e depois nele', 'aw-ed-ib');
    ap.addEventListener('click', function () {
      apanharPara(function (nó) {
        i.value = window.AwInspect && AwInspect.selOf ? AwInspect.selOf(nó) : '';
        verificar();
      });
    });
    caixa.appendChild(i);
    caixa.appendChild(ap);
    f.appendChild(caixa);
    f.appendChild(aviso);
    mostrar();
  }

  // O valor do token é o controlo que aquele token pede: número com os limites
  // dele, lista com as opções dele, cor com o seletor de cor. Um campo de texto
  // para tudo seria uma maneira de a pessoa escrever o que não serve.
  function campoBlocoToken(f, it) {
    var id = 'aw-ed-bl-tok-' + it.id;
    var l = el('label', 'aw-ed-campo-l', 'Token');
    l.setAttribute('for', id);
    f.appendChild(l);
    var s = el('select', 'aw-ed-txt');
    s.id = id;
    var g, k;
    for (g = 0; g < C.GRUPOS.length; g++) {
      var og = el('optgroup');
      og.label = C.GRUPOS[g].l;
      for (k = 0; k < C.TOKENS.length; k++) {
        var t = C.TOKENS[k];
        if (t.g !== C.GRUPOS[g].id) continue;
        var op = el('option', null, t.l);
        op.value = t.v;
        if (it.alvo === t.v) op.selected = true;
        og.appendChild(op);
      }
      if (og.childNodes.length) s.appendChild(og);
    }
    s.addEventListener('change', function () { it.alvo = s.value; it.valor = ''; C.porBlocos(substituirBloco(it)); desenharAba(); });
    f.appendChild(s);

    var tok = null;
    for (k = 0; k < C.TOKENS.length; k++) if (C.TOKENS[k].v === it.alvo) tok = C.TOKENS[k];
    if (!tok) {
      f.appendChild(el('p', 'aw-ed-l', 'Escolhe o token em que este botão escreve.'));
      return;
    }
    var idV = 'aw-ed-bl-valor-' + it.id;
    var lV = el('label', 'aw-ed-campo-l', 'Valor');
    lV.setAttribute('for', idV);
    f.appendChild(lV);
    var campo;
    if (tok.t === 'medida') {
      campo = el('input', 'aw-ed-txt');
      campo.type = 'number';
      if (tok.min != null) campo.min = tok.min;
      if (tok.max != null) campo.max = tok.max;
      if (tok.step != null) campo.step = tok.step;
      campo.value = it.valor || '';
      campo.placeholder = 'de fábrica: ' + tok.d + (tok.u || '');
      campo.addEventListener('input', function () { it.valor = campo.value; gravarBloco(it); });
    } else if (tok.t === 'lista' && tok.opts) {
      campo = el('select', 'aw-ed-txt');
      var vazio = el('option', null, 'de fábrica');
      vazio.value = '';
      campo.appendChild(vazio);
      for (k = 0; k < tok.opts.length; k++) {
        var o2 = el('option', null, tok.opts[k][1]);
        o2.value = tok.opts[k][0];
        if (it.valor === tok.opts[k][0]) o2.selected = true;
        campo.appendChild(o2);
      }
      campo.addEventListener('change', function () { it.valor = campo.value; gravarBloco(it); });
    } else if (tok.t === 'cor') {
      campo = el('input', 'aw-ed-txt');
      campo.type = 'color';
      campo.value = /^#[0-9a-f]{6}$/i.test(it.valor || '') ? it.valor : '#3aa4ff';
      campo.addEventListener('input', function () { it.valor = campo.value; gravarBloco(it); });
    } else {
      campo = el('input', 'aw-ed-txt');
      campo.type = 'text';
      campo.maxLength = 200;
      campo.value = it.valor || '';
      campo.placeholder = tok.t === 'imagem' ? 'https://…/imagem.png' : '';
      campo.addEventListener('input', function () { it.valor = campo.value; gravarBloco(it); });
    }
    campo.id = idV;
    f.appendChild(campo);
    f.appendChild(el('p', 'aw-ed-l',
      (tok.t === 'medida' ? 'Sem valor, o botão repõe o de fábrica (' + tok.d + (tok.u || '') + ').'
        : 'Sem valor, o botão repõe o valor de fábrica.')));
  }

  function substituirBloco(it) {
    var todos = C.blocos().itens, k;
    for (k = 0; k < todos.length; k++) if (todos[k].id === it.id) { todos[k] = it; break; }
    return todos;
  }

  function campoBlocoCodigo(f, it) {
    var id = 'aw-ed-bl-codigo-' + it.id;
    var l = el('label', 'aw-ed-campo-l', 'Código');
    l.setAttribute('for', id);
    f.appendChild(l);
    var limite = C.limiteCódigo || 100000;
    var a = el('textarea', 'aw-ed-area aw-ed-codigo');
    a.id = id;
    a.maxLength = limite;
    a.spellcheck = false;
    a.placeholder = 'Aw.aviso("olá");\nAw.document.body.style.background = "#080b16";';
    a.value = it.alvo || '';
    // A tecla Tab num campo de código é para indentar, não para sair do campo:
    // quem escreve um script grande não pode perder o sítio onde está a cada Tab.
    a.addEventListener('keydown', function (e) {
      if (e.key !== 'Tab') return;
      e.preventDefault();
      var i = a.selectionStart, fim = a.selectionEnd;
      a.value = a.value.slice(0, i) + '  ' + a.value.slice(fim);
      a.selectionStart = a.selectionEnd = i + 2;
      it.alvo = a.value;
      gravarBloco(it);
    });
    a.addEventListener('input', function () { it.alvo = a.value; gravarBloco(it); });
    f.appendChild(a);
    f.appendChild(el('p', 'aw-ed-aviso',
      'Este texto corre mesmo, com tudo o que a página vê — é o alcance de um marcador de código do browser. ' +
      'Escreve só o que for teu. Recebe `Aw` com `config`, `aviso`, `página`/`document` (o documento), ' +
      '`janela`/`window` e `endereço`; o resto da página está ao alcance normal do JavaScript, e podes usar `await`. ' +
      'Cabem aqui até ' + limite.toLocaleString('pt-PT') + ' caracteres.'));
  }

  // ---------------------------------------------------------------------
  // O programa de blocos: pilhas ao jeito do Scratch
  //
  // Uma pilha é um chapéu («quando inicia» ou «quando receberes a mensagem X»)
  // seguido de blocos que correm por ordem; o «repete» abre uma caixa dentro de
  // si com os seus próprios blocos. Não se gera código a partir daqui: o
  // aw-blocos.js tem um intérprete que faz o que cada bloco diz, e o bloco
  // «código próprio» é a porta para quem quer ir além dele — as duas maneiras
  // vivem na mesma pilha.
  var PILHA_BLOCOS = {
    aviso: { l: 'diz', g: 'ap', c: [['texto', 'o que aparece no aviso', 'tx']] },
    espera: { l: 'espera', g: 'ct', c: [['s', 'segundos', 'nm']] },
    repete: { l: 'repete', g: 'ct', c: [['n', 'vezes', 'nm']], dentro: true },
    estilo: { l: 'muda o estilo de', g: 'ap', c: [['alvo', 'elemento', 'tx'], ['prop', 'propriedade', 'tx'], ['valor', 'valor', 'tx']] },
    criar: { l: 'cria', g: 'ap', c: [['etiqueta', 'etiqueta', 'tx'], ['texto', 'texto', 'tx'], ['css', 'css', 'tx']] },
    esconder: { l: 'esconde ou mostra', g: 'ap', c: [['alvo', 'elemento', 'tx']] },
    tema: { l: 'troca o tema', g: 'pg', c: [] },
    token: { l: 'escreve no token', g: 'dd', c: [['alvo', 'token', 'tx'], ['valor', 'valor', 'tx']] },
    copiar: { l: 'copia', g: 'dd', c: [['texto', 'texto', 'tx']] },
    pesquisar: { l: 'pesquisa', g: 'pg', c: [['texto', 'termo', 'tx']] },
    abrir: { l: 'abre', g: 'pg', c: [['alvo', 'endereço', 'tx'], ['onde', 'onde', 'sel']] },
    difunde: { l: 'difunde a mensagem', g: 'ev', c: [['msg', 'mensagem', 'tx']] },
    codigo: { l: 'código próprio', g: 'dd', c: [['codigo', 'código', 'area']] }
  };

  function blocoNovo(t) {
    var b = { t: t };
    if (t === 'repete') { b.n = 2; b.dentro = []; }
    if (t === 'espera') b.s = 1;
    return b;
  }

  // Um campo de um bloco: escreve no modelo a cada tecla sem redesenhar nada,
  // para o foco não saltar enquanto a pessoa escreve.
  function campoDeBloco(b, k, rótulo, forma) {
    var i;
    if (forma === 'sel') {
      i = el('select', '');
      [['painel', 'no painel'], ['janela', 'numa janela']].forEach(function (o) {
        var op = document.createElement('option');
        op.value = o[0]; op.textContent = o[1];
        i.appendChild(op);
      });
      i.value = b[k] === 'janela' ? 'janela' : 'painel';
      i.addEventListener('change', function () { b[k] = i.value; });
    } else if (forma === 'area') {
      i = el('textarea', 'aw-ed-bloco-codigo');
      i.spellcheck = false;
      i.maxLength = C.limiteCódigo || 100000;
      i.value = b[k] || '';
      i.addEventListener('input', function () { b[k] = i.value; });
    } else {
      i = el('input', forma === 'nm' ? 'aw-ed-bloco-nm' : 'aw-ed-bloco-tx');
      i.type = forma === 'nm' ? 'number' : 'text';
      if (forma === 'nm') { i.min = '0'; i.step = 'any'; }
      i.value = b[k] == null ? '' : b[k];
      i.addEventListener('input', function () {
        b[k] = forma === 'nm' ? (i.value === '' ? '' : Number(i.value)) : i.value;
      });
    }
    i.setAttribute('aria-label', rótulo);
    C.ligarDica(i, rótulo);
    return i;
  }

  function juntaBlocos(it, lista) {
    var w = el('div', 'aw-ed-junta');
    var s = el('select', 'aw-ed-txt');
    var vazio = document.createElement('option');
    vazio.value = ''; vazio.textContent = 'juntar bloco…';
    s.appendChild(vazio);
    Object.keys(PILHA_BLOCOS).forEach(function (t) {
      var op = document.createElement('option');
      op.value = t; op.textContent = PILHA_BLOCOS[t].l;
      s.appendChild(op);
    });
    var b = botão('aw-ed-mini', 'Juntar', 'Juntar o bloco escolhido ao fim desta pilha');
    b.addEventListener('click', function () {
      if (!s.value) return;
      lista.push(blocoNovo(s.value));
      gravarBloco(it);
      desenharAba();
    });
    w.appendChild(s);
    w.appendChild(b);
    return w;
  }

  function linhaDeBloco(it, lista, bi) {
    var b = lista[bi], def = PILHA_BLOCOS[b.t] || { l: b.t, g: 'pg', c: [] };
    var n = el('div', 'aw-ed-bloco aw-ed-bloco-' + def.g);
    n.appendChild(el('span', 'aw-ed-bloco-n', def.l));
    for (var k = 0; k < def.c.length; k++) {
      n.appendChild(campoDeBloco(b, def.c[k][0], def.l + ' — ' + def.c[k][1], def.c[k][2]));
    }
    var ações = el('span', 'aw-ed-bloco-a');
    [[-1, 'seta-cima', 'Subir este bloco na pilha'], [1, 'seta-baixo', 'Descer este bloco na pilha']]
      .forEach(function (m) {
        var s = botãoIcone(m[1], m[2], '');
        if (bi + m[0] < 0 || bi + m[0] >= lista.length) s.disabled = true;
        s.addEventListener('click', function () {
          var t = lista[bi]; lista[bi] = lista[bi + m[0]]; lista[bi + m[0]] = t;
          gravarBloco(it); desenharAba();
        });
        ações.appendChild(s);
      });
    var x = botãoIcone('remover', 'Tirar este bloco da pilha', '');
    x.addEventListener('click', function () {
      lista.splice(bi, 1);
      gravarBloco(it); desenharAba();
    });
    ações.appendChild(x);
    n.appendChild(ações);
    if (def.dentro) {
      var dentro = el('div', 'aw-ed-dentro');
      for (var j = 0; j < (b.dentro || []).length; j++) dentro.appendChild(linhaDeBloco(it, b.dentro, j));
      dentro.appendChild(juntaBlocos(it, b.dentro || (b.dentro = [])));
      n.appendChild(dentro);
    }
    return n;
  }

  function pilhaNova() {
    return { quando: 'inicia', msg: '', blocos: [] };
  }

  function campoDePilha(f, it, pi) {
    var p = it.pilhas[pi];
    var caixa = el('div', 'aw-ed-pilha');
    var ch = el('div', 'aw-ed-chapeu');
    ch.appendChild(el('b', '', 'quando'));
    var q = el('select', '');
    [['inicia', 'o programa inicia'], ['mensagem', 'receberes a mensagem']].forEach(function (o) {
      var op = document.createElement('option');
      op.value = o[0]; op.textContent = o[1];
      q.appendChild(op);
    });
    q.value = p.quando === 'mensagem' ? 'mensagem' : 'inicia';
    q.setAttribute('aria-label', 'Quando corre esta pilha');
    q.addEventListener('change', function () {
      p.quando = q.value;
      gravarBloco(it); desenharAba();
    });
    ch.appendChild(q);
    if (p.quando === 'mensagem') {
      var m = el('input', 'aw-ed-bloco-tx');
      m.type = 'text';
      m.maxLength = 40;
      m.placeholder = 'nome da mensagem';
      m.value = p.msg || '';
      m.setAttribute('aria-label', 'Nome da mensagem que desperta esta pilha');
      m.addEventListener('input', function () { p.msg = m.value; gravarBloco(it); });
      ch.appendChild(m);
    }
    var xa = botãoIcone('remover', 'Apagar esta pilha do programa', '');
    xa.addEventListener('click', function () {
      it.pilhas.splice(pi, 1);
      gravarBloco(it); desenharAba();
    });
    ch.appendChild(xa);
    caixa.appendChild(ch);
    var corpo = el('div', 'aw-ed-corpo-pilha');
    for (var i = 0; i < (p.blocos || []).length; i++) corpo.appendChild(linhaDeBloco(it, p.blocos, i));
    corpo.appendChild(juntaBlocos(it, p.blocos || (p.blocos = [])));
    caixa.appendChild(corpo);
    f.appendChild(caixa);
  }

  function campoBlocoPrograma(f, it) {
    if (!it.pilhas || typeof it.pilhas.length !== 'number') it.pilhas = [];
    f.appendChild(el('p', 'aw-ed-nota',
      'Cada pilha corre por ordem a partir do chapéu: «quando o programa inicia» corre ao carregar no botão; ' +
      '«quando receberes a mensagem» fica à espera que outra pilha a difunda. O que uma pilha faz à página ' +
      'é o que a página deixa fazer — o mesmo alcance do código próprio.'));
    var w = el('div', 'aw-ed-pilhas');
    for (var i = 0; i < it.pilhas.length; i++) campoDePilha(w, it, i);
    f.appendChild(w);
    var topo = el('div', 'aw-ed-blo');
    var nova = botão('aw-ed-mini', 'Nova pilha', 'Juntar outra pilha de blocos a este programa');
    nova.addEventListener('click', function () {
      it.pilhas.push(pilhaNova());
      gravarBloco(it); desenharAba();
    });
    topo.appendChild(nova);
    f.appendChild(topo);
  }

  function formBloco(it) {
    var f = el('div', 'aw-ed-campos');
    var t = el('p', 'aw-ed-título', 'Editar o botão');
    f.appendChild(t);

    var topo = el('div', 'aw-ed-blo');
    var testar = botão('aw-ed-mini', 'Testar', 'Fazer agora o que este botão faz');
    testar.addEventListener('click', function () {
      if (window.AwBlocos) AwBlocos.executar(C.blocos().itens.filter(function (x) { return x.id === it.id; })[0] || it);
    });
    topo.appendChild(testar);
    var fechar = botão('aw-ed-mini', 'Fechar', 'Deixar de editar este botão');
    fechar.addEventListener('click', function () { blocoAberto = null; desenharAba(); });
    topo.appendChild(fechar);
    f.appendChild(topo);

    var idN = 'aw-ed-bl-nome-' + it.id;
    var lN = el('label', 'aw-ed-campo-l', 'Nome');
    lN.setAttribute('for', idN);
    f.appendChild(lN);
    var nome = el('input', 'aw-ed-txt');
    nome.type = 'text';
    nome.id = idN;
    nome.maxLength = 26;
    nome.placeholder = 'o que se lê no botão';
    nome.value = it.nome || '';
    nome.addEventListener('input', function () { it.nome = nome.value; gravarBloco(it); });
    f.appendChild(nome);

    f.appendChild(el('p', 'aw-ed-campo-l', 'Icone'));
    var semIc = botão('aw-ed-mini', 'Sem icone', 'O botão fica só com o nome');
    f.appendChild(semIc);
    var grelha = el('div', 'aw-ed-simbolos');
    f.appendChild(grelha);
    function marcar(n) {
      var q = grelha.querySelectorAll('[aria-pressed]'), j;
      for (j = 0; j < q.length; j++) q[j].setAttribute('aria-pressed', 'false');
      semIc.setAttribute('aria-pressed', n ? 'false' : 'true');
    }
    semIc.setAttribute('aria-pressed', it.icone ? 'false' : 'true');
    semIc.addEventListener('click', function () { it.icone = ''; marcar(''); gravarBloco(it); });
    var catálogo = [], k, nome2;
    for (nome2 in C.ICONES) {
      if (Object.prototype.hasOwnProperty.call(C.ICONES, nome2)) catálogo.push({ id: nome2, l: nome2 });
    }
    for (k = 0; k < C.SIMBOLOS.length; k++) catálogo.push({ id: C.SIMBOLOS[k].id, l: C.SIMBOLOS[k].l });
    for (k = 0; k < catálogo.length; k++) (function (def) {
      var b = botãoIcone(def.id, 'Icone ' + def.l, 'aw-ed-s');
      b.setAttribute('aria-pressed', it.icone === def.id ? 'true' : 'false');
      b.addEventListener('click', function () {
        it.icone = def.id;
        marcar(def.id);
        b.setAttribute('aria-pressed', 'true');
        gravarBloco(it);
      });
      grelha.appendChild(b);
    })(catálogo[k]);

    f.appendChild(el('p', 'aw-ed-campo-l', 'Ação'));
    var tipos = el('div', 'aw-ed-tipos');
    f.appendChild(tipos);
    for (k = 0; k < C.BLOCO_TIPOS.length; k++) (function (tipo) {
      var b = botãoIcone(BLOCO_IC[tipo], BLOCO_L[tipo] + ' — ' + BLOCO_D[tipo], 'aw-ed-ib');
      b.setAttribute('aria-pressed', it.tipo === tipo ? 'true' : 'false');
      b.addEventListener('click', function () {
        if (it.tipo === tipo) return;
        it.tipo = tipo;
        it.alvo = '';
        it.valor = '';
        C.porBlocos(substituirBloco(it));
        // O campo do alvo muda de forma conforme a ação: um número para uma
        // medida, uma lista para o tipo de letra, uma cor para uma cor.
        desenharAba();
      });
      tipos.appendChild(b);
    })(C.BLOCO_TIPOS[k]);

    if (it.tipo === 'painel' || it.tipo === 'janela') {
      campoBlocoTexto(f, it, 'alvo', 'Endereço', 'https://exemplo.pt',
        'Só http e https; o resto é recusado antes de abrir. ' +
        (it.tipo === 'painel'
          ? 'O painel carrega pelo proxy, que também recusa endereços da rede local.'
          : 'A janela é do browser e abre o endereço diretamente, sem passar pelo proxy.'));
    } else if (it.tipo === 'pesquisar') {
      campoBlocoTexto(f, it, 'alvo', 'Termo de pesquisa', 'o que procurar');
    } else if (it.tipo === 'copiar') {
      campoBlocoTexto(f, it, 'alvo', 'Texto a copiar', 'o que fica na área de transferência');
    } else if (it.tipo === 'esconder') {
      campoBlocoSeletor(f, it);
    } else if (it.tipo === 'token') {
      campoBlocoToken(f, it);
    } else if (it.tipo === 'tema') {
      f.appendChild(el('p', 'aw-ed-nota', 'Não precisa de mais nada: cada clique troca entre claro e escuro.'));
    } else if (it.tipo === 'codigo') {
      campoBlocoCodigo(f, it);
    } else if (it.tipo === 'programa') {
      campoBlocoPrograma(f, it);
    }
    return f;
  }

  function painelBlocos() {
    var nóRaiz = el('div');
    nóRaiz.appendChild(el('p', 'aw-ed-l',
      'Um bloco é um botão novo: nome, icone e uma ação. Fica na barra do canto da página, ' +
      'em todas as páginas, porque é este motor que a injeta.'));
    var itens = C.blocos().itens, i;
    var topo = el('div', 'aw-ed-blo');
    topo.style.marginTop = '0';
    var novo = botão('aw-ed-mini', 'Novo botão', 'Criar um bloco novo');
    novo.addEventListener('click', novoBloco);
    topo.appendChild(novo);
    if (blocoAberto) {
      var aberto = null;
      for (i = 0; i < itens.length; i++) if (itens[i].id === blocoAberto) aberto = itens[i];
      if (!aberto) blocoAberto = null;
    }
    nóRaiz.appendChild(topo);
    if (!itens.length) {
      nóRaiz.appendChild(el('p', 'aw-ed-nota', 'Ainda não criaste nenhum botão. A barra só aparece quando há pelo menos um.'));
    } else {
      var lista = el('div', 'aw-ed-lista');
      for (i = 0; i < itens.length; i++) lista.appendChild(linhaBloco(itens, i));
      nóRaiz.appendChild(lista);
    }
    if (blocoAberto) nóRaiz.appendChild(formBloco(itens[índiceDe(itens, blocoAberto)]));
    return nóRaiz;
  }

  function índiceDe(itens, id) {
    for (var i = 0; i < itens.length; i++) if (itens[i].id === id) return i;
    return -1;
  }

  // ---------------------------------------------------------------------
  // Apanhar um elemento da página para um campo
  //
  // É o mesmo gesto de escolher uma cor, aplicado a um seletor: o próximo clique
  // na página não pinta nem move, entrega-se à função que o pediu.
  function apanharPara(fn) {
    apanhar = fn;
    C.esconderDica();
    raiz.classList.add('aw-ed-pintando');
  }

  function cancelarApanhar() {
    if (!apanhar) return;
    apanhar = null;
    raiz.classList.toggle('aw-ed-pintando', modo && aba === 'pintar' && !escolhida);
    esconderMarco();
  }

  function entregarApanhado(nó) {
    var fn = apanhar;
    apanhar = null;
    raiz.classList.toggle('aw-ed-pintando', modo && aba === 'pintar' && !escolhida);
    esconderMarco();
    fn(nó);
  }

  // ---------------------------------------------------------------
  // Eventos

  function ligar() {
    document.addEventListener('pointermove', seguir, true);
    document.addEventListener('pointerdown', livrePointerDown, true);
    document.addEventListener('click', function (e) {
      if (!modo) return;
      if (apanhar) {
        // Um clique no painel não cancela a escolha: a pessoa pode precisar de
        // rolar a página ou de ler o campo antes de carregar no elemento.
        if (éEditor(e.target)) return;
        e.preventDefault();
        e.stopPropagation();
        entregarApanhado(e.target);
        return;
      }
      if (aba === 'pintar') { carregar(e); return; }
      if (aba === 'livre') {
        // O pointerdown já escolheu o elemento; aqui só se impede que o clique
        // navegue, abra um menu ou ligue o cartão da peça por cima do gesto.
        if (!éEditor(e.target)) { e.preventDefault(); e.stopPropagation(); }
        return;
      }
      var p = e.target.nodeType === 1 && e.target.closest ? e.target.closest('[data-aw-peca]') : null;
      if (p) {
        e.preventDefault();
        e.stopPropagation();
        abrirCartão(p.getAttribute('data-aw-peca'));
        return;
      }
      if (!éEditor(e.target)) fecharCartão();
    }, true);
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !modo) return;
      if (apanhar) { cancelarApanhar(); return; }
      if (escolhida) { escolhida = null; desenharAba(); return; }
      if (aba) { aba = null; desenharAba(); return; }
      fecharCartão();
    });
    document.addEventListener('keydown', tecladoLivre);
    window.addEventListener('scroll', function () {
      // O cartão e o painel são fixos: não acompanham a página. Só o que está
      // colado a um elemento — a pega da largura e o contorno do «Livre» — tem
      // de voltar a medir-se.
      posicionarPega();
      posicionarLivre();
      esconderMarco();
    }, true);
    window.addEventListener('resize', function () {
      // A janela encolheu: o que estava encostado a uma borda tem de voltar para
      // dentro, senão fica um popup sem cabo à vista.
      caberBarra();
      pôrGeometria();
      posicionarPega();
      posicionarLivre();
    });
  }

  // Mover com o teclado: as setas deslocam o elemento escolhido, `Delete` apaga-o
  // (e a lista dos apagados, no painel, devolve-o). Sem isto, arrastar seria um
  // gesto só de ponteiro.
  function tecladoLivre(e) {
    if (!modo || aba !== 'livre' || !livreAlvo || arrastoLivre || !temLivre()) return;
    if (éCampo(e.target)) return;
    var k = e.key;
    var passo = e.shiftKey ? 24 : 8;
    var x = k === 'ArrowRight' ? passo : k === 'ArrowLeft' ? -passo : 0;
    var y = k === 'ArrowDown' ? passo : k === 'ArrowUp' ? -passo : 0;
    if (x || y) {
      e.preventDefault();
      suspenderLivre(true);
      moverLivre(livreGeo.x + x, livreGeo.y + y, true);
      return;
    }
    if (k === 'Delete' || k === 'Backspace') {
      e.preventDefault();
      apagarLivreAlvo();
    }
  }

  // ---------------------------------------------------------------
  // Acordar com o modo de arrasto do painel

  function estado(ligado) {
    modo = !!ligado;
    if (!barra) montar();
    barra.setAttribute('data-ligado', modo ? '1' : '0');
    caberBarra();
    if (!modo) {
      aba = null;
      painelAberto = false;
      escolhida = null;
      cancelarApanhar();
      fecharCartão();
      esconderMarco();
    } else if (!aba && TÍTULOS[sala.aba]) {
      // A ferramenta reabre com a aba que estava aberta antes de se trocar de
      // página no selector — era este documento que tinha morrido, não o desejo.
      aba = sala.aba;
    }
    desenharAba();
  }

  var acordado = false;
  function acordar() {
    if (acordado) return;
    acordado = true;
    if (!document.body) { window.setTimeout(acordar, 30); return; }
    montar();
    ligar();
    ligarPega();
    C.onChange(function (origem) {
      cacheRaiz = null;
      cacheElem = null;
      // A escala e o tipo de letra mudam o tamanho dos botões: a largura da barra
      // volta a medir-se com eles.
      caberBarra();
      pôrGeometria();
      posicionarPega();
      // Uma escolha feita fora pode ter mudado o tamanho das coisas: o contorno
      // volta a medir-se e a geometria relê-se do que está guardado. A meio de um
      // arrasto não — aí o que está no ecrã é que é a verdade.
      if (!arrastoLivre) {
        if (livreAlvo && temLivre()) livreGeo = AwLivre.geometria(livreAlvo);
        posicionarLivre();
        if (aba === 'livre') refrescarLivre();
      }
      if (origem === 'tema') pintarBarra();
      // O que mudou fora daqui — outra separadora do browser, um «Repor tudo» no
      // painel — tem de se ver aqui: os deslizes e a palete são desenhados outra
      // vez com os valores novos. Os gestos feitos cá avisam pelo nome do token,
      // por isso não passam por aqui a apagar o que a pessoa está a escrever.
      // A troca de modo também: muda o ramo do estado que se lê, por isso tudo o
      // que o painel mostra (medidas, elementos movidos, botões) é outro.
      if (origem === 'externo' || origem === 'tema' || origem === 'modo') {
        var cartãoAberto = peçaAberta;
        if (escolhida) escolhida = null;
        desenharAba();
        // O cartão aberto volta a ler-se: foi outro sítio que mexeu no estado, e
        // o que ele mostra é o estado.
        if (cartãoAberto) abrirCartão(cartãoAberto); else fecharCartão();
      }
    });
  }

  window.addEventListener('message', function (e) {
    if (!e.data || e.origin !== window.location.origin) return;
    if (e.data.aw === 'aw-layout-edit') {
      if (!e.data.on && !acordado) return;
      acordar();
      estado(e.data.on);
    }
  });

  // O painel pode ter ligado o modo de arrasto antes de este ficheiro existir;
  // nesse caso o shell já tem a marca e é agora que o editor aparece.
  function procurarEstado() {
    if (document.querySelector('[data-aw-edit]')) { acordar(); estado(true); }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', procurarEstado);
  else procurarEstado();
})();
