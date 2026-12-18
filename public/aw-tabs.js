/* aw-tabs.js — relógio da barra lateral + mosaico de "tabs guardadas"
 *
 * O mosaico (elemento com [data-aw-tabs]) mostra até 4 miniaturas das
 * páginas guardadas mais recentes, sobrepostas como um molhe de fotos. Ler
 * mais sobre o formato dos itens guardados em AwTabs.save().
 *
 * Carregado em todas as páginas (depois de aw-browser.js). Não depende de
 * nada mais.
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'aw-saved';
  var MAX_TILES = 4;

  // Layout fixo dos 4 espaços do mosaico — do mais para o menos destacado,
  // para que 1, 2 ou 3 itens guardados ainda pareçam intencionais.
  var SLOTS = [
    { top: '8px', right: '8px', width: '70px', height: '70px', rotate: '4deg', z: 4 },
    { bottom: '8px', left: '8px', width: '58px', height: '58px', rotate: '-6deg', z: 3 },
    { bottom: '10px', right: '18px', width: '54px', height: '54px', rotate: '7deg', z: 2 },
    { top: '10px', left: '10px', width: '46px', height: '46px', rotate: '-4deg', z: 1 },
  ];

  var TILE_COLORS = ['#3aa4ff', '#b06bff', '#ffb43e', '#4cc38a', '#ff6b6b', '#5ad1e0'];

  function escapeHtml(str) {
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function colorFor(str) {
    var s = String(str || '');
    var h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return TILE_COLORS[h % TILE_COLORS.length];
  }

  // ---------------------------------------------------------------------
  // Armazenamento — usado também pelos botões "Guardar" nos resultados.
  // Item: { url, title, snippet, domain, image, savedAt }
  // ---------------------------------------------------------------------
  function getAll() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    } catch (e) {
      return [];
    }
  }

  function setAll(items) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(items)); } catch (e) {}
  }

  function isSaved(url) {
    return getAll().some(function (it) { return it.url === url; });
  }

  // Alterna: guarda se ainda não estava, remove se já estava. Devolve o
  // novo estado (true = guardado).
  function toggle(item) {
    var items = getAll();
    var i = items.findIndex(function (it) { return it.url === item.url; });
    if (i >= 0) {
      items.splice(i, 1);
      setAll(items);
      renderAll();
      return false;
    }
    item.savedAt = Date.now();
    items.unshift(item);
    setAll(items);
    renderAll();
    return true;
  }

  function remove(url) {
    setAll(getAll().filter(function (it) { return it.url !== url; }));
    renderAll();
  }

  // ---------------------------------------------------------------------
  // Mosaico
  // ---------------------------------------------------------------------
  function tileHtml(item, slot) {
    var style = 'width:' + slot.width + ';height:' + slot.height + ';z-index:' + slot.z + ';' +
      'transform:rotate(' + slot.rotate + ');' +
      (slot.top ? 'top:' + slot.top + ';' : '') + (slot.bottom ? 'bottom:' + slot.bottom + ';' : '') +
      (slot.left ? 'left:' + slot.left + ';' : '') + (slot.right ? 'right:' + slot.right + ';' : '');
    var letter = (item.domain || item.title || '?').trim().charAt(0).toUpperCase();
    var c = colorFor(item.domain || item.url);
    if (item.image) {
      return '<div class="aw-tabs-tile" style="' + style + ';background:' + c + '22">' +
        '<img src="' + escapeHtml(item.image) + '" alt="" loading="lazy" ' +
        'onerror="this.style.display=\'none\';this.parentElement.textContent=' + JSON.stringify(letter) + ';this.parentElement.style.color=' + JSON.stringify(c) + ';this.parentElement.style.display=\'flex\';this.parentElement.style.alignItems=\'center\';this.parentElement.style.justifyContent=\'center\';this.parentElement.style.fontWeight=600">' +
        '</div>';
    }
    return '<div class="aw-tabs-tile aw-tabs-fallback" style="' + style + ';background:' + c + '22;color:' + c + '">' +
      escapeHtml(letter) + '</div>';
  }

  function widgetHtml(items) {
    if (!items.length) {
      return '<div class="aw-tabs-empty">' +
        '<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4V3z" stroke-linejoin="round"/></svg>' +
        '<span>Guardados</span></div>';
    }
    var tiles = items.slice(0, MAX_TILES).map(function (it, i) { return tileHtml(it, SLOTS[i]); }).join('');
    return '<div class="aw-tabs-accent"></div>' + tiles;
  }

  function renderAll() {
    var items = getAll();
    var els = document.querySelectorAll('[data-aw-tabs]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      el.innerHTML = widgetHtml(items);
      el.title = items.length
        ? items.length + (items.length === 1 ? ' separador guardado' : ' separadores guardados')
        : 'Ainda sem tabs guardadas';
      if (!el.hasAttribute('data-aw-tabs-bound')) {
        el.setAttribute('data-aw-tabs-bound', '1');
        el.addEventListener('click', function () { window.location.href = 'guardados.html'; });
      }
    }
  }

  // ---------------------------------------------------------------------
  // Relógio da barra lateral
  // ---------------------------------------------------------------------
  function tickClock() {
    var now = new Date();
    var h = String(now.getHours()).padStart(2, '0');
    var m = String(now.getMinutes()).padStart(2, '0');
    var s = String(now.getSeconds()).padStart(2, '0');
    var text = h + ':' + m + ':' + s;
    var els = document.querySelectorAll('[data-aw-clock]');
    for (var i = 0; i < els.length; i++) els[i].textContent = text;
  }

  document.addEventListener('DOMContentLoaded', function () {
    renderAll();
    tickClock();
    setInterval(tickClock, 1000);
  });

  // Outro separador guardou/removeu algo — mantém o mosaico atual.
  window.addEventListener('storage', function (e) {
    if (e.key === STORAGE_KEY) renderAll();
  });

  window.AwTabs = { getAll: getAll, isSaved: isSaved, toggle: toggle, remove: remove, render: renderAll };
})();
