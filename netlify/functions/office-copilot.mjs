import { randomUUID } from 'node:crypto';
import { getStore } from '@netlify/blobs';
import 'cheerio';
import copilotChat from '../../lib/copilot-chat.js';
import copilotSearch from '../../lib/copilot-search.js';

const SESSION_TTL_MS = 30 * 60 * 1000;
const MAX_BODY_BYTES = 16 * 1024;
const MAX_MESSAGE_LENGTH = 4000;
const RESPONSE_HEADERS = {
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'no-store',
  'Content-Type': 'application/json; charset=utf-8',
};
const CONVERSATION_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const { completeCopilotChat } = copilotChat;
const { generateCopilotSummary } = copilotSearch;

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: RESPONSE_HEADERS });
}

function responseText(blocks) {
  return (Array.isArray(blocks) ? blocks : [])
    .map(block => typeof block?.text === 'string' ? block.text.trim() : '')
    .filter(Boolean)
    .join('\n\n');
}

function serializableConversation(conversation) {
  if (!conversation || typeof conversation !== 'object') return null;
  return {
    conversationId: conversation.conversationId,
    impressionId: conversation.impressionId,
    etag: conversation.etag,
  };
}

export function createOfficeCopilotHandler({
  storeFactory = () => getStore('office-copilot-sessions'),
  startChat = generateCopilotSummary,
  continueChat = completeCopilotChat,
  now = Date.now,
  createId = randomUUID,
} = {}) {
  return async function handleOfficeCopilot(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: RESPONSE_HEADERS });
    }
    if (request.method !== 'POST') {
      return jsonResponse({ type: 'error', error: 'Método não permitido.' }, 405);
    }

    const contentLength = Number(request.headers.get('content-length') || 0);
    if (contentLength > MAX_BODY_BYTES) {
      return jsonResponse({ type: 'error', error: 'Pedido demasiado grande.' }, 413);
    }

    let payload;
    try {
      const body = await request.text();
      if (Buffer.byteLength(body, 'utf8') > MAX_BODY_BYTES) {
        return jsonResponse({ type: 'error', error: 'Pedido demasiado grande.' }, 413);
      }
      payload = JSON.parse(body);
    } catch {
      return jsonResponse({ type: 'error', error: 'Pedido JSON inválido.' }, 400);
    }

    const message = typeof payload?.message === 'string' ? payload.message.trim() : '';
    if (!message || message.length > MAX_MESSAGE_LENGTH) {
      return jsonResponse({
        type: 'error',
        error: `A mensagem deve ter entre 1 e ${MAX_MESSAGE_LENGTH} caracteres.`,
      }, 400);
    }

    const store = storeFactory();
    let result;
    let conversationId = payload.conversationId;
    let previousSession;

    if (conversationId !== undefined) {
      if (typeof conversationId !== 'string' || !CONVERSATION_ID_PATTERN.test(conversationId)) {
        return jsonResponse({ type: 'error', error: 'Identificador de conversa inválido.' }, 400);
      }
      previousSession = await store.get(conversationId, { type: 'json' });
      if (!previousSession || previousSession.expiresAt <= now()) {
        if (previousSession) await store.delete(conversationId);
        return jsonResponse({ type: 'error', error: 'Esta conversa expirou. Inicia uma nova mensagem.' }, 410);
      }
      try {
        result = await continueChat({
          message,
          conversation: previousSession.conversation,
        }, undefined, previousSession.sessionCookies);
      } catch (error) {
        const status = Number.isInteger(error?.statusCode) && error.statusCode >= 400 && error.statusCode <= 599
          ? error.statusCode : 502;
        return jsonResponse({ type: 'error', error: String(error?.message || error) }, status);
      }
      if (result?.type === 'error') {
        const status = Number.isInteger(result.statusCode) && result.statusCode >= 400 && result.statusCode <= 599
          ? result.statusCode : 502;
        return jsonResponse({ type: 'error', error: result.error }, status);
      }
    } else {
      try {
        result = await startChat(message);
      } catch (error) {
        const status = Number.isInteger(error?.statusCode) && error.statusCode >= 400 && error.statusCode <= 599
          ? error.statusCode : 502;
        return jsonResponse({ type: 'error', error: String(error?.message || error) }, status);
      }
      conversationId = createId();
    }

    const conversation = serializableConversation(result?.conversation);
    if (!conversation || !conversation.conversationId || !conversation.impressionId || !conversation.etag) {
      return jsonResponse({ type: 'error', error: 'O Copilot não devolveu uma conversa válida.' }, 502);
    }

    const text = responseText(result.blocks);
    if (!text) {
      return jsonResponse({ type: 'error', error: 'O Copilot concluiu sem uma resposta legível.' }, 502);
    }

    const timestamp = now();
    await store.setJSON(conversationId, {
      conversation,
      sessionCookies: result.conversation.sessionCookies || previousSession?.sessionCookies || '',
      expiresAt: timestamp + SESSION_TTL_MS,
    });

    return jsonResponse({
      type: 'done',
      text,
      conversationId,
      sources: Array.isArray(result.sources) ? result.sources : [],
    });
  };
}

export const config = { path: '/api/office-copilot' };

export default createOfficeCopilotHandler();
