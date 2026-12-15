'use strict';

const crypto = require('crypto');
const { launchAnonymousBrowserContext, isServerlessRuntime } = require('./browser-ai-runtime');
const { navigateWithTransientRetries, classifyAccess } = require('./browser-ai-diagnostics');

const SERVERLESS_RUNTIME = isServerlessRuntime();
const ANSWER_TIMEOUT_SECONDS = SERVERLESS_RUNTIME ? 120 : 60;
const ANSWER_TIMEOUT_MS = ANSWER_TIMEOUT_SECONDS * 1000;
const MAX_SESSIONS = SERVERLESS_RUNTIME ? 2 : 6;
const COMPOSER_SELECTORS = [
  '[aria-label*="comando para o Gemini" i][contenteditable="true"]',
  '[aria-label*="prompt for Gemini" i][contenteditable="true"]',
  'rich-textarea [contenteditable="true"]',
  'div.ql-editor[contenteditable="true"]',
  '[aria-label="Enter a prompt here"]',
  '[contenteditable="true"][role="textbox"]',
  'textarea[aria-label*="prompt" i]',
];
const ANSWER_SELECTORS = [
  'model-response',
  '[data-test-id="model-response"]',
  '.model-response-text',
  'message-content',
  '.markdown-main-panel',
];

let contextPromise = null;
let queue = Promise.resolve();
const sessions = new Map();

function enqueue(work) {
  const job = queue.then(work);
  queue = job.catch(() => {});
  return job;
}

async function reportStage(onUpdate, stage) {
  if (!SERVERLESS_RUNTIME) return;
  console.info(`Gemini browser stage: ${stage}`);
  if (typeof onUpdate === 'function') {
    await onUpdate({ provider: 'gemini-web', status: 'streaming', stage, text: '', sources: [] });
  }
}

async function getContext(chromiumPackUrl) {
  if (!contextPromise) {
    contextPromise = launchAnonymousBrowserContext('gemini', { chromiumPackUrl }).catch(error => {
      contextPromise = null;
      throw error;
    });
  }
  const context = await contextPromise;
  if (!context.browser()?.isConnected()) {
    contextPromise = null;
    return getContext();
  }
  return context;
}

async function readAnswer(page) {
  return page.evaluate(selectors => {
    const visible = element => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return rect.width > 20 && rect.height > 15 && style.display !== 'none' && style.visibility !== 'hidden';
    };
    const generating = [...document.querySelectorAll('button')].some(element => {
      if (!visible(element)) return false;
      const label = (element.getAttribute('aria-label') || element.innerText || '').trim();
      return /^(?:parar resposta|parar de responder|stop response|stop generating|stop)$/i.test(label);
    });
    for (const selector of selectors) {
      const matches = [...document.querySelectorAll(selector)]
        .filter(element => visible(element) && (element.innerText || '').trim().length > 0);
      if (!matches.length) continue;
      const container = matches[matches.length - 1];
      const sources = [];
      const seen = new Set();
      for (const link of container.querySelectorAll('a[href]')) {
        try {
          const url = new URL(link.href, location.href);
          if (!/^https?:$/.test(url.protocol) || /(^|\.)google\./i.test(url.hostname) || seen.has(url.href)) continue;
          seen.add(url.href);
          sources.push({ title: (link.innerText || link.getAttribute('aria-label') || url.hostname).trim(), url: url.href });
          if (sources.length >= 8) break;
        } catch (error) {}
      }
      let text = (container.innerText || '').trim();
      text = text.replace(/^O Gemini disse\s*/i, '').trim();
      return { text, sources, generating };
    }
    return { text: '', sources: [], generating };
  }, ANSWER_SELECTORS);
}

async function findComposer(page, wait = false) {
  for (const selector of COMPOSER_SELECTORS) {
    const field = page.locator(selector).last();
    if (await field.count() && await field.isVisible().catch(() => false)) return field;
  }
  if (wait) {
    await page.locator(COMPOSER_SELECTORS.join(', ')).last()
      .waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
    for (const selector of COMPOSER_SELECTORS) {
      const field = page.locator(selector).last();
      if (await field.count() && await field.isVisible().catch(() => false)) return field;
    }
  }
  return null;
}

