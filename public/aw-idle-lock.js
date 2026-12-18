(function () {
  'use strict';

  var IDLE_MS = 60 * 1000;
  var root = document.documentElement;
  if (!document.querySelector('.aw-shell') || !document.querySelector('[data-aw-clock]')) return;

  var timer = null;
  var lastActivity = Date.now();
  var locked = false;

  function showClockOnly() {
    locked = true;
    root.classList.add('home-idle-locked');
  }

  function resetIdleTimer() {
    window.clearTimeout(timer);
    if (locked) {
      locked = false;
      root.classList.remove('home-idle-locked');
    }

    lastActivity = Date.now();
    timer = window.setTimeout(showClockOnly, IDLE_MS);
  }

  ['click', 'keydown', 'wheel', 'pointerdown', 'touchstart', 'mousemove', 'scroll', 'input']
    .forEach(function (type) {
      document.addEventListener(type, resetIdleTimer, true);
    });

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') {
      var remaining = IDLE_MS - (Date.now() - lastActivity);
      window.clearTimeout(timer);
      if (remaining <= 0) showClockOnly();
      else timer = window.setTimeout(showClockOnly, remaining);
    }
  });

  resetIdleTimer();
}());
