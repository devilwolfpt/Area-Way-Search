// netlify/functions/proxy.js
//
// Wrapper fino à volta de lib/proxy-core.js — igual ao que search.js faz
// para a pesquisa. Serve as páginas externas a partir do nosso domínio,
// para poderem ser mostradas dentro do Area Way sem abrir uma aba nova.

const { runProxy } = require('../../lib/proxy-core');

exports.handler = async function (event) {
  const params = event.queryStringParameters || {};
  const url = (params.url || '').trim();

  const out = await runProxy(url);

  return {
    statusCode: out.statusCode,
    headers: out.headers,
    body: out.isBinary ? out.body.toString('base64') : out.body.toString('utf8'),
    isBase64Encoded: !!out.isBinary,
  };
};
