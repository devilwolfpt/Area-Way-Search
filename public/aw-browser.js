/* aw-browser.js — abertura de páginas no separador atual */
(function () {
  'use strict';

  function pareceURL(v) {
    return /^https?:\/\//i.test(v) || /^[\w-]+(\.[\w-]+)+(\/|$|\?|:)/.test(v) || /^localhost(:|\/|$)/.test(v);
  }

  function normalize(v) {
    v = String(v || '').trim();
    if (/^https?:\/\//i.test(v)) return v;
    if (pareceURL(v)) return 'https://' + v;
    return location.origin + '/aw-search.html?q=' + encodeURIComponent(v);
  }

  function open(url) {
    if (url) location.assign(String(url));
  }

  window.AwBrowser = {
    open: open,
    pareceURL: pareceURL,
    normalizar: normalize,
    current: function () { return location.href; }
  };
})();
