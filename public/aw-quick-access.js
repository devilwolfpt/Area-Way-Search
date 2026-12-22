(function () {
  'use strict';

  var root = document.documentElement;
  var panel = document.getElementById('home-quick-access');
  var input = document.getElementById('home-input');
  var form = document.getElementById('home-form');
  var results = document.getElementById('home-quick-results');
  var toolsButton = document.getElementById('home-quick-tools');
  var toolsPanel = document.getElementById('home-quick-tools-panel');
  var sizeSelect = document.getElementById('home-image-size');
  var colorSelect = document.getElementById('home-image-color');
  var typeSelect = document.getElementById('home-image-type');
  if (!panel || !input || !form || !results) return;

  var timer = null;
  var request = null;
  var sequence = 0;
  var tab = 'web';
  var suggestionsEnabled = true;
  var quickEnabled = true;
  var quickSide = 'right';
  var suggestionSide = 'left';
  var mobileLayout = false;

  function readSettings() {
    try {
      quickEnabled = localStorage.getItem('aw-quick-access') !== '0';
      suggestionsEnabled = localStorage.getItem('aw-suggestions') !== '0';
      quickSide = localStorage.getItem('aw-quick-side') === 'left' ? 'left' : 'right';
      suggestionSide = localStorage.getItem('aw-suggestions-side') === 'right' ? 'right' : 'left';
      if (quickSide === suggestionSide) suggestionSide = quickSide === 'left' ? 'right' : 'left';
      mobileLayout = localStorage.getItem('aw-popup-layout') === 'mobile';
      root.classList.toggle('home-ai-quick-layout-mobile', mobileLayout);
    } catch (error) {}
    panel.classList.toggle('aw-side-left', !mobileLayout && quickSide === 'left');
    panel.classList.toggle('aw-side-right', !mobileLayout && quickSide === 'right');
  }

  function aiActive() {
    return form.classList.contains('home-form-composer') &&
      localStorage.getItem('aw-modo-ia') === '1';
  }

  function escapeHtml(value) {
    return String(value || '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function domainOf(url) {
    try { return new URL(url).hostname.replace(/^www\./, '') || 'Resultado'; }
    catch (error) { return 'Resultado'; }
  }

  function filterValue() {
    if (tab !== 'images') return '';
    return [sizeSelect && sizeSelect.value, colorSelect && colorSelect.value, typeSelect && typeSelect.value]
      .filter(Boolean).join('');
  }

  function renderLoading() {
    results.innerHTML = '<div class="home-quick-empty">A pesquisar…</div>';
  }

  function renderEmpty() {
    results.innerHTML = '<div class="home-quick-empty">Sem resultados rápidos para esta pesquisa.</div>';
  }

  function renderResults(data) {
    var list = data && Array.isArray(data.results) ? data.results : [];
    if (!list.length) { renderEmpty(); return; }

    if (tab === 'images') {
      results.innerHTML = '<div class="home-quick-images">' + list.slice(0, 9).map(function (item) {
        var url = item.image_url || item.thumbnail || item.url || '';
        if (!url) return '';
        return '<a class="home-quick-image" href="' + escapeHtml(item.url || url) +
          '" target="_blank" rel="noopener" title="' + escapeHtml(item.title || 'Imagem') +
          '"><img src="' + escapeHtml(url) + '" alt="' + escapeHtml(item.title || '') +
          '" loading="lazy"></a>';
      }).join('') + '</div>';
      return;
    }

    results.innerHTML = '<div class="home-quick-list">' + list.slice(0, 8).map(function (item) {
      var url = item.url || '';
      if (!url) return '';
      return '<a class="home-quick-result" href="' + escapeHtml(url) +
        '" target="_blank" rel="noopener"><span class="home-quick-result-domain">' +
        escapeHtml(domainOf(url)) + '</span><span class="home-quick-result-title">' +
        escapeHtml(item.title || url) + '</span><span class="home-quick-result-snippet">' +
        escapeHtml(item.snippet || item.description || '') + '</span></a>';
    }).join('') + '</div>';
  }

  function fetchResults() {
    var query = input.value.trim();
    if (!quickEnabled || !aiActive() || query.length < 2) {
      panel.classList.remove('aw-open');
      root.classList.remove('home-ai-quick-active');
      return;
    }

    panel.classList.add('aw-open');
    root.classList.add('home-ai-quick-active');
    renderLoading();
    if (request) request.abort();
    request = new AbortController();
    var seq = ++sequence;
    var geo = window.AwConfig && AwConfig.detectGeo ? AwConfig.detectGeo() : null;
    var params = new URLSearchParams({
      query: query,
      tab: tab,
      start: '0',
      lean: '1',
    });
    if (geo && geo.cc) params.set('cc', geo.cc);
    if (geo && geo.mkt) params.set('mkt', geo.mkt);
    if (tab === 'images' && filterValue()) params.set('filter', filterValue());

    fetch('/.netlify/functions/search?' + params.toString(), { signal: request.signal })
      .then(function (response) { return response.json(); })
      .then(function (data) { if (seq === sequence) renderResults(data); })
      .catch(function (error) { if (error && error.name === 'AbortError') return; renderEmpty(); });
  }

  function scheduleFetch() {
    clearTimeout(timer);
    timer = setTimeout(fetchResults, 420);
  }

  function setTab(nextTab) {
    tab = nextTab;
    var outerTabs = document.querySelectorAll('.home-tab');
    var quickTabs = document.querySelectorAll('.home-quick-tabs button');
    for (var i = 0; i < outerTabs.length; i++) {
      outerTabs[i].setAttribute('aria-pressed', outerTabs[i].getAttribute('data-tab') === tab ? 'true' : 'false');
    }
    for (var j = 0; j < quickTabs.length; j++) {
      quickTabs[j].setAttribute('aria-pressed', quickTabs[j].getAttribute('data-tab') === tab ? 'true' : 'false');
    }
    if (toolsButton) toolsButton.hidden = tab !== 'images';
    if (toolsPanel) toolsPanel.hidden = tab !== 'images';
    scheduleFetch();
  }

  document.querySelectorAll('.home-quick-tabs button').forEach(function (button) {
    button.addEventListener('click', function () {
      var nextTab = button.getAttribute('data-tab');
      var outer = document.querySelector('.home-tab[data-tab="' + nextTab + '"]');
      if (outer) outer.click();
      else setTab(nextTab);
      try { localStorage.setItem('aw-tab-inicial', tab); } catch (error) {}
    });
  });

  if (toolsButton) {
    toolsButton.addEventListener('click', function () {
      toolsPanel.hidden = !toolsPanel.hidden;
    });
  }
  [sizeSelect, colorSelect, typeSelect].forEach(function (select) {
    if (select) select.addEventListener('change', scheduleFetch);
  });
  document.querySelectorAll('.home-tab').forEach(function (button) {
    button.addEventListener('click', function () { setTab(button.getAttribute('data-tab')); });
  });

  input.addEventListener('input', scheduleFetch);
  input.addEventListener('blur', function () {
    setTimeout(function () {
      if (!panel.contains(document.activeElement)) {
        // mantém o acesso rápido enquanto escreve; só fecha em outro modo
      }
    }, 80);
  });
  input.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') {
      panel.classList.remove('aw-open');
      root.classList.remove('home-ai-quick-active');
    }
  });

  var observer = new MutationObserver(function () {
    readSettings();
    if (!aiActive()) {
      panel.classList.remove('aw-open');
      root.classList.remove('home-ai-quick-active');
    } else if (input.value.trim().length >= 2) {
      scheduleFetch();
    }
  });
  observer.observe(form, { attributes: true, attributeFilter: ['class'] });
  window.addEventListener('storage', readSettings);

  readSettings();
}());
