# Area Way Search API

A API pública devolve resultados em JSON e pode ser usada por websites, apps ou extensões.

## Endpoint

- Produção: `https://area-way-search.netlify.app/api/search`
- Servidor local: `http://localhost:8080/api/search`

## Pedido

`GET /api/search?query=...&tab=web&start=0&lean=1`

Parâmetros:

| Nome | Obrigatório | Valores / descrição |
|---|---|---|
| `query` | Sim | Texto da pesquisa, até 400 caracteres |
| `tab` | Não | `web`, `images`, `news`, `videos` ou `shorts` |
| `start` | Não | Página/posição inicial, começa em `0` |
| `filter` | Não | Filtro Bing para imagens, por exemplo `&qft=+filterui:imagesize-large` |
| `lean` | Não | `1` evita conteúdo extra e é adequado ao Acesso Rápido |
| `cc` | Não | Código do país, por exemplo `PT` |
| `mkt` | Não | Mercado, por exemplo `pt-PT` |

## Exemplo JavaScript

```js
const params = new URLSearchParams({
  query: 'Area Way',
  tab: 'web',
  lean: '1',
});

const response = await fetch(
  'https://area-way-search.netlify.app/api/search?' + params
);
const data = await response.json();
console.log(data.results);
```

## Resposta

```json
{
  "results": [
    {
      "title": "Título",
      "url": "https://exemplo.com",
      "snippet": "Descrição",
      "domain": "exemplo.com"
    }
  ]
}
```

Para imagens, use `tab=images`. Os itens podem incluir `image_url`, `thumbnail`, `title` e `url`.

## Limitação por aplicação

O programador pode limitar o tipo de pesquisa sem alterações no servidor:

```js
async function pesquisarLivros(query) {
  const params = new URLSearchParams({
    query: query + ' livro',
    tab: 'web',
    lean: '1',
  });
  return fetch('/api/search?' + params).then(r => r.json());
}
```

Para uma galeria:

```js
const params = new URLSearchParams({
  query: 'montanhas',
  tab: 'images',
  filter: '&qft=+filterui:imagesize-large',
});
```
