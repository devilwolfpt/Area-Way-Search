(() => {
  'use strict';

  const allowedHost = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (!allowedHost) return;

  window.addEventListener('message', event => {
    const message = event.data;
    if (event.source !== window || !message || message.source !== 'aw-browser-ai-page') return;
    if (!['probe', 'request'].includes(message.type) || typeof message.requestId !== 'string') return;

    let port;
    try {
      port = chrome.runtime.connect({ name: 'aw-browser-ai' });
    } catch (error) {
      return;
    }
    port.onMessage.addListener(packet => {
      if (!packet || packet.requestId !== message.requestId) return;
      window.postMessage({
        source: 'aw-browser-ai-extension',
        requestId: message.requestId,
        event: packet.event,
      }, location.origin);
      if (packet.event && ['probe', 'done', 'error'].includes(packet.event.type)) port.disconnect();
    });
    port.onDisconnect.addListener(() => {
      if (message.type === 'request') {
        window.postMessage({
          source: 'aw-browser-ai-extension',
          requestId: message.requestId,
          event: { type: 'error', error: 'A liga\u00e7\u00e3o \u00e0 extens\u00e3o de IA foi interrompida.' },
        }, location.origin);
      }
    });
    port.postMessage({
      type: message.type,
      requestId: message.requestId,
      payload: message.payload || null,
    });
  });
})();
