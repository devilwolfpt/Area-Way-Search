(function () {
  'use strict';

  var IDLE_MS = 60 * 1000;
  var DISABLED_KEY = 'aw-idle-lock-disabled';
  var root = document.documentElement;
  var shell = document.querySelector('.aw-shell');
  var lockButton = document.getElementById('home-lock-button');
  var clock = document.getElementById('home-idle-center-clock');
  var prompt = document.getElementById('home-idle-prompt');
  var disableButton = document.getElementById('home-idle-prompt-yes');
  var keepButton = document.getElementById('home-idle-prompt-no');
  var errorMessage = document.getElementById('home-idle-prompt-error');
  if (!shell || !lockButton || !clock || !prompt || !disableButton || !keepButton || !errorMessage) return;

  var autoLockDisabled = false;
  try {
    autoLockDisabled = window.localStorage.getItem(DISABLED_KEY) === '1';
  } catch (error) {
    console.error('Could not read the inactivity-lock preference.', error);
  }

  var timer = null;
  var clockTimer = null;
  var lastActivity = Date.now();
  var locked = false;

  function updateClock() {
    clock.textContent = new Intl.DateTimeFormat(
      document.documentElement.lang || navigator.language,
      { hour: '2-digit', minute: '2-digit', second: '2-digit' }
    ).format(new Date());
  }

  function showLock() {
    if (locked) return;
    window.clearTimeout(timer);
    locked = true;
    root.classList.add('home-idle-locked');
    clock.hidden = false;
    updateClock();
    clockTimer = window.setInterval(updateClock, 1000);
    prompt.hidden = false;
  }

  function hideLock() {
    window.clearInterval(clockTimer);
    clockTimer = null;
    locked = false;
    root.classList.remove('home-idle-locked');
    clock.hidden = true;
    prompt.hidden = true;
    errorMessage.hidden = true;
  }

  function scheduleAutoLock() {
    window.clearTimeout(timer);
    if (autoLockDisabled || locked) return;
    var remaining = IDLE_MS - (Date.now() - lastActivity);
    if (remaining <= 0) {
      showLock();
      return;
    }
    timer = window.setTimeout(showLock, remaining);
  }

  function handleActivity(event) {
    if (locked) {
      if (prompt.contains(event.target)) return;
      if (event.type === 'click' || event.type === 'keydown' ||
          event.type === 'pointerdown' || event.type === 'touchstart') {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (prompt.hidden) prompt.hidden = false;
      }
      return;
    }
    lastActivity = Date.now();
    scheduleAutoLock();
  }

  function disableLock() {
    try {
      window.localStorage.setItem(DISABLED_KEY, '1');
    } catch (error) {
      console.error('Could not save the inactivity-lock preference.', error);
      errorMessage.hidden = false;
      return;
    }
    autoLockDisabled = true;
    window.clearTimeout(timer);
    hideLock();
  }

  lockButton.addEventListener('click', showLock);
  keepButton.addEventListener('click', function () {
    prompt.hidden = true;
  });
  disableButton.addEventListener('click', disableLock);

  if (!autoLockDisabled) {
    ['click', 'keydown', 'wheel', 'pointerdown', 'touchstart', 'mousemove', 'scroll', 'input']
      .forEach(function (type) {
        document.addEventListener(type, handleActivity, true);
      });

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && !locked) scheduleAutoLock();
    });

    scheduleAutoLock();
  }
}());
