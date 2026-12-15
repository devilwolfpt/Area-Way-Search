(() => {
  'use strict';

  const hash = new URLSearchParams(location.hash.slice(1));
  const conversationId = hash.get('aw_session');
  const provider = hash.get('aw_provider') === 'chatgpt' ? 'chatgpt' : 'google';
  const initialQuery = hash.get('aw_query') || '';
  if (!conversationId) return;

  let latestText = '';
  let latestSources = [];
  let timer = 0;
  let checkTimer = 0;
  let lastSentAt = 0;
  let initialSubmitting = false;
  let initialSubmitted = !initialQuery;
  const startedAt = Date.now();

  function readAnswer() {
    let container = null;
    if (provider === 'chatgpt') {
      const answers = [...document.querySelectorAll('[data-message-author-role="assistant"]')]
        .filter(el => (el.innerText || '').trim().length > 0);
      container = answers[answers.length - 1] || null;
    } else {
      const selectors = [
        'div[data-subtree="aimfl"]', 'div[data-subtree="aimc"]',
        'div[data-async-context] div[data-subtree]', '#im-box', 'div[jsname="txFAF"]',
      ];
      const visible = element => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return rect.width > 40 && rect.height > 20 && style.display !== 'none' && style.visibility !== 'hidden';
      };
      for (const selector of selectors) {
        const found = [...document.querySelectorAll(selector)].filter(el => visible(el) && (el.innerText || '').trim().length > 40);
        if (found.length) { container = found[found.length - 1]; break; }
      }
    }
    if (!container) return { text: '', sources: [] };
    const sources = [];
    const seen = new Set();
    for (const link of container.querySelectorAll('a[href]')) {
      try {
        const url = new URL(link.href, location.href);
        const target = url.searchParams.get('url') || url.searchParams.get('q');
        if (target && /^https?:\/\//i.test(target)) url.href = target;
        if (!/^https?:$/.test(url.protocol) || /(^|\.)google\./i.test(url.hostname) ||
            url.hostname === 'chatgpt.com' || seen.has(url.href)) continue;
        seen.add(url.href);
        sources.push({ title: (link.innerText || link.getAttribute('aria-label') || url.hostname).trim(), url: url.href });
        if (sources.length === 8) break;
      } catch (error) {}
    }
    return { text: (container.innerText || '').trim(), sources };
  }

  function findComposer() {
    if (provider === 'chatgpt') {
      return document.querySelector('[data-testid="prompt-textarea"]') ||
        document.querySelector('[contenteditable="true"][role="textbox"]') ||
        document.querySelector('[contenteditable="true"]');
    }
    const plates = [...document.querySelectorAll('[data-xid="aim-mars-input-plate"]')];
    const plate = plates[plates.length - 1] || document;
    const fields = [...plate.querySelectorAll('textarea')];
    return fields[fields.length - 1] || [...document.querySelectorAll('textarea')].at(-1) || null;
  }

  async function submitText(text) {
    const field = findComposer();
    if (!field) return false;
    field.focus();
    if (field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement) {
      const setter = Object.getOwnPropertyDescriptor(field.constructor.prototype, 'value').set;
      setter.call(field, text);
      field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
    } else {
      field.textContent = '';
      field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContent' }));
      document.execCommand('insertText', false, text);
      if ((field.innerText || '').trim() !== text) field.textContent = text;
      field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
    }
    await new Promise(resolve => setTimeout(resolve, 120));
    const send = provider === 'chatgpt'
      ? document.querySelector('button[data-testid="send-button"]') ||
        document.querySelector('button[data-testid="composer-submit-button"]') ||
        [...document.querySelectorAll('button')].find(button => /send|enviar/i.test(button.getAttribute('aria-label') || ''))
      : document.querySelector('[data-xid="aim-mars-input-plate"] button[data-xid="input-plate-send-button"]');
    if (send && !send.disabled) send.click();
    else field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
    latestText = '';
    latestSources = [];
    lastSentAt = Date.now();
    return true;
  }

  function sendState(data) {
    chrome.runtime.sendMessage(Object.assign({ type: 'aw-browser-ai-page', conversationId }, data));
  }

  async function checkPage() {
    if (provider === 'google' && location.pathname.startsWith('/sorry/')) {
      sendState({ blocked: true, blockedReason: 'O Google apresentou uma verificacao de trafego.' });
      clearInterval(timer);
      return;
    }
    if (provider === 'chatgpt' && /\/auth\/login|\/auth\/signup/.test(location.pathname)) {
      sendState({ blocked: true, blockedReason: 'Inicia sessao no ChatGPT neste Chrome e tenta novamente.' });
      clearInterval(timer);
      return;
    }
    if (provider === 'chatgpt' && !initialSubmitted && !initialSubmitting) {
      initialSubmitting = true;
      const sent = await submitText(initialQuery);
      initialSubmitting = false;
      if (sent) {
        initialSubmitted = true;
        hash.delete('aw_query');
        history.replaceState(null, '', location.pathname + location.search + '#' + hash.toString());
      }
    }
    const answer = readAnswer();
    if (answer.text !== latestText) {
      latestText = answer.text;
      latestSources = answer.sources;
      sendState({ text: latestText, sources: latestSources });
    } else if (latestText.length >= 24 && Date.now() - lastSentAt > 900) {
      lastSentAt = Date.now();
      sendState({ text: latestText, sources: latestSources, stable: true });
    }
    if (!latestText && Date.now() > startedAt + 1200 && provider === 'google') {
      const body = (document.body && document.body.innerText || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      if (body.includes('unusual traffic') || body.includes('traffic from your computer network') ||
          body.includes('trafego fora do comum') || body.includes('nossos sistemas detectaram') ||
          body.includes('os nossos sistemas detetaram')) {
        sendState({ blocked: true, blockedReason: 'O Google apresentou uma verificacao de trafego.' });
        clearInterval(timer);
      }
    }
  }

  const observer = new MutationObserver(() => {
    clearTimeout(checkTimer);
    checkTimer = setTimeout(checkPage, 100);
  });
  if (document.body) observer.observe(document.body, { childList: true, characterData: true, subtree: true });
  timer = setInterval(checkPage, 900);
  checkPage();

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || message.conversationId !== conversationId) return;
    if (message.type === 'aw-browser-ai-read') { sendResponse(readAnswer()); return; }
    if (message.type !== 'aw-browser-ai-submit') return;
    submitText(message.text || '').then(sent => {
      if (!sent) sendState({ submitError: 'Nao encontrei a caixa de mensagem no site.' });
      sendResponse({ ok: sent });
    });
    return true;
  });
})();
