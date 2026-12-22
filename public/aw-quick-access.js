(function () {
  'use strict';

  var root = document.documentElement;
  var panel = document.getElementById('home-quick-access');
  var input = document.getElementById('home-input');
  var form = document.getElementById('home-form');
  var results = document.getElementById('home-quick-results');
  var toolsButton = document.getElementById('home-quick-tools');
  var toolsPanel = document.getElementById('home-quick-tools-panel');
  var closeButton = document.getElementById('home-quick-close');
  var categories = document.getElementById('home-quick-categories');
  var sizeSelect = document.getElementById('home-image-size');
  var colorSelect = document.getElementById('home-image-color');
  var typeSelect = document.getElementById('home-image-type');
  if (!panel || !input || !form || !results) return;

  var timer = null;
  var request = null;
  var sequence = 0;
  var tab = 'web';
  var view = 'quick';
  var suggestionsEnabled = true;
  var quickEnabled = true;
  var quickSide = 'right';
  var suggestionSide = 'left';
  var mobileLayout = false;
  var cache = new Map();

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
    return form.classList.contains('home-form-composer') ||
      localStorage.getItem('aw-modo-ia') === '1';
  }

  function normalSearchActive() {
    return !form.classList.contains('home-form-composer') &&
      localStorage.getItem('aw-modo-ia') !== '1';
  }

  function closePanel() {
    if (request) request.abort();
    clearTimeout(timer);
    panel.classList.remove('aw-open');
    panel.hidden = true;
    root.classList.remove('home-ai-quick-active');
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

  function renderSuggestions(list) {
    var suggestions = Array.isArray(list) ? list : [];
    if (!suggestions.length) { renderEmpty(); return; }
    results.innerHTML = '<div class="home-quick-list">' + suggestions.slice(0, 10).map(function (text) {
      return '<button type="button" class="home-quick-suggestion" data-suggestion="' +
        escapeHtml(text) + '">' + escapeHtml(text) + '</button>';
    }).join('') + '</div>';
  }

  function positionPanel() {
    panel.style.position = 'relative';
    panel.style.left = 'auto';
    panel.style.right = 'auto';
    panel.style.top = 'auto';
    panel.style.bottom = 'auto';
    panel.style.transform = 'none';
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
    if (!quickEnabled || !normalSearchActive() || query.length < 2) {
      closePanel();
      return;
    }

    panel.hidden = false;
    panel.classList.add('aw-open');
    root.classList.add('home-ai-quick-active');
    if (window.homeSuggest && typeof window.homeSuggest.close === 'function') window.homeSuggest.close();
    var oldSuggestions = document.querySelector('.aw-sg');
    if (oldSuggestions) oldSuggestions.classList.remove('aw-sg-show');
    positionPanel();
    var effectiveTab = view === 'suggestions' ? 'suggestions' : tab;
    var cacheKey = effectiveTab + '|' + query.toLowerCase() + '|' + (effectiveTab === 'images' ? filterValue() : '');
    var cached = cache.get(cacheKey);
    if (cached) {
      if (effectiveTab === 'suggestions') renderSuggestions(cached.suggestions);
      else renderResults(cached);
      return;
    }
    renderLoading();
    if (request) request.abort();
    request = new AbortController();
    var seq = ++sequence;
    var geo = window.AwConfig && AwConfig.detectGeo ? AwConfig.detectGeo() : null;
    var params = new URLSearchParams({
      query: query,
      tab: effectiveTab,
      start: '0',
      lean: '1',
    });
    if (geo && geo.cc) params.set('cc', geo.cc);
    if (geo && geo.mkt) params.set('mkt', geo.mkt);
    if (effectiveTab === 'images' && filterValue()) params.set('filter', filterValue());

    if (effectiveTab === 'suggestions') {
      params.delete('tab');
      params.delete('start');
      params.delete('lean');
      params.set('q', query);
      fetch('/.netlify/functions/suggest?' + params.toString(), { signal: request.signal })
        .then(function (response) { return response.json(); })
        .then(function (data) {
          if (seq !== sequence) return;
          var suggestions = data && Array.isArray(data.suggestions) ? data.suggestions : [];
          if (cache.size >= 30) cache.delete(cache.keys().next().value);
          cache.set(cacheKey, { suggestions: suggestions });
          renderSuggestions(suggestions);
        })
        .catch(function (error) { if (error && error.name === 'AbortError') return; renderEmpty(); });
      return;
    }

    fetch('/.netlify/functions/search?' + params.toString(), { signal: request.signal })
      .then(function (response) { return response.json(); })
      .then(function (data) {
        if (seq !== sequence) return;
        if (cache.size >= 30) cache.delete(cache.keys().next().value);
        cache.set(cacheKey, data);
        renderResults(data);
      })
      .catch(function (error) { if (error && error.name === 'AbortError') return; renderEmpty(); });
  }

  function scheduleFetch() {
    clearTimeout(timer);
    timer = setTimeout(fetchResults, view === 'suggestions' ? 120 : 420);
  }

  function setTab(nextTab) {
    tab = nextTab;
    var outerTabs = document.querySelectorAll('.home-tab');
    var quickCategories = categories ? categories.querySelectorAll('button') : [];
    for (var i = 0; i < outerTabs.length; i++) {
      outerTabs[i].setAttribute('aria-pressed', outerTabs[i].getAttribute('data-tab') === tab ? 'true' : 'false');
    }
    for (var j = 0; j < quickCategories.length; j++) {
      quickCategories[j].setAttribute('aria-pressed', quickCategories[j].getAttribute('data-tab') === tab ? 'true' : 'false');
    }
    if (toolsButton) toolsButton.hidden = view !== 'quick' || tab !== 'images';
    if (toolsPanel) toolsPanel.hidden = view !== 'quick' || tab !== 'images';
    scheduleFetch();
  }

  document.querySelectorAll('.home-quick-tabs button').forEach(function (button) {
    button.addEventListener('click', function () {
      view = button.getAttribute('data-view') || 'quick';
      document.querySelectorAll('.home-quick-tabs button').forEach(function (tabButton) {
        tabButton.setAttribute('aria-selected', tabButton === button ? 'true' : 'false');
      });
      if (categories) categories.hidden = view !== 'quick';
      if (toolsButton) toolsButton.hidden = view !== 'quick' || tab !== 'images';
      if (view === 'suggestions') {
        var oldSuggestions = document.querySelector('.aw-sg');
        if (oldSuggestions) oldSuggestions.classList.remove('aw-sg-show');
        if (window.homeSuggest && typeof window.homeSuggest.close === 'function') window.homeSuggest.close();
      }
      scheduleFetch();
    });
  });
  if (categories) {
    categories.querySelectorAll('button').forEach(function (button) {
      button.addEventListener('click', function () {
        setTab(button.getAttribute('data-tab'));
        try { localStorage.setItem('aw-tab-inicial', tab); } catch (error) {}
      });
    });
  }

  if (toolsButton) {
    toolsButton.addEventListener('click', function () {
      toolsPanel.hidden = !toolsPanel.hidden;
    });
  }
  if (closeButton) closeButton.addEventListener('click', closePanel);
  [sizeSelect, colorSelect, typeSelect].forEach(function (select) {
    if (select) select.addEventListener('change', scheduleFetch);
  });
  results.addEventListener('click', function (event) {
    var suggestion = event.target.closest ? event.target.closest('.home-quick-suggestion') : null;
    if (!suggestion) return;
    input.value = suggestion.getAttribute('data-suggestion') || '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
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
      closePanel();
    }
  });

  var observer = new MutationObserver(function () {
    readSettings();
    if (!normalSearchActive()) {
      closePanel();
    } else if (input.value.trim().length >= 2) {
      scheduleFetch();
    }
  });
  observer.observe(form, { attributes: true, attributeFilter: ['class'] });
  window.addEventListener('storage', readSettings);
  window.addEventListener('resize', positionPanel);

  readSettings();
}());