async function rejectOptionalCookieConsent(page) {
  const selector = 'button[data-test-id="reject-button"]';
  // The consent dialog may be injected and re-rendered after domcontentloaded.
  // Retry only the explicit optional-cookie rejection control.
  for (let attempt = 0; attempt < 4; attempt += 1) {
    let reject = page.locator(selector).last();
    if (!(await reject.count())) reject = page.getByRole('button', { name: /^(rejeitar tudo|reject all)$/i }).last();
    if (!(await reject.count())) {
      await page.waitForTimeout(350);
      continue;
    }
    await reject.waitFor({ state: 'visible', timeout: 1000 }).catch(() => {});
    if (!(await reject.isVisible().catch(() => false))) {
      await page.waitForTimeout(350);
      continue;
    }
    try {
      await reject.click({ timeout: 1200 });
      await page.locator('.cdk-overlay-backdrop.cdk-overlay-backdrop-showing')
        .waitFor({ state: 'hidden', timeout: 1500 }).catch(() => {});
      return true;
    } catch (error) {
      await page.waitForTimeout(350);
    }
  }
  return false;
}

async function submitMessage(page, message) {
  await rejectOptionalCookieConsent(page);
  const field = await findComposer(page, true);
  if (!field) {
    const [title, body] = await Promise.all([
      page.title().catch(() => ''),
      page.locator('body').innerText({ timeout: 1200 }).catch(() => ''),
    ]);
    const state = classifyAccess({ url: page.url(), title, text: body });
    if (state === 'sign-in-required' || /sign in|inicia sessao|sessao autenticada/i.test(body)) {
      throw new Error('O Gemini normal não disponibilizou a caixa de conversa sem uma sessão autenticada.');
    }
    if (state === 'verification-required' || state === 'rate-limited' || state === 'access-denied') {
      throw new Error('O Gemini pediu uma verificação ou recusou o acesso. As tentativas automáticas foram interrompidas.');
    }
    throw new Error('Não encontrei a caixa de mensagem do Gemini. A página pode ter mudado ou o serviço não estar disponível nesta sessão.');
  }

  await field.fill(message);
  await rejectOptionalCookieConsent(page);
  const send = page.locator([
    'button[aria-label="Send message"]',
    'button[aria-label*="Send" i]',
    'button[aria-label*="Enviar" i]',
    '.send-button',
    'button.send-button',
  ].join(', ')).last();
  if (await send.count() && await send.isEnabled().catch(() => false)) await send.click({ timeout: 4000 });
  else await field.press('Enter');
}

