(function () {
  'use strict';

  var IDLE_MS = 60 * 1000;
  var DISABLED_KEY = 'aw-idle-lock-disabled';
  var root = document.documentElement;
  var prompt = document.getElementById('home-idle-prompt');
  var disableButton = document.getElementById('home-idle-prompt-yes');
  var keepButton = document.getElementById('home-idle-prompt-no');
  var errorMessage = document.getElementById('home-idle-prompt-error');
  var clock = document.querySelector('[data-aw-clock]');
  if (!document.querySelector('.aw-shell') || !clock ||
      !prompt || !disableButton || !keepButton || !errorMessage) return;

  try {
    if (window.localStorage.getItem(DISABLED_KEY) === '1') return;
  } catch (error) {
    console.error('Could not read the inactivity-lock preference.', error);
  }

  var timer = null;
  var lastActivity = Date.now();
  var locked = false;
  var clockParent = null;
  var clockNextSibling = null;

  function showClockInCorner() {
    clockParent = clock.parentNode;
    clockNextSibling = clock.nextSibling;
    clock.classList.add('home-idle-clock-visible');
    document.body.appendChild(clock);
  }

  function restoreClock() {
    if (!clockParent || !document.contains(clockParent)) return;
    clock.classList.remove('home-idle-clock-visible');
    if (clockNextSibling && clockNextSibling.parentNode === clockParent) {
      clockParent.insertBefore(clock, clockNextSibling);
    } else {
      clockParent.appendChild(clock);
    }
    clockParent = null;
    clockNextSibling = null;
  }

  function showClockOnly() {
    locked = true;
    root.classList.add('home-idle-locked');
    showClockInCorner();
    prompt.hidden = false;
  }

  function restartIdleTimer() {
    window.clearTimeout(timer);
    locked = false;
    root.classList.remove('home-idle-locked');
    restoreClock();
    prompt.hidden = true;
    errorMessage.hidden = true;
    lastActivity = Date.now();
    timer = window.setTimeout(showClockOnly, IDLE_MS);
  }

  function handleActivity(event) {
    if (locked) {
      if (prompt.contains(event.target)) return;
      if (event.type !== 'click' && event.type !== 'keydown' &&
          event.type !== 'pointerdown' && event.type !== 'touchstart') return;
    }
    restartIdleTimer();
  }

  function disableLock() {
    try {
      window.localStorage.setItem(DISABLED_KEY, '1');
    } catch (error) {
      console.error('Could not save the inactivity-lock preference.', error);
      errorMessage.hidden = false;
      return;
    }
    window.clearTimeout(timer);
    locked = false;
    root.classList.remove('home-idle-locked');
    restoreClock();
    prompt.hidden = true;
  }

  keepButton.addEventListener('click', function () {
    prompt.hidden = true;
  });
  disableButton.addEventListener('click', disableLock);

  ['click', 'keydown', 'wheel', 'pointerdown', 'touchstart', 'mousemove', 'scroll', 'input']
    .forEach(function (type) {
      document.addEventListener(type, handleActivity, true);
    });

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && !locked) {
      var remaining = IDLE_MS - (Date.now() - lastActivity);
      window.clearTimeout(timer);
      if (remaining <= 0) showClockOnly();
      else timer = window.setTimeout(showClockOnly, remaining);
    }
  });

  restartIdleTimer();
}());
