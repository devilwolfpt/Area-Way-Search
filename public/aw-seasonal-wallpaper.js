(function () {
  'use strict';

  var WALLPAPER_URL = 'https://devilwolfpt.github.io/themes/v1/especial/natal/index.html';
  var STYLE_ID = 'aw-seasonal-wallpaper-style';
  var FRAME_ID = 'aw-seasonal-wallpaper';
  var root = document.documentElement;
  var frame = null;
  var style = null;

  function isChristmasSeason() {
    var chosen;
    try { chosen = localStorage.getItem('aw-cena') || ''; } catch (error) {}
    if (chosen) return chosen === 'natal';
    return new Date().getMonth() === 11;
  }

  function hasCustomBackground() {
    return !!root.style.getPropertyValue('--bg-img');
  }

  function removeWallpaper() {
    root.classList.remove('aw-natal-wallpaper');
    if (frame) {
      frame.remove();
      frame = null;
    }
    if (style) {
      style.remove();
      style = null;
    }
  }

  function applyWallpaper() {
    if (!isChristmasSeason() || hasCustomBackground()) {
      removeWallpaper();
      return;
    }

    root.classList.add('aw-natal-wallpaper');
    if (!style) {
      style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent =
        'html.aw-natal-wallpaper body{background:transparent!important;background-image:none!important}' +
        'html.aw-natal-wallpaper body::before,html.aw-natal-wallpaper body::after{display:none!important}' +
        'html.aw-natal-wallpaper #aw-mar{display:none!important}' +
        'html.aw-natal-wallpaper #aw-seasonal-wallpaper{position:fixed;inset:0;width:100%;height:100%;' +
        'height:100dvh;border:0;z-index:0}' +
        'html.aw-natal-wallpaper .aw-shell{position:relative;z-index:1;pointer-events:none}' +
        'html.aw-natal-wallpaper .aw-shell :is(a,button,input,select,textarea,summary,label,[role],[tabindex],' +
        '[contenteditable],[data-aw-tabs],[data-aw-peca],[data-tab],[data-q],[data-url],[data-cat],[data-action],' +
        '.aw-logo,.aw-nav-item,.aw-theme-toggle,.aw-tabs-preview,.aw-at-alvo,.awctx-item,.awctx-b,.awwp,' +
        '.aw-ed-pega,.ex-card,.ex-chip,.sv-title,.g-title,.g-tools-btn,.g-topnews-card,.g-ent-card,' +
        '.g-know-more,.g-img-card,.g-avatar,.g-pag span){pointer-events:auto}';
      document.head.appendChild(style);
    }
    if (!frame) {
      frame = document.createElement('iframe');
      frame.id = FRAME_ID;
      frame.title = 'Wallpaper animado de Natal';
      frame.src = WALLPAPER_URL;
      frame.allow = 'fullscreen';
      frame.setAttribute('aria-hidden', 'true');
      frame.tabIndex = -1;
      document.body.insertBefore(frame, document.body.firstChild);
    }
  }

  applyWallpaper();
  window.AwSeasonalWallpaper = { apply: applyWallpaper, remove: removeWallpaper };
  if (window.AwConfig && typeof window.AwConfig.onChange === 'function') {
    window.AwConfig.onChange(applyWallpaper);
  }
}());