async function waitForAnswer(session, previousText, onUpdate) {
  let latest = { text: '', sources: [], generating: false };
  let emittedText = '';
  let lastChangedAt = Date.now();
  const deadline = Date.now() + ANSWER_TIMEOUT_MS;

  while (Date.now() < deadline) {
    if (session.page.isClosed()) throw new Error('A sessão do Gemini foi encerrada.');
    latest = await readAnswer(session.page).catch(() => latest);
    let text = latest.text;
    if (previousText && text.startsWith(previousText)) text = text.slice(previousText.length).trim();
    if (text && text !== emittedText) {
      emittedText = text;
      lastChangedAt = Date.now();
      session.lastText = latest.text;
      session.sources = latest.sources;
      if (text.length >= 2 && typeof onUpdate === 'function') {
        onUpdate({ provider: 'gemini-web', status: 'streaming', conversationId: session.id, text, sources: latest.sources });
      }
    } else if (text.length >= 2 && !latest.generating && Date.now() - lastChangedAt >= 900) {
      session.lastText = latest.text;
      session.sources = latest.sources;
      return { provider: 'gemini-web', status: 'complete', conversationId: session.id, text, sources: latest.sources };
    }
    await session.page.waitForTimeout(250);
  }

  let text = latest.text;
  if (previousText && text.startsWith(previousText)) text = text.slice(previousText.length).trim();
  if (text.length >= 2 && !latest.generating) {
    session.lastText = latest.text;
    session.sources = latest.sources;
    return { provider: 'gemini-web', status: 'complete', conversationId: session.id, text, sources: latest.sources };
  }
  if (!latest.generating) {
    const [title, body] = await Promise.all([
      session.page.title().catch(() => ''),
      session.page.locator('body').innerText({ timeout: 1200 }).catch(() => ''),
    ]);
    const accessState = classifyAccess({ url: session.page.url(), title, text: body });
    if (accessState === 'verification-required' || accessState === 'rate-limited' ||
        accessState === 'sign-in-required' || accessState === 'access-denied') {
      const messages = {
        'verification-required': 'O Gemini pediu uma verificação de acesso. As tentativas automáticas foram interrompidas.',
        'rate-limited': 'O Gemini limitou os pedidos. As tentativas automáticas foram interrompidas.',
        'sign-in-required': 'O Gemini exige uma sessão autenticada que este browser anónimo não possui.',
        'access-denied': 'O Gemini recusou o acesso a partir deste servidor.',
      };
      throw new Error(messages[accessState]);
    }
  }
  throw new Error(latest.generating
    ? `O Gemini ainda estava a gerar a resposta ao fim de ${ANSWER_TIMEOUT_SECONDS} segundos; o texto incompleto não foi marcado como concluído.`
    : `O Gemini não apresentou uma resposta completa em ${ANSWER_TIMEOUT_SECONDS} segundos.`);
}

async function searchGemini(query, onUpdate, { chromiumPackUrl } = {}) {
  return enqueue(async () => {
    query = String(query || '').replace(/\s+/g, ' ').trim().slice(0, 400);
    if (!query) throw new Error('A pesquisa do Gemini está vazia.');
    await reportStage(onUpdate, 'launching-browser');
    const context = await getContext(chromiumPackUrl);
    await reportStage(onUpdate, 'opening-gemini');
    const page = await context.newPage();
    let session;
    try {
      await navigateWithTransientRetries(page, 'https://gemini.google.com/app', {
        maxAttempts: SERVERLESS_RUNTIME ? 1 : 3,
        goto: { waitUntil: 'domcontentloaded', timeout: SERVERLESS_RUNTIME ? 20000 : 30000 },
      });
      await reportStage(onUpdate, 'waiting-for-chat');
      session = { id: crypto.randomUUID(), page, query, lastText: '', sources: [] };
      sessions.set(session.id, session);
      while (sessions.size > MAX_SESSIONS) {
        const [oldId, oldSession] = sessions.entries().next().value;
        sessions.delete(oldId);
        if (oldSession.page && !oldSession.page.isClosed()) await oldSession.page.close().catch(() => {});
      }
      await submitMessage(page, query);
      await reportStage(onUpdate, 'waiting-for-answer');
      return await waitForAnswer(session, '', onUpdate);
    } catch (error) {
      if (session) sessions.delete(session.id);
      if (!page.isClosed()) await page.close().catch(() => {});
      throw error;
    }
  });
}

async function followUpGemini(conversationId, message, onUpdate) {
  return enqueue(async () => {
    const text = String(message || '').replace(/\s+/g, ' ').trim().slice(0, 4000);
    const session = sessions.get(conversationId);
    if (!text) throw new Error('Escreve uma mensagem para o Gemini.');
    if (!session || session.id !== conversationId || session.page.isClosed()) {
      sessions.delete(conversationId);
      throw new Error('Esta conversa do Gemini já não está ativa. Faz uma nova pesquisa.');
    }
    const previousText = session.lastText;
    await submitMessage(session.page, text);
    return waitForAnswer(session, previousText, onUpdate);
  });
}

module.exports = { searchGemini, followUpGemini };
