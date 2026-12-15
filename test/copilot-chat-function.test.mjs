import assert from 'node:assert/strict';
import copilotChatFunction from '../netlify/functions/copilot-chat.js';

const { handler } = copilotChatFunction;

{
  const response = await handler({ httpMethod: 'GET' });
  assert.equal(response.statusCode, 405);
  assert.deepEqual(JSON.parse(response.body), {
    type: 'error',
    error: 'Método não permitido',
  });
}

{
  const response = await handler({ httpMethod: 'POST', body: '{' });
  assert.equal(response.statusCode, 400);
  assert.deepEqual(JSON.parse(response.body), {
    type: 'error',
    error: 'Pedido JSON inválido',
  });
}

{
  const body = Buffer.from(JSON.stringify({
    message: 'Continua a explicar',
    conversation: {},
  })).toString('base64');
  const response = await handler({
    httpMethod: 'POST',
    body,
    isBase64Encoded: true,
  });
  const result = JSON.parse(response.body);
  assert.equal(response.statusCode, 400);
  assert.equal(result.type, 'error');
  assert.match(result.error, /conversa do Bing Copilot é inválida/i);
}

console.log('Copilot chat function tests passed');
