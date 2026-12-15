'use strict';

const sessions = new Map();

function send(port, requestId, event) {
  try { port.postMessage({ requestId, event }); } catch (error) {}
}

function hashFor(id, provider, query) {
  const hash = new URLSearchParams({ aw_session: id, aw_provider: provider });
  if (query) hash.set('aw_query', query);
  return `#${hash.toString()}`;
}

async function findSession(id) {
  if (sessions.has(id)) return sessions.get(id);
  const key = 'aw-browser-ai:' + id;
  const saved = (await chrome.storage.session.get(key))[key];
  if (!saved) return null;
  try { await chrome.tabs.get(saved.tabId); } catch (error) { return null; }
  const session = { id, tabId: saved.tabId, provider: saved.provider, text: '', sources: [], pending: false, lastChange: 0, port: null, requestId: null };
  sessions.set(id, session);
  return session;
}

async function start(port, requestId, payload) {
  const query = String(payload && payload.query || '').replace(/\s+/g, ' ').trim().slice(0, 400);
  if (!query) { send(port, requestId, { type: 'error', error: 'A pesquisa do Modo IA está vazia.' }); return; }
  const id = crypto.randomUUID();
  const provider = payload && payload.provider === 'chatgpt' ? 'chatgpt' : 'google';
  const url = new URL(provider === 'chatgpt' ? 'https://chatgpt.com/' : 'https://www.google.com/search');
  if (provider === 'google') {
    url.searchParams.set('q', query);
    url.searchParams.set('udm', '50');
    url.searchParams.set('hl', 'pt-PT');
    url.searchParams.set('gl', 'pt');
  }
  url.hash = hashFor(id, provider, provider === 'chatgpt' ? query : '');
  const tab = await chrome.tabs.create({ url: url.href, active: false });
  const session = { id, tabId: tab.id, provider, text: '', sources: [], pending: true, lastChange: Date.now(), port, requestId };
  sessions.set(id, session);
  await chrome.storage.session.set({ ['aw-browser-ai:' + id]: { tabId: tab.id, provider } });
  send(port, requestId, { type: 'accepted', data: { conversationId: id } });
  session.timeout = setTimeout(() => finish(session, 'error', { error: session.provider === 'chatgpt' ? 'O ChatGPT n\u00e3o respondeu em 45 segundos. Verifica a sess\u00e3o no separador em segundo plano.' : 'O Google n\u00e3o respondeu em 45 segundos. Verifica a sess\u00e3o no separador em segundo plano.' }), 45000);
}

async function followUp(port, requestId, payload) {
  const id = String(payload && payload.conversationId || '');
  const text = String(payload && payload.message || '').replace(/\s+/g, ' ').trim().slice(0, 4000);
  const session = await findSession(id);
  if (!session) { send(port, requestId, { type: 'error', error: 'A sess\u00e3o do chat j\u00e1 n\u00e3o est\u00e1 aberta. Faz uma nova pesquisa.' }); return; }
  if (!text) { send(port, requestId, { type: 'error', error: 'Escreve uma mensagem para o modelo de IA.' }); return; }
  session.pending = true;
  session.port = port;
  session.requestId = requestId;
  try {
    const current = await chrome.tabs.sendMessage(session.tabId, { type: 'aw-browser-ai-read', conversationId: id });
    session.previousText = current && current.text || session.text;
  } catch (error) {
    session.previousText = session.text;
  }
  session.text = '';
  session.lastChange = Date.now();
  session.timeout = setTimeout(() => finish(session, 'error', { error: session.provider === 'chatgpt' ? 'O ChatGPT n\u00e3o respondeu em 45 segundos. Verifica a sess\u00e3o no separador em segundo plano.' : 'O Google n\u00e3o respondeu em 45 segundos. Verifica a sess\u00e3o no separador em segundo plano.' }), 45000);
  try {
    await chrome.tabs.sendMessage(session.tabId, { type: 'aw-browser-ai-submit', conversationId: id, text });
  } catch (error) {
    finish(session, 'error', { error: 'N\u00e3o consegui comunicar com o separador do chat. Atualiza-o e tenta novamente.' });
  }
}

function finish(session, type, data) {
  if (!session || !session.pending) return;
  session.pending = false;
  clearTimeout(session.timeout);
  send(session.port, session.requestId, type === 'done'
    ? { type, data: { provider: session.provider === 'chatgpt' ? 'chatgpt-web' : 'google-ai-mode', status: 'complete', conversationId: session.id, text: data.text, sources: data.sources || [] } }
    : { type, error: data.error });
  if (type === 'error') {
    chrome.tabs.remove(session.tabId).catch(() => {});
    sessions.delete(session.id);
    chrome.storage.session.remove('aw-browser-ai:' + session.id).catch(() => {});
  }
}

chrome.runtime.onConnect.addListener(port => {
  if (port.name !== 'aw-browser-ai') return;
  port.onMessage.addListener(message => {
    if (!message || typeof message.requestId !== 'string') return;
    if (message.type === 'probe') { send(port, message.requestId, { type: 'probe' }); return; }
    if (message.type !== 'request') return;
    const payload = message.payload || {};
    if (payload.conversationId) followUp(port, message.requestId, payload);
    else start(port, message.requestId, payload).catch(error => send(port, message.requestId, { type: 'error', error: String(error.message || error) }));
  });
});

chrome.runtime.onMessage.addListener((message, sender) => {
  if (!message || !sender.tab || !Number.isInteger(sender.tab.id)) return;
  const session = [...sessions.values()].find(item => item.tabId === sender.tab.id);
  if (!session || !session.pending) return;
  if (message.conversationId !== session.id) return;
  if (message.submitError) { finish(session, 'error', { error: message.submitError }); return; }
  if (message.type !== 'aw-browser-ai-page') return;
  if (message.blocked) {
    finish(session, 'error', { error: message.blockedReason || 'O site pediu uma verifica\u00e7\u00e3o de acesso. A extens\u00e3o n\u00e3o tenta contorn\u00e1-la.' });
    return;
  }
  let text = String(message.text || '').trim();
  if (session.previousText && text.startsWith(session.previousText)) text = text.slice(session.previousText.length).trim();
  if (text && text !== session.text) {
    session.text = text;
    session.sources = Array.isArray(message.sources) ? message.sources : [];
    session.lastChange = Date.now();
    send(session.port, session.requestId, { type: 'update', data: {
      provider: session.provider === 'chatgpt' ? 'chatgpt-web' : 'google-ai-mode', status: 'streaming', conversationId: session.id,
      text, sources: session.sources,
    } });
  } else if (text.length >= 24 && (message.stable || Date.now() - session.lastChange > 1200)) {
    finish(session, 'done', { text, sources: session.sources });
  }
});

chrome.tabs.onRemoved.addListener(tabId => {
  for (const [id, session] of sessions) {
    if (session.tabId === tabId) {
      if (session.pending) finish(session, 'error', { error: 'O separador de conversa foi fechado.' });
      sessions.delete(id);
      chrome.storage.session.remove('aw-browser-ai:' + id).catch(() => {});
    }
  }
  chrome.storage.session.get(null).then(items => {
    const stale = Object.entries(items).filter(([key, value]) => key.startsWith('aw-browser-ai:') && value.tabId === tabId).map(([key]) => key);
    if (stale.length) chrome.storage.session.remove(stale).catch(() => {});
  });
});
