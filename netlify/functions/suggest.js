// netlify/functions/suggest.js
//
// Wrapper fino à volta de suggest() em lib/search-core.js — igual ao que
// search.js faz para a pesquisa. Alimenta o autocomplete do frontend
// (public/aw-suggest.js) através do endpoint público do Bing.

const { suggest } = require('../../lib/search-core');

exports.handler = async function (event) {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Content-Type': 'application/json; charset=utf-8',
  };

  try {
    const params = event.queryStringParameters || {};
    const q = (params.q || '').trim().slice(0, 200);
    const cc = (params.cc || '').trim().slice(0, 8);
    const mkt = (params.mkt || '').trim().slice(0, 16);
    const geo = (cc || mkt) ? { cc, mkt } : null;

    const data = await suggest(q, geo);
    // Sugestões repetem-se imenso entre teclas — 2 minutos de cache no CDN
    // poupam pedidos sem risco de ficarem desatualizadas.
    const headers = Object.assign({ 'Cache-Control': 'public, max-age=120' }, cors);
    return { statusCode: 200, headers, body: JSON.stringify(data) };
  } catch (err) {
    // Uma falha nas sugestões nunca deve partir a pesquisa — devolve vazio.
    return {
      statusCode: 200,
      headers: cors,
      body: JSON.stringify({ suggestions: [], error: String(err && err.message || err) }),
    };
  }
};
