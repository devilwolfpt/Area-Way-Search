(function () {
  'use strict';

  var IDLE_MS = 60 * 1000;
  var shell = document.querySelector('.aw-shell');
  var lock = document.getElementById('home-idle-lock');
  var lockButton = document.getElementById('home-idle-lock-button');
  var clock = document.getElementById('home-idle-lock-time');
  if (!shell || !lock || !lockButton || !clock) return;

  var timer = null;
  var clockTimer = null;
  var locked = false;
  var lastActivity = Date.now();
  var previousFocus = null;
  var root = document.documentElement;

  function updateClock() {
    clock.textContent = new Intl.DateTimeFormat(
      document.documentElement.lang || navigator.language,
      { hour: '2-digit', minute: '2-digit', second: '2-digit' }
    ).format(new Date());
  }

  function lockScreen() {
    if (locked) return;
    locked = true;
    previousFocus = document.activeElement;
    shell.inert = true;
    root.classList.add('home-idle-locked');
    lock.hidden = false;
    updateClock();
    clockTimer = window.setInterval(updateClock, 1000);
    lockButton.focus({ preventScroll: true });
  }

  function scheduleLock() {
    window.clearTimeout(timer);
    if (locked) return;
    var remaining = IDLE_MS - (Date.now() - lastActivity);
    if (remaining <= 0) {
      lockScreen();
      return;
    }
    timer = window.setTimeout(scheduleLock, remaining);
  }

  function unlock() {
    locked = false;
    window.clearInterval(clockTimer);
    clockTimer = null;
    lock.hidden = true;
    root.classList.remove('home-idle-locked');
    shell.inert = false;
    lastActivity = Date.now();
    if (previousFocus && document.contains(previousFocus) && previousFocus.focus) {
      previousFocus.focus({ preventScroll: true });
    }
    previousFocus = null;
    scheduleLock();
  }

  function onActivity(event) {
    if (locked) {
      if (event.type !== 'click' && event.type !== 'keydown' && event.type !== 'wheel') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      unlock();
      return;
    }
    lastActivity = Date.now();
    scheduleLock();
  }

  ['click', 'keydown', 'wheel', 'pointerdown', 'touchstart', 'mousemove', 'scroll', 'input']
    .forEach(function (type) {
      document.addEventListener(type, onActivity, true);
    });

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') scheduleLock();
  });

  scheduleLock();
}());
