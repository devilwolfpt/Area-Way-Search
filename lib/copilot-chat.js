const { generateCopilotSummary } = require('./copilot-search');

async function replyToCopilotChat(payload, onUpdate, sessionCookies) {
  const message = payload && typeof payload.message === 'string' ? payload.message.trim() : '';
  const conversation = payload && payload.conversation;
  const geoInput = payload && payload.geo;
  if (!message || message.length > 4000) {
    const error = new Error('A mensagem deve ter entre 1 e 4000 caracteres');
    error.statusCode = 400;
    throw error;
  }
  if (!conversation || typeof conversation !== 'object' ||
      typeof conversation.conversationId !== 'string' ||
      typeof conversation.impressionId !== 'string' ||
      typeof conversation.etag !== 'string' ||
      !conversation.conversationId || conversation.conversationId.length > 256 ||
      !conversation.impressionId || conversation.impressionId.length > 128 ||
      !conversation.etag || conversation.etag.length > 256 ||
      /[\r\n]/.test(conversation.etag)) {
    const error = new Error('A conversa do Bing Copilot é inválida');
    error.statusCode = 400;
    throw error;
  }
  const geo = geoInput && typeof geoInput === 'object'
    ? {
        cc: String(geoInput.cc || '').trim().slice(0, 8),
        mkt: String(geoInput.mkt || '').trim().slice(0, 16),
      }
    : null;
  return generateCopilotSummary(message, geo, onUpdate, conversation, sessionCookies);
}

async function streamCopilotChat(payload, emit, reply = replyToCopilotChat, sessionCookies) {
  try {
    const answer = await reply(payload, update => {
      if (update && Array.isArray(update.blocks)) {
        emit({
          type: 'update',
          blocks: update.blocks,
          sources: Array.isArray(update.sources) ? update.sources : [],
        });
      }
    }, sessionCookies);
    emit({
      type: 'done',
      blocks: Array.isArray(answer && answer.blocks) ? answer.blocks : [],
      sources: Array.isArray(answer && answer.sources) ? answer.sources : [],
      conversation: answer && answer.conversation,
    });
  } catch (error) {
    emit({
      type: 'error',
      error: String((error && error.message) || error),
      ...(Number.isFinite(error && error.statusCode) ? { statusCode: error.statusCode } : {}),
      ...(error && error.provider ? { provider: error.provider } : {}),
    });
  }
}

async function completeCopilotChat(payload, reply = replyToCopilotChat, sessionCookies) {
  try {
    const answer = await reply(payload, undefined, sessionCookies);
    return {
      type: 'done',
      blocks: Array.isArray(answer && answer.blocks) ? answer.blocks : [],
      sources: Array.isArray(answer && answer.sources) ? answer.sources : [],
      conversation: answer && answer.conversation,
    };
  } catch (error) {
    return {
      type: 'error',
      error: String((error && error.message) || error),
      ...(Number.isFinite(error && error.statusCode) ? { statusCode: error.statusCode } : {}),
      ...(error && error.provider ? { provider: error.provider } : {}),
    };
  }
}

module.exports = { replyToCopilotChat, streamCopilotChat, completeCopilotChat };
