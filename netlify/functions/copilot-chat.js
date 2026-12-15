const { completeCopilotChat } = require('../../lib/copilot-chat');

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'no-store',
  'Content-Type': 'application/json; charset=utf-8',
};

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: { ...headers, Allow: 'POST' },
      body: JSON.stringify({ type: 'error', error: 'Método não permitido' }),
    };
  }

  let payload;
  try {
    const body = event.isBase64Encoded
      ? Buffer.from(event.body || '', 'base64').toString('utf8')
      : event.body;
    payload = JSON.parse(body || '');
  } catch (error) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ type: 'error', error: 'Pedido JSON inválido' }),
    };
  }

  const result = await completeCopilotChat(payload);
  const statusCode = result.type === 'error'
    ? (Number.isInteger(result.statusCode) && result.statusCode >= 400 && result.statusCode <= 599
      ? result.statusCode : 502)
    : 200;
  return {
    statusCode,
    headers,
    body: JSON.stringify(result),
  };
};
