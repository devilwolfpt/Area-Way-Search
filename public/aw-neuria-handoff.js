(function (global) {
  function send(payload) {
    let targetUrl = 'http://127.0.0.1:5174/';
    try { targetUrl = global.localStorage.getItem('aw-neuria-site-url') || targetUrl; } catch (error) {}
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    const base64 = global.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const cleanTarget = targetUrl.replace(/#.*$/, '');
    const handoffUrl = base64.length < 14000
      ? cleanTarget + '#/?handoff=' + encodeURIComponent(base64)
      : cleanTarget + '#/';
    const chatWindow = global.open(handoffUrl, '_blank');
    const channel = typeof global.BroadcastChannel !== 'undefined'
      ? new global.BroadcastChannel('areaway-ai-bridge')
      : null;
    const relay = function () {
      try {
        if (chatWindow) chatWindow.postMessage({ type: 'areaway:handoff', payload }, '*');
      } catch (error) {}
      if (channel) channel.postMessage({ type: 'areaway:handoff', payload });
    };
    const onReady = function (event) {
      if (event.data && event.data.type === 'neuria:ready') {
        relay();
        global.removeEventListener('message', onReady);
        if (channel) channel.close();
      }
    };
    global.addEventListener('message', onReady);
    if (channel) channel.onmessage = function (event) {
      if (event.data && event.data.type === 'neuria:ready') relay();
    };
    global.setTimeout(relay, 800);
    global.setTimeout(function () {
      global.removeEventListener('message', onReady);
      if (channel) channel.close();
    }, 15000);
  }

  global.AwNeuriaHandoff = Object.freeze({ send });
})(window);
