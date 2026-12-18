# Area Way Search 2

Site público: <https://area-way-search.netlify.app/>. O endereço do GitHub Pages redireciona para esta versão.

Motor de busca sem infraestrutura própria: o site estático vive em `public/`
e a lógica de pesquisa (scraping ao Bing, com DuckDuckGo e Wikipédia como
índices de resgate, fundidos por consenso) vive em `lib/search-core.js`,
partilhada por dois "backends"
possíveis:

- **`netlify/functions/search.js`** — corre quando publicas na Netlify.
- **`server.js`** — corre localmente no teu PC, sem precisar da Netlify
  nem de internet além do pedido ao Bing. Ambos respondem no mesmo caminho
  (`/.netlify/functions/search`), por isso o `aw-search.html` funciona
  igual nos dois casos sem precisares de mudar nada. Esse endpoint trata as
  pesquisas por `GET` e as mensagens de seguimento do Copilot por `POST`,
  reutilizando a sessão anónima do Bing através de um cookie HttpOnly.

O endpoint Netlify `https://area-way-search.netlify.app/api/office-copilot`
permite ao Neuria Office usar o mesmo Copilot sem instalar um modelo nem
iniciar a ponte local. Envia `POST` JSON com `{ "message": "..." }` para
começar, ou `{ "message": "...", "conversationId": "..." }` para continuar.
A resposta inclui `type`, `text` e, quando aplicável, `conversationId`.
Os cookies de sessão do Bing ficam no servidor e as conversas expiram após
30 minutos. É um adaptador sobre o fluxo público não oficial do Bing, não uma
API oficial da Microsoft; o serviço pode limitar ou alterar o acesso.

## Estrutura

```
area-way-search/
├── netlify.toml               ← configuração da Netlify
├── assets/                     ← originais do logo (PNG grande, fonte do favicon)
├── package.json                ← dependências: cheerio e playwright-core + script "start"
├── server.js                   ← servidor local (site + pesquisa + sugerir)
├── lib/
│   ├── search-core.js          ← scraping + fusão Bing/DDG (web/imagens/notícias/vídeos)
│   ├── answers.js              ← respostas instantâneas (calculadora, unidades, câmbio, hora)
│   ├── summarize.js            ← fallback extrativo do resumo, com fontes
│   ├── copilot-search.js       ← resposta em fluxo do Bing Modo IA
│   ├── copilot-session-cookie.js ← sessão do Bing isolada por visitante
│   ├── google-ai-browser.js    ← leitura local da página do Google Modo IA
│   ├── chatgpt-browser.js      ← leitura local do ChatGPT
│   └── browser-ai-runtime.js   ← contextos headless anónimos e temporários
│   └── proxy-core.js           ← busca ficheiros para downloads do menu
├── public/                     ← ficheiros estáticos publicados
│   ├── index.html              ← página inicial com a caixa de pesquisa
│   ├── aw-search.html          ← página de resultados (navegação SPA)
│   ├── aw-browser.js           ← abre páginas no separador atual
│   ├── aw-suggest.js           ← autocomplete + pesquisas recentes (partilhado)
│   ├── aw-atalhos.js           ← grelha de atalhos da inicial + camada de teclado
│   ├── aw-tabs.js              ← relógio + mosaico de tabs guardadas
│   ├── aw-context.js           ← menu de contexto (botão direito) ao jeito do Chrome
│   ├── aw-config.js            ← motor de personalização, os três modos, icones, medalha e cabo
│   ├── aw-layout.js            ← monta as quatro bordas e liga o modo de arrasto
│   ├── aw-layout.css           ← a geometria das quatro bordas (e das tiras, em estreito)
│   ├── aw-widgets.js           ← pop-up paralelo de widgets, ao lado do menu
│   ├── aw-livre.js             ← mover, esticar e apagar qualquer elemento, por página
│   ├── aw-blocos.js            ← a barra dos botões criados e o que cada um faz
│   ├── aw-editor.js            ← a barra de icones e as caixas moldáveis dentro da pré-visualização
│   ├── aw-definicoes.js        ← separaturas e sala moldável das Definições
│   ├── aw-inspect.js           ← inspetor de elementos, encostado à direita
│   ├── explorar.html           ← descobrir temas (com caixa de pesquisa)
│   ├── guardados.html          ← itens guardados (filtro, ordenação, datas)
│   ├── definicoes.html         ← tema, sala moldável, limpar/exportar dados, sobre
│   ├── logo-dark.png, logo-light.png  ← monograma original (todas as páginas)
│   ├── favicon.png, apple-touch-icon.png  ← derivados do monograma
│   └── shared.css
└── netlify/functions/
    ├── search.js               ← wrapper fino à volta de lib/search-core.js
    ├── browser-ai.mjs          ← Chromium serverless para Gemini normal
    ├── suggest.js              ← autocomplete (endpoint osjson do Bing)
    └── proxy.js                ← wrapper fino à volta de lib/proxy-core.js
```

## Correr localmente (sem Netlify)

Precisas do [Node.js](https://nodejs.org) (22.17.x, 24.x ou 26+) e do Chrome
ou Edge para a leitura do Modo IA do Google.

```
cd area-way-search
npm install
npm start
```

Depois abre **http://localhost:8080** no browser. Este servidor serve os
HTML e responde às pesquisas ao mesmo tempo — não precisas de mais nada.

### Usar o Area Way como página Nova Tab

A extensão em `extension/google-ai-bridge/` pode substituir a página Nova Tab
do Chrome, Edge e navegadores Chromium compatíveis. Carrega a pasta em
`chrome://extensions` com o **Modo de programador** ativo e seleciona
**Carregar desempaquetada**. Ao clicar no `+` do browser, abre-se o Area Way
projetado em vez da página Nova Tab do Google.

Por defeito, a extensão abre `https://area-way-search.netlify.app/`. Para usar
outra instalação (por exemplo, `http://localhost:8080/`), guarda esse endereço
na chave `aw-new-tab-url` do `chrome.storage.sync`. O site continua a funcionar
sem a extensão; a extensão é necessária apenas para substituir a Nova Tab
nativa.

### Gemini normal, Gemini Modo IA e ChatGPT

O servidor local tenta ler as páginas públicas de Gemini (gemini.google.com/app), Modo IA do Google Search e ChatGPT, sem API e sem janela visível. Usa contextos headless temporários, isolados dos perfis do Chrome/Edge. O seletor escolhe um único provider por pesquisa e mantém o chat de seguimento quando a página permite.

No Gemini normal, se o Google mostrar o consentimento de cookies, o scraper escolhe "Rejeitar tudo"; não aceita cookies opcionais.

O Gemini normal também pode correr na Netlify através de uma Background Function, que pode trabalhar até 15 minutos sem manter uma ligação HTTP aberta. O resultado temporário fica em Netlify Blobs e a página consulta-o durante até cinco minutos; a espera pela resposta do Gemini é limitada a dois minutos. O build descarrega um pack Chromium fixo (cerca de 76 MB) para `public/`; a Function obtém-no pelo próprio domínio Netlify em cada arranque frio, evitando o download do GitHub durante o pedido. Isto aumenta o tamanho do deploy e o tráfego em arranques frios. As conversas ficam na memória da instância aquecida, pelo que uma instância nova pode perder o seguimento. O Google pode exigir login, limitar acesso anónimo ou apresentar verificações; nesse caso a aplicação mostra o motivo e não tenta contorná-las. O Modo IA do Google Search e o ChatGPT continuam disponíveis apenas no servidor local.

Para mudar a porta: `PORT=3000 npm start`.

## Publicar na Netlify (opcional)

1. Instala a Netlify CLI:
   ```
   npm install -g netlify-cli
   ```
2. Dentro da pasta `area-way-search`, faz login:
   ```
   netlify login
   ```
3. Liga o projeto a um site novo:
   ```
   netlify init
   ```
   Escolhe "Create & configure a new site". A pasta de publish (`public`)
   já vem definida no `netlify.toml`.
4. Publica:
   ```
   netlify deploy --prod
   ```

**Importante:** usa sempre a CLI (`netlify deploy`) ou liga a um repositório
Git para deploy automático. O deploy por "arrastar e largar" no site da
Netlify ignora o `netlify.toml` e não corre as Functions — os caminhos e a
pesquisa deixam de funcionar nesse método.

Para testar exatamente como vai ficar publicado (incluindo a Netlify
Function, não o `server.js`), podes correr `netlify dev` em vez de
`npm start` — mas para uso do dia a dia no teu PC, `npm start` é mais
simples e não depende da CLI.

## Coisas a saber

- **Scraping ao Bing (e DuckDuckGo), API à Wikipédia**: `lib/search-core.js`
  lê o HTML público do Bing — página, RSS e, no resgate, o índice
  DuckDuckGo — e extrai os resultados; só a Wikipédia é uma API oficial
  (`pt.wikipedia.org/w/api.php`). Isto não é uma API do Bing: a Microsoft
  ou o DDG podem mudar o HTML e partir os seletores (estão comentados no
  ficheiro onde ajustar), e pedidos em massa podem levar a bloqueios
  temporários. Serve bem para uso pessoal/baixo volume.
- **Sem ícones da Microsoft/Google**: os favicons dos resultados já usam o
  serviço de ícones do DuckDuckGo (`icons.duckduckgo.com`), não o Bing.
- **Abertura de resultados**: clicar num resultado substitui o separador
  atual pelo site escolhido, sem painel embutido nem aba nova.
- **Painel de conhecimento** (Wikipédia + factos do Wikidata) — os
  identificadores de entidade são agora resolvidos via `wbgetentities` (com
  CORS), o que corrigiu os factos que falhavam silenciosamente.

## Rápido e moderno: o que mudou no motor

- **Autocomplete real** (`aw-suggest.js`, endpoint `/.netlify/functions/suggest`):
  sugestões do Bing com debounce e cancelamento de pedidos, mais as tuas
  pesquisas recentes quando a caixa está vazia. Em todas as caixas de
  pesquisa (início, resultados, Explorar). Atalhos `/` e `Ctrl/Cmd+K`.
- **Navegação sem recarregar** (`aw-search.html`): mudar de separador,
  paginar ou pesquisar outra coisa atualiza o URL (`history.pushState`) e
  redesenha — com botão "voltar" do browser a funcionar e a repor a posição
  de scroll. Páginas já vistas são re-desenhadas de imediato de uma cache
  local; a página 2 de "Tudo" é pré-carregada em segundo plano.
- **Esqueletos + barra de progresso**: nunca há página em branco enquanto o
  Bing responde; estados claros para "sem resultados" (com atalhos para
  outros separadores) e para erros de rede. "Carregar mais" em Imagens,
  Notícias e Vídeos, com eliminação de duplicados entre lotes — e
  **auto-carregamento**: quando o botão se aproxima do fundo do ecrã, a
  página seguinte chega sozinha (o botão continua a funcionar à mão).
- **Resultados web em fluxo**: a função `search-stream` envia cada resultado
  assim que o RSS do Bing o fornece; a página mostra-os sem esperar pela
  resposta completa. No fim, a lista é redesenhada com a ordenação final e
  os metadados; as restantes abas continuam a usar a resposta JSON normal.
- **Cache e resiliência no backend** (`search-core.js`): cache LRU com TTL
  por separador, pedidos iguais em voo juntam-se (coalescing), falhas
  transitórias repetem-se uma vez, respostas vazias só ficam em cache 30 s
  (um glitch do Bing não te mostra "0 resultados" durante 10 minutos), e a
  resposta traz `took_ms` real (mostrado em "(0,38 segundos)").
- **Consultas com acentos e outros alfabetos**: o Bing descarta consultas
  não-ASCII de pedidos anónimos (responde com lixo aleatório). O scraper
  agora mantém cookies de sessão do Bing (MUID/`_EDGE_S`, com o mesmo
  User-Agent), manda `setlang` só com o idioma (`pt`, nunca `pt-PT`), e
  deteta respostas degradadas — se nenhum termo da consulta aparece nos
  primeiros resultados, repete uma vez com sessão nova.
- **Portas de resgate, uma de cada vez**: se a sessão HTML do Bing vier
  bloqueada ou fora do tema, pede-se a mesma consulta ao **RSS do Bing**
  (`&format=rss`, ~5 KB, sem depender do `li.b_algo`); se nenhuma das duas
  estiver no assunto, tenta-se o índice HTML do **DuckDuckGo**; e se esse
  também recusar, a **Wikipédia** (API de pesquisa, texto completo). Cada
  degrau só é pedido quando o anterior falhou — uma pesquisa normal custa
  um pedido, não quatro.
- **O RSS não é uma segunda opinião**: é o mesmo índice do Bing por outra
  porta. Fundir as duas leituras como se fossem motores diferentes só
  repetia a opinião do Bing e inflamava o `consensus`; por isso `fuseFontes`
  dá peso de consenso apenas a **índices distintos** (`motor` diferente), e
  a escolha entre HTML e RSS é uma escolha, não uma soma.
- **Fusão por consenso (RRF)**: quando Bing e DuckDuckGo vêm ambos no
  assunto, os rankings fundem-se com *Reciprocal Rank Fusion*
  (score = 1/(60+posição) somado por cada lista); o que os dois viram sobe
  e marca `consensus`, o que só um viu não desaparece, fica logo atrás.
- **Recusa ≠ zero resultados**: o DuckDuckGo devolve quase sempre HTTP 202
  com uma página de verificação automática. Isso é tratado como recusa
  (`err.blocked`) e passa para o degrau seguinte — nunca como «a web não tem
  nada sobre isto», que ficaria 30 s em cache.
- **Nada fora do tema não é entregue**: quando nenhuma leitura fala do
  assunto pedido, a página fica **vazia** com `degraded: true` (e a linha de
  informação avisa) em vez de mostrar os ecrãs de login e as tendências que
  o Bing devolve numa sessão degradada. O que ao menos roça a pergunta ainda
  é entregue; o resto não.
- **Deduplicação canónica**: a mesma página entra com `www.`, com `m.`, com
  barra final e com `utm_`/`fbclid`/`gclid` colados. `chaveCanonica()`
  normaliza tudo isso, por isso as repetições visíveis desapareceram e o
  consenso entre índices passa a dar-se conta dos acordos. O teto de 3
  resultados por domínio aplica-se **depois** da fusão, não só dentro de
  cada motor.
- **Operador `site:` com segunda volta**: as sessões anónimas cumprem-no a
  meias (`site:gov.pt` escapa-lhes, porque o domínio também é sufixo
  público). Se o nosso filtro não deixar nada, a consulta é pedida de novo
  com o domínio como palavra e volta a ser filtrada — alarga-se a pergunta,
  nunca a resposta. Quando mesmo assim não há nada no domínio, a resposta
  traz `dominio_sem_resultados`.
- **Respostas instantâneas** (`lib/answers.js`, zero cliques): calculadora
  própria (parser seguro, sem `eval` — `2^10`, `sqrt(144)+8`, `3,5 * 12`),
  percentagens ("15% de 240", "3 por cento de 200"), conversão de unidades
  ("10 km em milhas", "72 f em c", "2 gb em mb", "100 hectares em km2",
  "milha náutica em km"), câmbio com taxas do dia em cache 12 h
  ("100 euros em dólares"), hora em ~40 cidades ("que horas são em Tóquio")
  e data de hoje. Também se pode escrever por extenso: "raiz de 144",
  "2 elevado a 10", "15 dividido por 4", "8 mod 3". Aparecem num cartão por
  cima dos resultados; o cálculo corre em paralelo com o Bing, por isso não
  soma latência. Ficam de fora as datas ("2026-05-12") e os períodos
  ("1914-1918") — responder `-4` a uma pergunta sobre a Segunda Guerra é
  exatamente o que faz desconfiar do resto da página.
- **Pesquisas relacionadas**: chips por baixo da 1.ª página — vêm do
  autocomplete do DuckDuckGo (o bloco do Bing só existe via JavaScript,
  invisível para o scraper), clicar pesquisa logo. No estado vazio, as
  sugestões aparecem lá dentro.
- **Qualidade da página de resultados**: no máximo 3 resultados por domínio
  (excedentes passam para o fim), domínios de referência (Wikipédia,
  imprensa de referência, instituições, `.gov`/`.edu`) marcados com ✦, e os
  termos da pesquisa ficam a negrito nos títulos e snippets (mesmo com
  acentos diferentes: "historia" destaca "História").
- **Guardados**: filtro por texto, ordenação (recentes/antigos/A–Z), data
  relativa ("guardado há 5 minutos") e "Limpar tudo" com confirmação.
- **Definições** (nova página): tema claro/escuro, limpar pesquisas
  recentes e itens guardados, exportar guardados em JSON, atalhos e sobre.
- **Logos**: primeiro foram criados placeholders `logo-dark.svg` /
  `logo-light.svg` (o HTML pedia PNGs que não existiam); entretanto esses SVG
  foram apagados e substituídos pelo monograma original em PNG (ver secção
  "Logo original e restauro visual").

## Motor de consenso: fusão, perguntas, resumo e operadores

- **"As pessoas também perguntam"** (acordeão real): o Bing só injeta este
  bloco via JavaScript (invisível para o scraper), por isso as perguntas
  vêm do endpoint de autocomplete do DuckDuckGo — prefixos de pergunta
  ("o que é", "quem é", "como", "quando", …) + a tua pesquisa devolvem
  perguntas reais de utilizadores. Aparecem a seguir ao 3.º resultado;
  clicar numa pergunta expande e mostra os 2 primeiros resultados para
  essa pergunta (pedido `lean=1`, que salta relacionadas/perguntas/resumo
  — as respostas chegam mais depressa e não inflacionam o cache).
- **Resumo de IA** (`lib/copilot-search.js`): usa o mesmo fluxo anónimo do
  Modo IA público do Bing. A página Copilot é apenas uma shell HTML: o browser
  cria uma conversa por POST e recebe a resposta em fragmentos
  `text/plain` (`::csbreak::`), incluindo citações. A interface mostra a
  resposta completa, pedida em até três parágrafos concisos, e as fontes à
  medida que chegam. Enquanto o Copilot prepara a resposta, excertos de alta
  confiança aparecem imediatamente; o link abre a pesquisa no Bing. Esta rota
  interna não é uma API pública documentada; pode mudar ou devolver HTTP 429.
  O endpoint de integração do Office também depende deste fluxo e herda esses
  limites. Se falhar, o motor mantém os excertos e assinala o fallback.
- **Operadores com chips**: escrever `site:pt.wikipedia.org história de
  portugal`, `filetype:pdf`, `intitle:…`, `inurl:…`, aspas (`"frase
  exata"`) ou `-termo` (excluir) mostra chips por baixo da caixa; clicar
  num chip remove esse operador e volta a pesquisar. O `site:` é aplicado
  **no backend** depois da fusão — os motores anónimos só o cumprem a meias
  (verificado: 11/20 resultados respeitavam o operador antes do filtro),
  e o chip nunca promete o que os resultados não cumprem.
- **Navegação por teclado** (separador "Tudo", estilo dos motores
  antigos): `J`/`K` movem a seleção pelos resultados, `Enter` abre o
  selecionado no separador atual, `S` guarda/remove dos guardados, `Esc` limpa a
  seleção. Sem rato, da caixa de pesquisa ao site.
- **Parâmetro `lean`**: `&lean=1` pede só os resultados — sem relacionadas,
  perguntas nem resumo. Usado pelas expansões do acordeão e útil para
  integrações; tem chave de cache própria (não suja a versão completa).

## Nota honesta sobre os filtros do Bing

O Bing **ignora** filtros enviados por sessões anónimas: os filtros de
imagens (`qft=+filterui:…` — tamanho, cor, tipo) e os filtros de data
(`filters=ex1:"ez5_…"`) devolvem conjuntos de resultados idênticos com e
sem filtro (verificado ao comparar os `murl` reais das imagens). A barra de
ferramentas do separador Imagens continua lá, mas trata os filtros como
sugestão — o Bing é que decide. Se a Microsoft um dia os honrar para
pedidos anónimos, passam a funcionar sem mudar código.


## Abrir páginas no separador atual

Clicar num resultado, num atalho, num item guardado ou numa ligação do menu
substitui o separador atual pelo site escolhido. Não há painel embutido, iframe
nem aba nova: o browser trata da página diretamente, com sessões, cookies e
JavaScript do site.

Peças envolvidas:

- **`public/aw-browser.js`** — mantém apenas `AwBrowser.open(url)` e as
  funções de deteção/normalização de endereços usradas pela barra inicial.
- **`public/aw-search.html`** — `openInAreaWay()` passa a navegar no separador
  atual; o nome ficou só para não espalhar mudanças sem valor pelo resto do
  ficheiro.
- **`public/aw-context.js`** — «Abrir ligação» usa o separador atual; «Abrir num
  separador novo» continua a ser uma escolha explícita.

### Proxy

`lib/proxy-core.js` e `netlify/functions/proxy.js` continuam disponíveis em
`/.netlify/functions/proxy?url=...` para buscar ficheiros que o browser não
consegue ler diretamente por causa de CORS, como imagens do menu de contexto.
Já não são usados para mostrar páginas dentro do motor de pesquisa.

## Design achatado + mosaico de "tabs guardadas"

O visual voltou a ser plano e escuro (sem painéis de vidro/blur), a seguir a
referência entregue. Duas peças novas:

- **Relógio na barra lateral** — por baixo do logo, atualiza-se sozinho
  (`data-aw-clock`, tratado por `public/aw-tabs.js`).
- **Mosaico "tabs guardadas"** — canto superior direito do cabeçalho
  (`aw-search.html`, `explorar.html`) e da página inicial. Mostra em
  colagem as últimas páginas guardadas; clicar nele abre `guardados.html`.
  Sem nada guardado, mostra um ícone vazio.

Para o mosaico ter conteúdo, os resultados de pesquisa (web, vídeos,
notícias) e o lightbox de imagens ganharam um botão "Guardar" — fica
persistido em `localStorage` (`aw-saved`), com imagem quando existe
(vídeos e imagens) ou uma inicial colorida do domínio quando não há
miniatura (resultados de texto). Tudo isto vive em **`public/aw-tabs.js`**,
carregado em todas as páginas a seguir a `aw-browser.js`.

## Ficha da entidade, "Notícias principais" e painel enriquecido

Quando a pesquisa (separador "Tudo") reconhece um tema com página na
Wikipédia, a página ganha, na primeira página de resultados:

- **Cabeçalho da entidade** — título + descrição curta, com um mosaico de 3
  fotos reais (vindas da pesquisa de imagens) por cima dos resultados.
- **"Notícias principais"** — grelha com as 4 notícias mais recentes reais
  (favicon da fonte, miniatura, título, data), com "Mais notícias" a mudar
  para o separador Notícias.
- **Painel "Informações"** — o antigo "Sobre o tema", agora com mais factos
  do Wikidata (cônjuge, filhos, pais, irmãos — todos os valores, não só o
  primeiro) e uma "Idade" calculada a partir da data de nascimento quando
  a pessoa não tem data de falecimento.
- **"Ouvir" e "Perfis"** — atalhos (YouTube, Spotify, YouTube Music, Apple
  Music, Instagram, X). Importante: não inventam contagens de seguidores
  nem adivinham o identificador exato do perfil — cada botão abre uma
  pesquisa pelo nome no serviço em causa, tal como clicar lá fora faria.

Já não ficou de fora: **"As pessoas também perguntam"** existe e é um
acordeão real (ver a secção "Motor de consenso" mais acima) — as perguntas
vêm do autocomplete do DuckDuckGo em vez de scraping frágil ao bloco do
Bing, que continua invisível para o scraper.

Estas três peças (hero, notícias principais, factos extra) só se buscam na
1ª página de resultados de uma pesquisa reconhecida como tema — não em
páginas seguintes nem em pesquisas genéricas sem correspondência na
Wikipédia — para não gastar pedidos à toa.

## Fidelidade visual ao mockup (bento de fotos + factos + ícones a cores)

Mais uma passagem a aproximar do Frame_181/preview de referência:

- **Ícones "Ouvir"/"Perfis" com as cores reais das marcas** (YouTube
  vermelho, Spotify verde, Apple Music rosa/vermelho em gradiente,
  Instagram em gradiente, X a preto) em vez dos badges monocromáticos
  da passagem anterior.
- **Legenda "Fonte: <domínio>"** sobre a foto grande do cabeçalho — usa o
  domínio real da página onde a imagem foi encontrada (não um nome
  inventado).
- **Linha de cartões junto às fotos** (só para pessoas, quando há data de
  nascimento no Wikidata): Idade, Filhos (com iniciais em vez de fotos —
  não temos avatares reais dos filhos, por isso não os inventamos) e dois
  atalhos de pesquisa (X, Instagram) — outra vez sem inventar @handles
  nem contagens de seguidores.
- **"Nascimento"** no painel Informações passou a juntar a idade na mesma
  linha ("28 de junho de 1971 (idade 55 anos)"), como no mockup.
- **"Personalizar"** ao lado de "Notícias principais" — reordena de facto
  as notícias já carregadas (não é um botão decorativo morto); "Mais
  notícias" passou para um botão em pílula, a toda a largura, por baixo
  da grelha.

**"As pessoas também perguntam"** já não fica de fora — o acordeão está
implementado com perguntas reais do autocomplete do DuckDuckGo, sem scraping
frágil ao Bing (secção "Motor de consenso").

## Logo original e restauro visual

O monograma entregue em `assets/` (`logo-dark.png`, `logo-light.png`,
983×507) passou a ser **o** logo do produto em todas as páginas. Os `.svg`
antigos foram eliminados — não há duas marcas diferentes no site.

- **Favicon e ícone Apple** — gerados a partir do monograma com Pillow
  (`public/favicon.png` 512px, `public/apple-touch-icon.png` 180px): quadrado
  arredondado em `#0f0f13` com o glifo a branco. Nota prática: o glifo tem
  proporção ~1.94:1, por isso é ajustado **pela largura**; dimensionar pela
  altura faz-lhe perder as pontas.
- **Página inicial** — lockup horizontal: glifo + wordmark "Area Way" em Space
  Grotesk, **sobre o fundo plano da casa**. O brilho de duas nuvens (`blur(30px)`)
  que estava por trás do logo saiu: o design base não tem vidro nem halos, e o
  degradê fica reservado ao acento pontual — que é agora a **lupa de submissão**,
  circular (`40×40`, `border-radius:50%`, `background:var(--gradient)`). Entra com
  um fade/slide de 500ms e a caixa 80ms depois; com `prefers-reduced-motion` as
  animações desaparecem.
  - **A saudação deixou de gritar**: era maiúscula com `letter-spacing:.14em` e a
    data em monoespaçada — duas micro-tipografias numa linha de 11px. Passou a
    frase dita em voz baixa (`13px`, `--text-secondary`, caixa normal), com a data
    no mesmo tipo de letra e o ponto separador como bolinha de 3px.
  - **A caixa é uma peça só**: `border-radius:calc(var(--r) + 8px)` (a 10px dá
    18px de canto), contorno de 1px e o foco acende o contorno
    (`:focus-within` com fio azul + `box-shadow` de 4px). Em `pointer:coarse` a
    lupa e a linha sobem para os 44px do polegar.
  - **Uma fila debaixo da caixa**, não três: os quatro separadores deixaram de
    ser uma pastilha com fundo e contorno — são agora texto calmo, com o ativo a
    levar um fio de 2px em `--plasma-1` por baixo. A «Estou com sorte» saiu da
    fila: ficou só o conjunto de separadores, centrado.
  - **As recentes saíram da página**: a fila «Retomar» (chips com ×) foi apagada.
    As pesquisas recentes já vivem no popup da própria caixa — focar a barra
    mostra-as com um × por linha e «Limpar» (`aw-suggest.js`) — e duas filas a
    oferecer o mesmo estragavam a composição. O `localStorage` (`aw-recent`) e o
    `AwSuggest.removeRecent` continuam a ser os únicos donos desses dados.
  - Medido a 978×735: caixa 552×56, fila de separadores 30px **uma linha**,
    atalhos 120px — `scrollHeight` 735, sem scroll. Medido a 390×780: barra
    358×56, separadores 59→331 (uma linha), sorte na segunda, `scrollHeight` 780,
    zero elementos a passar da borda direita.
  - Contraste medido nas duas peles (fundo efetivo por trás de cada elemento, com
    alfa composto): texto pequeno ≥ **5,45:1** (claro) e ≥ **5,77:1** (escuro);
    o que estava em `--text-tertiary` a 11-13px — saudação, separadores, sorte,
    rodape, `⋯` e a legenda do mosaico — passou a `--text-secondary`.
- **Barra lateral / cabeçalhos** — logo a 30px (28px → 30px), sempre com a
  troca claro/escuro controlada por `[data-theme=light]`.
- **Página de resultados** — cada linha de resultado tornou-se um cartão
  (`border-radius:16px`, `padding:14px 16px`) com `:hover` de fundo em vez da
  antiga divisão a traço; o separador ativo passou a ter uma sublinhado em
  degradê (`::after` com `var(--gradient)`) em vez da barra sólida.
- **Layout móvel corrigido** — em `shared.css`, abaixo de 768px a barra
  lateral é `position:fixed` (fora do fluxo), mas o `.aw-main` ficava com
  `margin-left:0`: o conteúdo ia ter de baixo da barra. Agora leva
  `margin-left:var(--sidebar-w)`. Verificado em 400px e 514px: `scrollWidth`
  igual ao viewport, `.aw-main` a começar nos 104px, sem overflow horizontal
  em nenhuma das 5 páginas.

## Atalhos da inicial (`public/aw-atalhos.js`) e o popup de sugestões em cima de tudo

Os atalhos deixaram de ser marcas de livro no menu do browser e passaram a ser
uma peça da página inicial. O módulo é auto-contido (CSS injetado, `window
.AwAtalhos`) e vive em `[data-aw-atalhos]`.

- **Dados** — `localStorage['aw-atalhos']`, lista de `{titulo, url}`. Os três
  atalhos de fábrica (Explorar, Guardados, Definições) só aparecem quando a
  **chave não existe**: apagar tudo do `aw-atalhos` faz voltar o estado de
  fábrica, mas uma lista vazia escolhida pela pessoa continua vazia.
- **Desenho** — cabeçalho «Atalhos» centrado e grelha
  `repeat(auto-fill,minmax(104px,1fr))` com 9px. A medalha de 40px leva o
  **ícone com que a pessoa já vê a página na barra lateral** (`DA_CASA` →
  `AwConfig.icone`); só os atalhos de fora mostram a inicial do domínio
  colorida e a linha do domínio por baixo do nome — «Explorar / explorar» era a
  mesma palavra escrita duas vezes. A tecla mostra apenas o número, com
  `title="Alt + n"`; o `⋯` e a tecla aparecem com o rato em cima (e sempre, em
  `pointer:coarse`). O último tile é o «Novo atalho» tracejado.
- **`⋯`** — reusa o menu de contexto: `AwContext.linkItems` com
  `openLabel:'Abrir atalho'` e mais a linha «Editar atalho». Precisou de um
  ícone novo no catálogo do `aw-context.js` (`pencil`): no menu raiz tudo o que
  tem legenda vive na barra de ícones, e uma linha **sem** ícone simplesmente
  desaparecia do cartão — medida antes: 5 botões; depois: 6, e a coluna do
  dwell lista as dez opções com legenda.
- **Cartão de edição** — `position:fixed` no `<body>`, colado à peça que o
  chamou. Os retângulos chegam em píxeis de janela e o painel fixo vive em
  píxeis de layout, por isso `colar()` divide por `AwConfig.vidro().z` como o
  menu de contexto: validado a escala 0,7 (colado ao alvo) e 1,5 (volta para
  cima do alvo e fica dentro da borda).
- **Teclado** — `Alt+1…9` abre, `?` mostra a lista das teclas da página, `Esc`
  fecha sugestões, edição e lista.

**O popup de sugestões ficou em cima de tudo.** Deixou de estar preso ao
contexto de empilhamento da barra: `aw-suggest.js` move o painel para o
`<body>`, com `position:fixed` e `z-index:9990` (o menu de contexto fica em
11000), reposiciona-se a `scroll` e a `resize` e
converte a escala das Definições da mesma forma. Medido com a página a
deslizar: o painel acompanha a caixa e sobrepõe-se aos tiles por baixo.

**Telemóvel (390×844), três correções medidas:**

- `margin-top:-3vh` do `.home-box` só acima de 861px. Em estreito o `.aw-main`
  não tem a altura da janela toda, e o puxamento metia a saudação **por baixo**
  da fila de navegação `position:sticky` — medida antes: saudação a `y=36` com
  a barra a ocupar 0–61; depois: visível abaixo da barra.
- Abaixo de 560px a grelha passa a duas colunas: com `minmax(104px,1fr)`
  cabiam três e o «Novo atalho» ficava sozinho na linha de baixo, encostado à
  esquerda. Duas por duas é o mesmo quadrado sem órfão.
- O placeholder encurta para «Pesquisar ou escrever um URL» a 560px (mesma
  promessa, menos palavras) — a frase inteira cortava-se a meio de «URL» atrás
  da lupa.

## Menu de contexto (botão direito) ao jeito do Chrome

`public/aw-context.js` substitui o menu nativo do browser por um menu nosso,
carregado nas 5 páginas. A lista de baixo é sempre informação sobre o alvo
(ver abaixo); as ações do contexto vivem todas na barra de ícones de cima e
mudam com o que está debaixo do cursor:

| Contexto | Ações na barra de ícones |
| --- | --- |
| Resultado / ligação | Abrir ligação · Abrir num separador novo · Copiar ▸ (endereço / texto) · Guardar nos guardados · Partilhar |
| Imagem (cartões do separador Imagens, miniaturas, fotos) | Abrir imagem · Abrir página da imagem · Copiar ▸ (endereço da imagem / da página) · Guardar imagem como… · Guardar nos guardados |
| Texto selecionado | Pesquisar ▸ (Tudo / Imagens / Notícias / Vídeos) · Copiar, além das ações de página |
| Página | Voltar · Avançar · Recarregar · Guardar como… · Imprimir |

**Aspeto** — o menu é desenhado como o painel de informação da página do
Chrome, e não como uma lista de texto:

- Cartão azul-índigo (`#262b45`, `border-radius:16px`, `min-width:320px`) com
  tokens de cor próprios (`--ctx-bg`, `--ctx-row`, `--ctx-row-hi`, `--ctx-fg`,
  `--ctx-ic`, `--ctx-mut`) e sombra profunda; em `[data-theme=light]` o cartão
  é branco e as pílulas são cinza-azuladas, com a sombra aligeirada. A coluna
  expandida no mesmo lugar (`.awctx-x`) tem de anular esse cartão — o selector
  é duplo (`.awctx.awctx-x`) porque `[data-theme=light] .awctx` tem um atributo
  a mais e, com um só `.awctx-x`, o contorno do tema claro voltava.
- **Cabeçalho**: favicon do site (serviço de ícones do DuckDuckGo, o mesmo dos
  resultados) numa caixa de 42px, nome do anfitrião a 17px/600 e, por baixo, o
  caminho real em `--mono` a 11,5px. Se o favicon falhar (há domínios fora do
  serviço — 404), fica a inicial do anfitrião; em anfitriões locais (IP ou
  `localhost`) nem se pede o ícone, porque a resposta seria sempre 404. Se o
  caminho for a raiz mostra `/`, porque o protocolo sozinho não informa ninguém.
- **Barra de ações rápidas**: um único recipiente arredondado (`--ctx-row`)
  com os botões da ação do contexto, distribuídos em colunas iguais
  (`grid-auto-flow:column`). Ícones de traço fino, sem bolbos de cor; ao passar
  por cima abre-se a bolha com o nome da ação (`::after` com `data-tip`). Uma
  ação com submenu (`Copiar`, `Pesquisar`) traz um ponto no canto.
- **Os ícones trocam-se por opções com legenda, no mesmo lugar.** Parar o rato
  sobre um ícone `DWELL = 1000` ms faz a barra de ícones **e** as quatro linhas
  de informação desaparecerem, entrando no mesmo recanto do cartão (`.awctx-slot`)
  a coluna de todas as ações com legenda, ícone e atalho — sem popup novo, sem
  acrescentar nada ao que já lá estava. O tempo é deliberadamente longo para
  dar a carregar no ícone e executar antes da troca; sair do cartão devolve
  tudo 600 ms depois. A coluna é um nível normal da pilha, por isso `↑/↓`,
  Enter e Escape percorrem-na e, ao abrir `Copiar`, o submenu sai para o lado
  como nos outros. O cartão volta a medir-se (`rePlace`) para nunca ficar fora
  do ecrã quando cresce.
- **Lista de informação = as mesmas quatro linhas.** Cada linha é uma pílula
  cheia (`--ctx-row`, `border-radius:12px`, 46px, 8px de intervalo — é o "ar"
  entre linhas que faz o desenho da referência), rótulo a 15px/600, ícone de
  21px na coluna da esquerda e **triângulo cheio ▸** à direita quando abre
  submenu. As quatro linhas são sempre as mesmas: `Cookies e outros dados`,
  `Estado do site`, `Rede`, `Inspecionar`. Os valores aparecem alinhados à
  direita, em mono, e clicar numa linha copia o valor. Só há **um popup lateral
  de cada vez**: passar para outra linha fecha o popup anterior (`collapseExpand`
  fecha sempre o nível por baixo), para se conseguir clicar em todas as quatro
  sem nada se acumular por cima.
- **Os atalhos só aparecem quando são verdadeiros**: `Alt+←`, `Alt+→`,
  `Ctrl+R`, `Ctrl+C`, `Ctrl+S`, `Ctrl+P` são os do browser na janela atual.
  «Abrir num separador novo» é a única opção do menu que cria outra aba.

### As quatro linhas de informação são medidas, não inventadas

| Linha | De onde vem cada valor |
| --- | --- |
| Cookies e outros dados | `document.cookie` (nº real de cookies visíveis), enumeração de `localStorage` (chaves + bytes de chave+valor), `AwTabs.getAll()` para as tabs guardadas e a chave `aw-recent` para as pesquisas recentes |
| Estado do site | `new URL(alvo)` para endereço e protocolo, `document.title`, `innerWidth×innerHeight`, `devicePixelRatio` |
| Rede | `navigator.onLine`, `performance.getEntriesByType('resource')` (nº de pedidos, origens distintas, os três tipos mais frequentes por `initiatorType`, soma de `transferSize`) e entrada `navigation` para o tempo até ao DOM |
| Inspecionar | abre o inspetor do Area Way (`public/aw-inspect.js`); cada valor sai de `getBoundingClientRect()`, `getComputedStyle()`, `document.styleSheets` e `PerformanceResourceTiming` da página atual |

Regras desta secção:

- `valRow()` devolve `null` quando não há medição e `only()` deita a linha
  fora — por isso `Transferido` e `DOM pronto` só aparecem quando os tempos de
  recurso trazem bytes reais (um recurso alheio sem `Timing-Allow-Origin` vale 0,
  e nesse caso a linha simplesmente não está). Não há "não reportado" no menu, e
  já não há `Ligação`/`Descarga`/`Latência`: a Network Information API devolve
  estimas do browser, não medidas desta página, por isso saiu de vez.
- No fim das linhas de `Rede` vem o registo dos pedidos medidos, não um
  resumo inventado: `Os pedidos mais lentos` seguida dos três recursos com
  maior `duration`, cada um com o endereço encurtado ao meio (`…`) e
  `ms · KB · HTTP nnn` a partir de `duration`, `transferSize` e
  `responseStatus` desta mesma janela.
- **"Inspecionar" abre o nosso inspetor**, encostado à direita — ver a secção
  seguinte. Não é o DevTools do browser (a partir de script não há forma de o
  abrir), é o inspetor do motor de busca, com o código real da página. Fica
  desativada quando não há nada sob o cursor para medir.

Detalhes que valem a pena:

- **Os campos editáveis mantêm o menu nativo** (colar, corretor) — como o
  Chrome, que também tem um menu diferente para eles.
- **Navegação por teclado**: abre com o item principal já destacado,
  ↑/↓ percorre, `→` ou passar o rato por cima abre o submenu, `←` volta ao
  pai, Enter executa, Escape fecha o submenu e só depois o menu (em captura,
  para não cair no atalho `j/k` da lista de resultados).
- **Posição**: nunca fora do ecrã — inverte para cima quando não cabe, e no
  limite ajusta para dentro.
- **"Guardar imagem como…"** tenta primeiro ler a imagem diretamente; se o
  site não permitir (CORS), passa pelo nosso proxy, que devolve os bytes do
  mesmo domínio. Se ainda assim falhar, diz-no — em vez de fingir que
  guardou.
- **Não há "Pesquisar por imagem"**: não temos pesquisa inversa de imagem
  real, e um botão decorativo seria pior do que a sua ausência. O mesmo
  critério vale para as linhas de informação: ou mostram uma medição, ou não
  aparecem.

## Inspetor `public/aw-inspect.js` — encostado à direita, com o código real

Abre-se pela linha **Inspecionar** do menu de contexto e faz o que o DevTools
faz quando se recolhe para o lado: **tira largura à página em vez de se deitar
por cima dela**. É uma só variável que encolhe o `html`
(`html.awis-dock{width:calc(100% - var(--awis-w,760px))}`), por isso basta a
alça na borda esquerda do painel (`#awisGrip`) escrever `--awis-w` para a
página se recompor logo à nova largura — sem nada tapado, e o realce das quatro
camadas continua a cair no sítio certo.

- **O limite, dito à frente**: encolhemos o *documento*, não a *janela*.
  Elementos `position:fixed` da página inspecionada continuam a usar a largura
  do viewport, porque reduzir o viewport é coisa que nenhum script consegue
  fazer a partir da página.

### A barra de cima, por ordem

É a mesma ordem do Chrome: ferramentas de seleção à esquerda, separaturas no
meio, e à direita as contagens, a gaveta, as opções e as ações.

| Botão | O que faz, medido |
| --- | --- |
| *Selecionar elemento* (`#awisPick`) | modo de seleção a sério: percorre o DOM com `mousemove`, desenha o realce e escolhe ao clicar; `Escape` cancela |
| *Estreitar a página* (`#awisPhone`) | põe o documento a 420 px pela mesma variável da alça, por isso a recomposição é real. **Não** emula telemóvel: `user-agent` e toque continuam os deste browser, e é isso que o `title` diz |
| Separaturas | `Elementos`, `Consola`, `Fontes`, `Rede`, `Desempenho`, `Memória`, `Aplicação` — as que não cabem não desaparecem: vão para o `»`, que as lista todas (`fitTabs` mede `scrollWidth` contra `clientWidth`) |
| Cartões de contagem | um por nível, só quando há algo, como no Chrome: círculo vermelho com os erros, triângulo com os avisos do registo da página. Clicar leva à `Consola` |
| *Gaveta* (`#awisDrawer`) | a consola por baixo da árvore, com filtro, `limpar` e alça para a altura (`#awisDgrip`). Sobre a `Consola` inteira não se mostra, porque não acrescentaria nada |
| *Opções* (`#awisGear`) | tema do painel (seguir a página / claro / escuro) e três interruptores que mudam o que se mede: `nós de texto`, `todos os atributos` (16 em vez de 4 por linha) e `regras herdadas` |
| *Ações* (`#awisKebab`) | Copiar HTML, Copiar seletor, Copiar endereço, Descarregar HTML, Limpar consola, Voltar a medir tudo, Fechar inspetor |
| *Fechar* (`#awisX`) | `--awis-w` sai do `html` e a página volta a ocupar tudo; a largura arrastada fica em memória e reabre como estava |

Em baixo, a barra de estado diz o que foi medido e quando: origem desta página,
etiqueta, elementos do DOM, linhas de consola, hora da medição e largura do
painel.

### As sete separaturas, todas com leitura verdadeira

- **`Elementos`** — árvore de marcação à esquerda (raiz em `<html>`, atributos
  reais, texto direto, `▸/▾/·` nível a nível, migalhas que saltam para
  qualquer antepassado, `↑/↓/→/←/Enter` no teclado) e painel direito à direita,
  separados por uma alça (`#awisSplit`) que reparte a largura entre os dois.
- **`Consola`** — o registo apanhado *pela própria página*: `console.log/info/
  warn/error/debug` embrulhados quando o script entra, mais `window.error`
  (incluindo recursos que não carregaram) e `unhandledrejection`. O que foi
  escrito antes de o script lá estar não se recupera, e a separatura diz isso à
  frente. Em direto: de dois em dois segundos pedem-se só as linhas novas.
- **`Fontes`** — `document.styleSheets`, `<script src>`, `<script>` escrito na
  página, `<link>` de folha e `<img>`, com bytes quando são legíveis e o
  endereço quando não são. Clicar numa linha legível mostra o texto real do nó.
- **`Rede`** — `PerformanceResourceTiming` pedido a pedido: tipo, bytes
  transferidos, duração e estado. `0 B` está dito como o browser a não divulgar
  bytes de origem alheia sem `Timing-Allow-Origin`, não como estimativa.
- **`Desempenho`** — entrada `navigation` (TTFB, `DOMContentLoaded`, `load`,
  duração), *paints*, marcas, contagem de recursos e bytes, elementos que
  passaram os 50 ms, `LCP` e tarefas longas quando a página as tem. Não há
  *profiler* nem gravação: um browser não expõe isso a uma página.
- **`Memória`** — `performance.memory` (usado, alocado, limite), com a nota de
  que o browser arredonda para não servir de impressão digital. Onde não
  existe, a separatura diz que não existe.
- **`Aplicação`** — endereço, título, charset, `lang`, cookies visíveis a
  script (com o limite dos `httpOnly` dito), `localStorage`/`sessionStorage`
  chave a chave, `<meta>` nomeadas, ambiente (user agent, idioma, escala,
  ecrã, janela, contexto seguro, referer) e o que o browser guarda: IndexedDB,
  *service workers* e Cache Storage, esses a chegar numa segunda resposta.

### Painel direito (quatro vistas)

`Estilos` — as `CSSStyleRule` que batem no elemento, cada bloco com o ficheiro
de origem e o `@media` quando existe, mais o `style=""`, as propriedades
personalizadas medidas no elemento (os nomes são recolhidos nas folhas, porque
percorrer as calculadas não os devolve) e, com a opção ligada, **Herdado de**
para cada antepassado, pedido um a um.
`Calculados` — `getComputedStyle` propriedade a propriedade, sem recortes
(~470 linhas numa página comum). `Caixa` — o diagrama de margem/borda/
preenchimento/conteúdo medido. `Eventos` — os handlers escritos no markup, do
elemento até ao topo; o que o script ligou com `addEventListener` não é visível
a partir da página, e a vista diz isso em vez de fingir a lista completa do
Chrome. A caixa "Filtrar estilos" filtra o que estiver aberto no painel direito.

### Limites assumidos em voz alta

| Limite | O que o painel mostra |
| --- | --- |
| 4000 linhas de árvore (`MAX_ROWS`) | `árvore mostrada até 4000 linhas — o resto está no DOM, desenrola para ver` |
| Irmãos de um nível (60 na cadeia que chega com a medição leve, 200 quando o painel pede o nível) | `… N irmão(s) além destes no mesmo pai — estão no DOM, pede-o ao browser`, e `… N filhos deste nó` quando é o próprio nível que corta |
| 60 regras / 80 declarações por elemento | as regras que cabem, cada uma com a origem e o `@media` |
| 300 linhas de consola | `… N linhas caíram fora do limite de 300` |
| Nível ainda à espera da página | `a carregar este nível na página…` |
| Folha de estilo de origem alheia | `…: folha de origem alheia — o browser não deixa ler as regras` |
| Sem regras que batam no elemento | `Nenhuma regra deste documento bate neste elemento.`; se o documento não tiver folhas, `O documento não tem folhas de estilo; só o atributo style.` |

## Personalizar: tema, cores, escala, bordas e o pop-up de widgets

As escolhas vivem em `public/aw-definicoes.js` (a interface) e em
`public/aw-config.js` (o motor). O motor conhece apenas um sítio para onde se
olha: as propriedades CSS do `<html>`. Cada token é uma linha do catálogo
`TOKENS` com um valor de fábrica, um grupo e um tipo (`cor`, `medida`,
`imagem`, `lista`), e `aplicar()` escreve as diferenças inline na raiz do
documento. Os painéis nunca pintam nada à mão — usam `var(--x, fallback)` e
recebem o que o motor pôs lá.

**Definições > Personalizar** deixou de ser a lista das escolhas: o painel não tem
nenhuma folha de aspeto — fica-se a barra de estado («N escolhas ativas» / «tudo
de fábrica» + «Repor tudo») e a pré-visualização, que nesta separatura ocupa a
sala toda, até ao pé do ecrã. Tudo se faz em cima da página verdadeira, dentro
dela; só o pop-up paralelo de widgets ficou noutro lado (separatura **Dados**,
porque é conteúdo, não aspeto).

A barra do editor é feita de **icones, sem legenda escrita**, ao jeito do Figma:
as sete abas (Pintar, Letra, Medidas, Imagens, Livre, Blocos, Partilha), a
escala em `−  100%  +`
e o Repor, repartidos por grupos que não se partem. O **tema** (claro/escuro) já
não está aqui — foi para a barra de cima da pré-visualização, ao lado do
aparelho: tal como ele, é uma escolha sobre o que se vê, não uma ferramenta de
edição. Em janela estreita — o
telemóvel, com sete abas à vista — **não dobra em duas filas de icones amontoados**:
a escala e o Repor recolhem-se para um botão **`···`** que os abre num menu
centrado por cima da barra, e esta fica com os separadores principais numa linha
só. O nome completo de cada
controlo vive em dois sítios — o `aria-label`,
que o leitor de ecrã lê sempre, e uma **medalha** que se põe sobre o controlo
quando o ponteiro pára em cima (320 ms), quando se chega por teclado (`focus`,
sem atraso) ou quando se toca num ecrã tátil (450 ms). O que é dado continua a
ser texto: o valor de cada deslizador (`10px`, `1180px`), o nome das secções de
imagem, as peças e os rótulos.

| Onde | O que se faz |
| --- | --- |
| barra de cima da pré-visualização | a página mostrada · o tema (claro/escuro) · **um** botão de aparelho que abre um menu (computador, tablet, telemóvel, automático) · recarregar · a cheio |
| icones da barra, no vidro | Pintar · Letra · Medidas · Imagens · Livre · Blocos · Partilha · escala · Repor (em janela estreita, escala e Repor vão para o menu `···`) |
| `Pintar` | a cor de qualquer parte que esteja desenhada, por tema, com palete, seletor e alfa |
| `Letra` | o tipo de letra de todo o interface |
| `Medidas` | escala, solidez das superfícies, cantos, largura das linhas e alvo de toque |
| `Imagens` | ficheiro do disco, endereço ou procura na net, para o fundo e para o logótipo |
| `Livre` | arrastar, esticar e apagar qualquer elemento da página, guardado por página |
| `Blocos` | criar botões novos com uma ação — incluindo código próprio e programas de pilhas |
| `Partilha` | família a família, o que passa de um aparelho para o outro e o que fica só no seu |
| arrastar dentro do vidro | a borda de cada peça e o lugar dela na fila |
| o cartão de uma peça | o rótulo, o símbolo e «Repor a peça» |
| puxar o painel, o cartão, o separador da sala e a beira do quadro | o tamanho e o lugar de cada caixa |
| `Repor` (vidro) / «Repor tudo» (painel) | apagar todas as escolhas |

Cada cor é guardada por tema (`cor.dark` e `cor.light`), por isso mudar o escuro
não estraga o claro. Medidas, imagens, listas e widgets não têm tema: o que se
escolhe serve os dois. Só as diferenças face à fábrica são gravadas, em
`localStorage`, e a barra de estado diz quantas há; «Apagar as escolhas» volta ao
ponto de partida. Parte do estado pode ainda ter **um ramo por aparelho**
(`aw-ui.modos.<modo>.<família>`) — ver «Três modos».

### Imagens: do disco, por endereço ou procuradas na net

É uma **aba do editor do vidro** (o icone da imagem, na barra), não uma folha do
painel. O `input[type=file]` vive portanto dentro da pré-visualização, e abre a
janela do sistema sem problema: a pré-visualização é uma página real do Area Way,
da mesma origem — o que um documento não consegue é abrir essa janela *por outro*.

Tanto a **imagem de fundo** como o **logótipo** aceitam três caminhos, e os três
são a mesma peça do motor (`--bg-img` no `body`, `src` no logótipo + favicon):

| Caminho | O que acontece |
| --- | --- |
| Do disco… | `FileReader` lê o ficheiro e passa-o a `data:image/…;base64`. Não sai a lado nenhum: fica em `localStorage`, nesta página. A miniatura mostra os KB medidos nos bytes reais. |
| Endereço do ficheiro | passa por `urlSegura()` (só `http(s)` ou base64) e é **carregado antes de aplicar**: se não carregar, nada é guardado e a linha diz porquê. |
| Procurar na net | usa a função de pesquisa já existente no separador de imagens (`?tab=images&lean=1`), mostra uma grelha com as miniaturas leves (`thumbnail`) e o domínio de origem; tocar numa medalha aplica o `image_url` — o ficheiro direto — pelo mesmo teste de carga. |

Isto existe por um motivo concreto: o link que se copia da barra do browser é
quase sempre a **página**, não a imagem. `https://wallpaperaccess.com/jungkook-arirang`
é uma página; o que pinta é `https://wallpaperaccess.com/full/26780697.jpg`, e é
esse endereço que a pesquisa devolve. Medido nesta ronda: colar o link da página
produz o aviso e mantém o fundo anterior; a pesquisa ao mesmo tema deu 35
resultados, e a escolha ficou aplicada a `cover / center / fixed`, com o
`body` e a pré-visualização no iframe a mostrá-la (`1200×675 px`, lidos na
imagem que carregou — não do que a pesquisa anunciou).

### Solidez das superfícies: o chão por baixo, não a tinta por cima

Uma imagem de fundo põe a descoberto o que sempre foi translúcido por desenho:
`--bg-input` e `--bg-hover` são `rgba(…, .06)` de fábrica, e qualquer superfície
do catálogo pode receber alfa pelo deslizador que o **Pintar** abre sobre ela.
Para isso não comer a legibilidade, **Medidas > Solidez** é um mínimo de
opacidade (`--aw-solidez`, de 0 a 1, fábrica 0 = deixa tudo como está) que se
aplica às superfícies marcadas
com `chao: true` — barra lateral, cartões, blocos da página de resultados,
campos, interior da barra de pesquisa, fundo dos menus e o cartão e as linhas do
menu de contexto.

O que mudou face à primeira versão é *com que cor* se pisa esse mínimo. Subir o
alfa da tinta deixava véus: `--bg-hover` é branco a 6%, e a 40% continuava branco
— por cima de uma fotografia fazia névoa clara sobre tudo. Agora a superfície é
reescrita com **a cor que teria sobre o chão do tema** (`--bg`, respeitando o que
a pessoa escolheu) e com o alfa do soalho:

```
cor_pinta = tinta ∘ chão            (o que já se vê numa página sem imagem)
alfa_pinta = máximo(alfa_atual, soalho)
```

Daí o comportamento nas pontas, que é o que a barra promete:

- **soalho 0** — nada é escrito na raiz; o aspeto é exatamente o de sempre, com a
  imagem a passar através de tudo o que é translúcido;
- **soalho 1** — cada superfície fica com a cor e a solidez que teria numa página
  sem imagem: a fotografia deixa de se ver através de nada;
- **pelo meio** — a pintura é sempre a cor do interface; o que muda é só quanta
  imagem passa.

Medido no browser com um xadrez de 600×400 em cores puras como fundo, tema
escuro e soalho a 80%: `--bg-hover` e `--bg-input`, que são branco a 6%, passaram
a `rgba(25,25,28,0.8)` — a cor que já tinham sobre o fundo do tema, agora sem
deixar a foto passar — e `--bg-block`, que é `rgba(13,14,18,.7)` de fábrica, a
`rgba(12,13,17,0.8)`. No claro, com o soalho a 50%, `--bg-block` ficou
`rgba(251,251,252,.8)` porque 80% já está acima do mínimo (a barra nunca baixa
uma cor); e depois de pôr essa mesma cor a 30% pelo deslizador, à mesma barra a
50% a pré-visualização pintou `rgba(248,248,249,0.5)` — 248 é a mistura dos 30%
de `#fbfbfc` com o `#f6f6f8` do chão, e o que a barra manda é só no alfa.

As superfícies que não tinham fundo nenhum passaram a tê-lo, senão o soalho não
tinha onde cair: `--bg-block` (grupo **Fundo**, «Blocos da página de resultados»,
`rgba(13,14,18,.7)` escuro / `rgba(251,251,252,.8)` claro) pinta **«Notícias
principais»**, **«As pessoas também perguntam»**, o painel de conhecimento e o
cartão da resposta instantânea — este e o «Resumo de IA» por *debaixo* do
degradê de acento, que era a única tinta que tinham. Toda a superfície com chão
tem deslizador de transparência no **Pintar**, mesmo a que é opaca de fábrica,
para se poder escolher o contrário: mostrar a imagem através dela.

Contornos, divisores e acentos ficam de fora de propósito — um piso de opacidade
neles estragaria o desenho. O fundo da página também saiu do soalho: é ele o chão
com que as outras se compõem, e reescrevê-lo seria um ciclo. O que o motor não
conhece não é tocado: variáveis locais de uma página (as sobreposições do caixote
da imagem, por exemplo) não estão no catálogo e por isso não têm soalho.

### Arrastar e soltar: as peças do interface nas quatro bordas

É **na pré-visualização** que se muda o sítio de cada peça — ao jeito de quando
se arrasta um ícone de ferramenta para outra barra no browser. O painel não tem
listas de peças: a única fila que ali havia para cada uma delas passou a ser o
que se faz em cima da página verdadeira. O que se arrasta são as peças *reais* do
shell, montadas por `public/aw-layout.js` a partir do catálogo `PCAS` do motor:
logótipo, relógio, os quatro ícones de navegação (início, explorar, guardados,
definições), o mosaico dos separadores guardados e o interruptor do tema. Cada
uma vive numa de quatro bordas — `esquerda`, `cima`, `direita`, `baixo` — e a
ordem dentro da borda é a `ordem` do layout.

A pré-visualização é a página verdadeira dentro do iframe: é ela o «verdadeiro
browser» onde se pega nas coisas, e é lá que se afinam os lugares entre vizinhos.
Fora dela, as páginas normais limitam-se a obedecer ao que está guardado, sem
contornos de edição nem peças agarráveis. O aperto de mão é uma mensagem com
origem verificada — `{aw:'aw-layout-edit', on:true}` — e está **sempre ligada**:
o painel manda-a ao abrir e reenvia-a em cada `load` do iframe, porque ao trocar
de página no selector o documento é outro, e o modo vivia dentro do antigo. As
outras duas mensagens que havia (a borda por baixo do ponteiro, a peça tocada)
serviam filas do painel; com as filas retiradas, desapareceram. Foi medido: 8
peças voltam `draggable` com `data-aw-edit` posto.

| Gestos e controlos | O que fazem |
| --- | --- |
| Arrastar uma peça para uma barra | larga-a na borda que estiver por baixo do ponteiro e a peça vai para o fim daquela fila; a barra acende-se enquanto se passa por cima |
| Arrastar uma peça para cima de outra | pô-la na mesma borda, naquele lugar — acima ou abaixo da peça tocada, conforme o ponteiro cai na metade de cima ou de baixo |
| `Tab` para chegar a uma peça | no modo de arrasto cada peça recebe `tabindex`, por isso o teclado chega-lhe |
| `←` `→` | o mesmo arrastar no teclado: trocam-na de lugar na barra; na ponta da fila não fazem nada |
| `↑` `↓` | passam-na para a barra seguinte, na ordem `esquerda, cima, direita, baixo`, e fica no fim dela |
| `Enter` | abre o cartão da peça; `Esc` fecha-o |
| «Repor a peça», no cartão | apaga as escolhas dessa peça; aparece só quando ela foi alterada |

Foi medido com um arrastar de verdade: a peça do relógio largada sobre a barra de
direita escreveu `{ordem: […], borda: {relogio: "direita"}}`, acendeu `direita=1`
(as outras três a 0) e a pré-visualização mudou-se sozinha pelo evento `storage`;
largada depois sobre a peça do *explorar* voltou para a borda de origem no lugar
certo, e o `borda` desapareceu do delta. No fim, com a ordem de fábrica reposta,
a chave `layout` apagou-se inteira. Ao teclado, `→` trocou `logotipo` e `relogio`
de lugar e manteve o foco na peça; `↓` do logótipo escreveu `borda:{logotipo:
"cima"}`.

O estado vive em `layout()` (`{ordem, borda, rotulo, simbolo}`) e grava apenas
deltas em `localStorage['aw-ui']`. A `ordem` é canonicizada por borda ao gravar,
por isso mexer numa fila não escreve uma lista interminável. Os rótulos passam
por `textoLimpo()` e vão para `textContent`; os símbolos só podem ser um dos 12
do catálogo (`svgDe()`), nunca texto solto.

A geometria é toda de `public/aw-layout.css`, que só age num shell assinado com
`data-aw-layout` — sem JavaScript a página fica exatamente como estava. **A
borda de cima não é uma faixa ao largo da página**: cada página já tem um canto
superior direito (`.aw-hdr`, `.home-topbar`, `.g-hdr-right`, por esta ordem) e é
lá que a barra se mete, porque era ali que o mosaico e o interruptor do tema
sempre viveram. Medido numa janela de 916 px, com o layout de fábrica: a barra
fica em 778,28 com 106×34 dentro de `.aw-hdr`, `--aw-cima` é 0 px, a coluna
principal começa no cimo e a lateral ocupa os 735 px todos. Sem canto onde se
encostar, a barra fica no topo do shell e encolhe para a direita
(`align-self:flex-end`), que é o preço mais baixo que há.

As laterais ficam coladas ao cimo, e a última peça de uma barra vertical vai ao
fundo (`margin-top:auto`) **só quando a barra tem três peças ou mais** — com
duas, uma no cimo e outra no pé não foi escolha de ninguém. Por isso, na página
de resultados, onde a borda esquerda só tem logótipo e relógio, os dois ficam um
ao lado do outro (medidos 58×30 e 67×31, em 18,22 e 14,74). Abaixo de 860 px não
há 104 px à espera ao lado: as linhas deixam de ser caixa (`display:contents`) e
as barras passam a filhos directos de um shell que enrola, por isso as duas
laterais cabem numa só fila colada ao cimo e só o conteúdo e a barra de baixo
ocupam a linha inteira. Medido na pré-visualização a 718 px, em modo de arrasto:
`esquerda` 127×53 e `direita` 84×53 na mesma linha, conteúdo a começar em 53,
`scrollWidth` 718 = largura da janela. Eram 47 + 60 empilhados, e 131 quando a
borda de cima ainda era faixa. Só `.aw-nav-item` cresce para preencher; logótipo
e relógio ficam ao seu tamanho.

### Icones, medalha e cabo (`ICONES`, `icone()`, `ligarDica()`, `cabo()`)

A ferramenta deixou de escrever o nome de cada controlo ao lado dele. Em vez
disso tem um catálogo de 26 **icones desenhados à mão** em `aw-config.js` —
`viewBox` 24×24, traço 1.6, `currentColor`, sem biblioteca externa e sem emoji —
e `icone(nome)` devolve o `<svg>` já com `aria-hidden`, aceitando também os ids
dos 12 símbolos das peças (`globo`, `lupa`, `sol`, `lua`…), para o tema e a
procura na net não desenharem outra vez uma forma que já lá está. Um nome que não
existe devolve `null`, e quem constrói o botão decide o que fazer: os botões do
editor passam a ter o nome escrito, em vez de ficarem com um quadrado vazio — o
contrário seria UI mentirosa.

A **medalha** (.aw-dica) é a camada que diz o nome de quem está sob o ponteiro.
Não é o `title` do browser por dois motivos medidos: tem de levar as cores do tema
escolhado, e a página de resultados não carrega a folha comum — por isso o CSS vai
injetado como `<style id="aw-ferramenta-css">` e a camada vive no documento que a
pede, a sala e o vidro incluídos. Os atrasos são os do Figma, e cada um tem uma
razão: 320 ms ao ponteiro (não salta em cada passagem), 0 ms ao `focus` (quem vai
por teclado quer ler já) e 450 ms ao toque em ecrã não-rato (senão aparecia em
cada carregar normal). `ligarDica(nó, texto)` aceita **função**: é assim que um
controlo cujo nome muda com o estado fica ligado uma única vez.

O **cabo** é o gesto partilhado pelas duas salas: `pointerdown` no punho,
`pointermove` com o deslocamento já convertido, `pointerup` com captura libertada,
e `data-aw-arrasto` na raiz enquanto dura (para o texto não se selecionar). A
conversão é uma linha — `clientX / escala()` — e é o que permite ao mesmo `cabo`
servir a sala das Definições (`html{zoom:1}`, logo 1) e o vidro dentro da
pré-visualização (a escala de toda a interface). Toda a caixa moldável do projeto
passa por ele: as alças do painel e do cartão, o separador de colunas e a beira do
quadro.

### O editor dentro da pré-visualização (`public/aw-editor.js`)

O trabalho faz-se na página, não na lista. Com a separatura **Personalizar**
aberta, o painel manda `{aw:'aw-layout-edit', on:true}` à pré-visualização e não
a desliga mais: esta ganha uma barra de ferramentas de **só icones** — tema
(sol/lua), as sete abas (pintar, letra, medidas, imagens, livre, blocos,
partilha), a escala em `− 100% +` e o repor. Nenhum deles tem legenda escrita;
cada um tem `aria-label` integro e medalha (ver acima), e os que mudam de nome
conforme o estado — o tema e o repor — têm uma medalha que **lê** esse nome no
momento, em vez de acumularem ouvintes novos a cada desenho. Sai-se do que estiver
aberto com `Esc` ou com o «×» da aba aberta; a barra em si é o estado por omissão
do vidro. O aperto de mão vai com o documento, por isso ela reaparece sozinha
depois de «Recarregar» e ao trocar de página no selector — medido: `data-aw-edit`
posto, as peças agarráveis, as barras vazias ainda desenhadas para se poder largar
nelas, e os oito botões que a barra tinha na altura, todos com `<svg>` e
`textContent` vazio — hoje são dez, com o **Livre**, o **Blocos** e a
**Partilha**. Nem o aparelho nem o **tema** estão aqui: ambos vivem na barra de
cima da pré-visualização, ao lado do selector de página — são escolhas sobre o
que se vê, não ferramentas de edição (ver «Três modos»).

**A barra parte-se em grupos, e cada grupo não se parte.** Os botões estão em
cinco caixas `.aw-ed-g` — aparência (pintar, letra, medidas, imagens);
página (livre, blocos, partilha); escala; repor; e o **`···`** que abre as
ferramentas recolhidas — e a barra organiza-se **entre** grupos. Os divisores
finos saíram: numa fila estariam no meio e noutra no começo, e a separação passa
a ser o espaço entre grupos. Uma caixa `flex` com `wrap` não sabe dizer a largura
de que precisa — o browser resolve-a pela linha mais larga — por isso
`caberBarra()` mede a barra com o `wrap` e o `max-width` desligados e escreve a
largura à mão: o pill de uma linha quando cabe. Quando **não** cabe, em vez de a
deixar dobrar em duas filas de icones amontoados — que foi o que a pessoa achou
demasiado, «desformatam a barra, são muitos de uma vez» — recolhe a escala e o
repor para o menu `···` e volta a medir: ficam os sete separadores principais
numa linha só. Dentro do menu, onde há lugar para o nome por extenso, cada
ferramenta é uma **fila rotulada** («Escala», «Repor tudo») com o controlo à
direita; na barra esses mesmos grupos voltam a ser só icones, e o botão `···`
pinta-se como um separador ligado enquanto o menu está aberto. Medido: no quadro
de 875 px a barra fica em **495×46**, uma fila,
com tudo à vista e o `···` escondido; no quadro de 390 px fica em **370×46**, uma
fila, com escala e repor dentro do menu (que abre centrado sobre a barra, dentro
da janela, e fecha ao carregar fora ou com `Escape`). Antes disto, no mesmo
quadro de 390 px, dava **187×163** — uma fila por grupo, a tapar metade da
página.

**As caixas são moldáveis e não saem da janela.** Painel e cartão são
construídos pelo mesmo `caixaFlutuante()`: um cabo no cabeçalho, três alças
(direita, em baixo, canto) e um estado `{l,x,y,w,h}` em *píxeis da folha*. Não
há lugar de origem escondido nem cais: uma caixa abre **sempre ao meio** da
janela de personalização (`centrar()`), e a partir daí todos os caminhos que lhe
mexem — arrastar o cabo, puxar uma alça, as setas do teclado, o `html{zoom}`, a
janela redimensionada, ou uma escolha que mude o tamanho do conteúdo — passam por
`conter()`, que a prende inteira lá dentro com 6 px de folga. Uma caixa que não
caiba na janela é encolhida até caber, com os mínimos de 240×140. `Enter` ou
`Espaço` com o cabo em foco, uma dupla-clique nele, ou o icone da mira do cartão
devolvem-na ao meio **mantendo o tamanho** que a pessoa lhe deu.

Medido com a pré-visualização em 715×368: o painel abriu em `143,83` com
`430×202` — que são as contas de centrar, não um número de fábrica; um arrasto de
`+900/+900` parou em `279,160` e um de `−900/−900` em `6,6`, nos dois casos com a
caixa inteira visível; `Enter` no cabo devolveu-a ao meio. Ao recarregar a
pré-visualização, o painel voltou onde tinha ficado e com a última aba aberta,
porque `aw-vidro` é por-chave e não por documento.

O `aw-vidro` é chave à parte do `aw-ui` de propósito: a geometria dos painéis
desta sala de edição não é uma escolha de personalização das páginas, e «Repor
tudo» não tem nada a ver com o lugar onde cada pessoa pôs o painel. O mesmo
raciocínio deu o `aw-sala` às medidas da sala das Definições.

Os gestos, e o que cada um realmente faz:

- **Pintar** — ao passar o ponteiro, um marco desenha-se sobre a caixa e uma
  ficha diz *o que aquilo é*, por medição: compara a cor calculada de cada
  superfície com a que cada token do tema tem naquele momento. Com um dono certo,
  a ficha diz «Interior da barra de pesquisa · o fundo disto». Com vários, não
  escolhe ao calhas: «pode ser: Texto principal · Título de cada resultado».
  Num degradê, o browser não devolve os participantes pela comparação de valor
  (o Chrome serializa as paragens como `color(srgb …)`), por isso a ficha diz
  «o degradê disto · carrega para ver as cores que lá entram» e é o **carregar**
  que mede: cada candidato é pintado com uma sentinela (`rgb(3, 7, 11)`
  `!important` na `:root`), lê-se o que se mexeu, e restaure-se de imediato. O
  editor abre-se então com os participantes *medidos* — no `.g-searchbar-wrap`
  foram dois, «Acento» e «Acento do degradê», e ao escolher o segundo só a
  paragem `--plasma-2` mudou de verdade.
- **Carregar numa peça** (fora do Pintar) abre o **cartão** dela no meio da
  janela:
  nome, o que ela realmente aceita (rótulo e grelha dos 12 símbolos nas que os
  têm; nas outras o cartão diz só aquilo — que o lugar dela se muda arrastando) e
  «Repor a peça». O mesmo clique marca a peça em `aw-layout`, e é esse contorno
  que ela tem: já não há linha nenhuma no painel que se abra em paralelo.
- **Letra** e **Medidas** escrevem nos mesmos tokens que o Pintar pinta — escala,
  solidez, cantos, larguras, alvo de letra. O painel lê-os quando a pré-
  visualização mexe neles (`onChange` com origem `externo`), e é por isso que a
  contagem de escolhas na barra de estado se atualiza sozinha.
- **A pega da largura** — em Medidas, quando `--content` está mesmo a limitar a
  coluna, aparece uma pega na margem direita da coluna da pré-visualização:
  puxá-la é o deslizador `--content`, ao olho. Medido a 75%: um puxão de 90 px
  visuais deu 760 → **880** (90/0,75), a coluna foi atrás, e o deslizador ficou
  em «880px». Quando o valor *não* está a limitar nada — o
  deslizador não desce de 760 e a pré-visualização estreita cabe toda antes
  disso — a pega não aparece, e a nota por baixo dos deslizadores diz porquê em
  vez de deixar um controlo mudo.
- **Repor** é a única coisa destrutiva e pede confirmação: «Apagar todas as
  escolhas e voltar ao estado de fábrica?».

A geometria é toda ela em *píxeis da folha*, porque `html{zoom}` multiplica o que
se mede (`getBoundingClientRect`, `clientX`, `innerWidth`) mas não o que se escreve
nos estilos: marco, ficha, cartão e pega dividem sempre por `AwConfig.escala()`.
Medido a 0.75, 1 e 1.5 sobre a barra de pesquisa — o marco coincidiu com a caixa
em **0, 0, 0, 0** de diferença (left/top/width/height), e a ficha coube-se dentro
do vidro em todas as escalas. O cartão já não procura um lado livre ao pé da
peça: abre no meio da janela como as outras caixas, e a escala volta a prendê-lo
lá dentro porque `conter()` corre também no `onChange` do zoom.

A sincronia dos dois lados é por **mensagem**, nos dois sentidos, com uma guarda
de eco: cada documento lembra o último estado que emitiu ou aplicou e ignora o
que reconhece. Era isto que fazia o vai-e-vem infinito quando a comparação era
feita contra o `localStorage`, que é partilhado. Medido: escrever `--r` = 4 no
editor da pré-visualização pôs o deslizador do vidro em «de fábrica: 10px · 4px»
e o contador das Definições em «1 escolha ativa», e não saiu segunda mensagem
nenhuma. O `cfg` viaja como **texto**, porque é assim que se lê do armazenamento:
um objeto ao lado da mensagem escreveria «[object Object]» na chave e perdia
todas as escolhas daquela página — o motor recusa agora o que não for string.

### Todas as páginas se personalizam, Definições incluídas

O selector da pré-visualização tem as cinco páginas do Area Way: pesquisa,
início, explorar, guardados e **Definições**. A página das Definições estava
fora da lista, e por isso não havia maneira de a personalizar — o editor só
existe dentro do `<iframe>` (`aw-editor.js` sai logo quando
`window.parent === window`), e sem ela no selector a ferramenta não se podia
editar a si própria. Agora pode, e é a mesma mecânica das outras páginas: o que
se escolhe guarda-se por página (`aw-ui.livre['/definicoes.html']`) e a página de
Definições a sério obedece, porque carrega os mesmos ficheiros.

Medido: com **Definições** na pré-visualização, o vidro apareceu com as abas
todas e o modo de edição ligado, o `aw-layout` achou as 8 peças e montou as 4
barras, e um arrasto no modo **Livre** escreveu o deslocamento do elemento com o
seletor real dele, em `/definicoes.html`. Recarregando as Definições de topo —
fora de qualquer edição — o elemento movido tinha o `transform` guardado e
`data-aw-livre="1"`. A pré-visualização de Definições traz dentro de si outra
pré-visualização, porque é a página real; a recursão pára aí, já que a de dentro
abre na opção por omissão (a página de pesquisa) e a escolha do selector não se
guarda.

### Modo livre: qualquer elemento para outro sítio (`public/aw-livre.js`)

Na aba **Livre** do vidro o gesto é o do Figma, mas o que se agarra é a página
real: um clique escolhe o elemento, arrastá-lo desloca-o, as alças do contorno
esticam-no e os quatro números fazem o mesmo para quem prefere escrever. Também
se apaga, e «Mostrar outra vez» devolve-o.

- **O que se guarda** é o seletor real do elemento — o mesmo que o inspetor
  mostra — mais `{x,y,w,h}`, numa lista por página dentro de `aw-ui`. Um id de
  sessão não sobrevive a um recarregar, e um elemento sem id não tem outra
  maneira de ser reconhecido.
- **Deslocar é um `transform: translate(…)`**, não uma posição absoluta: o
  elemento continua no fluxo, o lugar dele fica onde estava e o resto da página
  não se desarruma. `position:relative` só se escreve quando o elemento era
  `static`, e um elemento `inline` passa a `inline-block` porque `transform` não
  se lhe aplica.
- **Esticar** escreve `width`/`height` e, num item flex, também o `flex-basis`
  desse eixo com `flex-grow/shrink` a zero — sem isto o pai continuava a mandar
  na medida e a alça mexia-se sem a página mexer. Quando é a página que limita
  (`max-width`), a ficha diz o tamanho que se mede em vez de fingir que o gesto
  funcionou.
- **Apagar é esconder** (`display:none`), nunca tirar do DOM: a página tem
  scripts ligados ao que lá está e arrancar um nó partia-os sem maneira de os
  refazer. Há recusas ditas em voz alta — o `html`/`body` («é a página inteira»),
  a barra dos botões criados («tira-se na aba Blocos») e qualquer antepassado do
  editor («é o sítio de onde se repõe o que se apagou»).
- Os números são **píxeis da folha**: com `html{zoom}` a crescer o interface, o
  que se mede é visual e o que se escreve não é, por isso quem arrasta divide
  pela escala.
- Um `MutationObserver` (só `childList`, com 200 ms de descanso) volta a aplicar
  tudo quando a página se redesenha — sem ele um elemento movido dentro dos
  resultados de uma pesquisa voltava ao sítio assim que a lista fosse refeita.
  Enquanto um gesto está no ar o motor fica suspenso, para não aplicar por baixo
  do que a pessoa está a arrastar; guardar é sempre a última coisa do gesto.

O gesto só existe na pré-visualização; as outras páginas cumprem o que está
guardado. Medido nas duas direções: arrastar um botão da barra dos blocos dentro
do vidro escreveu `{s:'#aw-blocos > button', x:80, y:-120}` e a página de
pesquisa aberta por si, fora de qualquer edição, mostrava esse mesmo botão em
`100,566` — o sítio de fábrica menos os 120 px.

### Botões criados: a barra, as ações e o código próprio (`public/aw-blocos.js`)

Um **bloco** é um botão novo — nome, icone do catálogo e uma ação — que vive numa
barra real injetada em todas as páginas (`id="aw-blocos"`, canto inferior
esquerdo). A barra só existe quando há pelo menos um botão e some-se quando a
lista fica vazia. Nomes vão por `textContent` e icones só saem do catálogo: nada
do que a pessoa escreve entra em `innerHTML`.

As ações são uma lista fechada — abrir no separador atual, abrir numa janela, pesquisar,
copiar, alternar o tema, escrever num token, esconder um elemento — mais três
para quem quiser ir além: **código próprio** e **programa de blocos** (abaixo), e
o `esconder`, que diz «até recarregar» porque é mesmo isso que faz. Cada botão
tem uma medalha que diz o que ele faz com os valores que tem, e um endereço
inválido ou um elemento que não existe produzem uma frase na barra em vez de um
clique mudo. Dentro do vidro o clique não executa — ali a barra é matéria-prima
para arrastar e editar — e é o **«Fazer agora o que este botão faz»** da aba
Blocos que o corre a sério.

**Mover os botões são dois gestos, e cada um tem o seu sítio.** Na aba **Blocos**
arrastar um botão para cima de outro troca-lhes a ordem na barra (soltar num vão
da barra atira-o para o fim) — é o mesmo que as setas da lista, mas ao olho, e o
alvo fica marcado com um contorno tracejado antes de se soltar. No modo **Livre**
arrastar leva o botão, ou a barra inteira, para qualquer ponto da página, e isso
guarda-se por página. O arrasto nativo de HTML5 é **cancelado fora da aba
Blocos**: enquanto estava ligado em todo o lado, o browser roubava o ponteiro ao
modo livre a meio do gesto — o elemento movia-se no ecrã e nunca era guardado, e
fora da edição voltava ao sítio. Medido: `dragstart` permitido com
`effectAllowed:'move'` na aba Blocos (`data-aw-blocos-modo="1"`) e
`defaultPrevented:true` na aba Livre.

**Código próprio** é JavaScript escrito pela pessoa, guardado no armazenamento
deste browser, e corre com tudo o que a página vê — o alcance de um marcador de
código do browser, e o editor diz isso antes de se guardar um. Recebe `Aw`:

| Em `Aw` | O que é |
| --- | --- |
| `config` | o motor de personalização (`AwConfig`), tokens e temas incluídos |
| `aviso(texto)` | uma frase na barra dos botões, durante 5 s |
| `página` / `documento` / `document` | o documento — três nomes para o mesmo objeto, porque o código que alguém já tem escrito usa os do browser |
| `janela` / `window` | a janela |
| `endereço` | o `pathname` da página |

O resto da página está ao alcance normal do JavaScript, e o corpo corre dentro de
uma função `async`: `await` funciona e um `return` no fim devolve da função, não
da página. Um erro — de sintaxe, de execução ou uma promessa rejeitada — aparece
na barra como «O código deste bloco rebentou: …», em vez de morrer em silêncio na
consola. Cabem 100 000 caracteres (o teto era 2 000, o que cortava um script a
sério a um quinto); o campo é monoespaçado, não dobra linhas e o `Tab` indenta.

Medido com um script real de **10 421 caracteres** — uma interface de ecrã cheio
com folha de estilos injetada, anéis animados e um `<canvas>` de partículas:
colado inteiro no campo (`maxLength=100000`), guardado com 10 050 caracteres, que
é o que fica depois de uma `<textarea>` normalizar `CRLF` em `LF` como faz com
qualquer colagem, e terminado em `})();` — sem corte. Correu pelo «Fazer agora…»
dentro do vidro (camada presente, `<style>` injetado, `<canvas>` de 700×368 com
pixéis desenhados, aviso «⚡ A inicializar Quantum Interface…», `z-index`
2147483647) e correu outra vez **fora da edição**, ao carregar no botão da barra
na página de pesquisa (`<canvas>` 892×735); o botão «FECHAR» da própria camada
tirou-a do DOM com a folha de estilos. `await Promise.resolve(42)` deu «await deu
42 em lisboa · Area Way Search»; um `throw` de propósito deu «O código deste
bloco rebentou: rebentou de propósito»; `isto não é javascript ((` deu
«…: Unexpected identifier 'não'».

### Programas de pilhas, ao jeito do Scratch

Um bloco do tipo **Programa de blocos** é uma lista de pilhas. Cada pilha tem um
chapéu — «quando inicia», que corre ao carregar no botão, ou «quando receberes a
mensagem X», que corre quando outra pilha difundir X — e blocos que correm por
ordem: `diz`, `espera`, `repete` (com uma caixa dentro de si), `muda o estilo
de`, `cria`, `esconde`, `troca o tema`, `escreve no token`, `copia`, `pesquisa`,
`abre`, `difunde a mensagem` e `código próprio`. As famílias têm cores, como no
Scratch, e as duas maneiras de programar vivem na mesma pilha: o bloco de código
próprio é a porta para quem quer ir além do que o intérprete oferece.

Não há código gerado: é um intérprete pequeno que faz o que cada bloco diz, por
isso um bloco que não exista não rebenta — diz «Bloco desconhecido no programa:
…». O que falta num bloco (o elemento que não há, o token que não se disse)
também é dito em vez de ficar calado. As pilhas correm encadeadas por promessas,
para que o `espera` espere mesmo, e uma pilha que rebente diz qual foi sem
levar as outras atrás. O que se guarda passa por um saneador com limites: 20
pilhas, 200 blocos por pilha, quatro níveis de `repete` e comprimentos presos
por campo — menos no código próprio, que tem o teto largo de cima.

Medido fora da edição, ao carregar no botão da barra: uma pilha «quando inicia»
com `diz` → `cria h1` → `repete 2 × espera 0,05 s` → `difunde «pinta»` → `diz`
mostrou na barra «a começar» e depois «acabou», criou o `<h1>` com o CSS todo
escrito no bloco, e a segunda pilha, «quando receberes a mensagem pinta», mudou o
fundo do `body` para `rgb(17,34,51)` — o `#123` que ela dizia. As duas pilhas
sobreviveram ao saneador (1 151 caracteres de JSON guardado).

### Três modos: computador, tablet e telemóvel

Uma posição desenhada num ecrã largo desforma-se num ecrã pequeno — foi o que se
viu — por isso a aplicação passou a ter três modos e o estado tem um ramo por
modo. Em `public/aw-config.js`:

| Modo | Quando | Largura da pré-visualização |
| --- | --- | --- |
| `pc` | janela com 1100 px ou mais | a sala toda |
| `tablet` | janela entre 700 e 1099 px | 768 px |
| `telemovel` | janela com menos de 700 px | 390 px |

**O aparelho escolhe-se na barra de cima da pré-visualização**, entre o selector
de página e os botões do tema, de recarregar e de cheio: **um só botão** mostra o
icone e o nome do aparelho em uso e abre um menu com as opções — computador,
tablet, telemóvel e automático. Cada linha do menu é um `menuitemradio` com o
icone, o nome, uma nota e um visto, e leva `aria-checked` quando é a escolhida; o
botão escreve `Automático · Tablet` em automático, porque aí o aparelho é o que a
largura da janela decide, e a linha correspondente mostra a nota ` — agora Tablet`.
Eram quatro ou cinco icones lado a lado; passaram a um, porque ocupavam meia barra
por uma escolha só. Não é uma ferramenta de edição, é uma escolha sobre o que se
está a ver, por isso não vive na barra do editor — e o botão de tema mudou-se para
esta barra com ele. Escolher um aparelho escreve `aw-ui.modo` e faz o quadro
assumir a largura dele, ao centro da caixa; «Automático» apaga a chave e devolve a
decisão à largura da janela. O menu fecha ao escolher, ao carregar fora e com Esc,
e nunca sai da janela: se a barra estiver encostada à borda direita, abre para a
esquerda. Em janela estreita o grupo do aparelho passa inteiro para a linha de
baixo, como o resto: medido com a coluna da pré-visualização forçada a 390 px, a
barra de cima ficou em duas filas (título + página; aparelho + ações), 370×84, sem
`scrollWidth` a mais e sem nenhum controle fora dela.

Nem tudo se separa por modo — quem usa decide, família a família, na aba
**Partilha** do editor:

| Família | Por omissão | O que guarda |
| --- | --- | --- |
| `layout` | por modo | logótipo, relógio, navegação, separadores e tema: borda e ordem |
| `livre` | por modo | o que se arrastou e esticou em cada página |
| `apagados` | por modo | o que se escondeu em cada página |
| `blocos` | por modo | a barra de botões novos, com as ações e os programas |
| `widgets` | partilhado | o pop-up paralelo: largura e widgets escolhidos |
| `medida` | partilhado | escala, solidez, cantos, largura das linhas, alvo de toque |

As **cores, as imagens e o tipo de letra não têm interruptor**: são a mesma
identidade em qualquer aparelho, e continuam ao nível de cima do `aw-ui`.

**Como se guarda.** O ramo do computador fica no nível de cima do `aw-ui` — foi
lá que tudo foi feito até aqui, por isso nada se perde e não há migração nenhuma;
os outros dois vivem em `aw-ui.modos[<modo>][<família>]`. `aw-ui.porModo` guarda
só as diferenças face à tabela de cima (`{"layout":false}` quer dizer «o layout
passou a ser partilhado»), e `cfg()` resolve o ramo ativo uma vez, o que fez todos
os leitores que já existiam — `layout()`, `livre()`, `apagados()`, `blocos()`,
`widgets()`, `aplicar()` — ficarem a saber de modos sem mudarem uma linha. Medido:
com `layout` separado, mover o logótipo para a direita em computador escreveu
`aw-ui.layout.borda.logotipo = "direita"` e o telemóvel continuou a ler
`"esquerda"`; um ramo por modo, sem fugas.

Quando se separa uma família, o computador fica com o que já tinha e o tablet e o
telemóvel começam de fábrica — uma posição de ecrã largo não cabe num ecrã
pequeno. Quando se volta a partilhar, o que cada modo tinha **continua guardado**:
o ramo fica parado, não se aplica nem conta para a contagem de escolhas, e volta a
aplicar-se se a família se separar outra vez. É o que a nota da aba diz, e é o que
o código faz (`podar()` só apaga ramos vazios ou de modo desconhecido).

**A deteção usa o `window.innerWidth` cru**, não o dividido pela escala: era o
caminho para uma recursão (`escala() → cfg() → modoAtual() → modoDetetado() →
escala()`) e, além disso, o zoom é uma escolha de tamanho, não uma troca de
aparelho.

**A pré-visualização herda o modo do pai.** O quadro é sempre mais estreito do
que a sala, por isso um documento emoldurado não se mede a si próprio: adota o
modo que as Definições detetaram, senão uma janela de 1101 px mostrava um tablet e
as posições arrastadas iam parar ao ramo errado. O modo viaja na mensagem de
`aw-config` que já existia (`modo`, com a sua guarda de versão `vistoModoV`) e é
tratado **antes** da guarda de eco — uma janela redimensionada não muda texto
nenhum do `cfg`, e sem isto a mensagem caía. Medido: quadro forçado a 390 px,
`innerWidth` 388 lá dentro e, ainda assim, `modoDetetado()`, `modoAtual()` e
`data-aw-modo` nos dois documentos em `tablet`, porque era isso que a janela de
907 px dizia.

Os módulos que desenham já ouviam o `onChange`, por isso a troca de aparelho
redesenha sozinha: `aw-layout.js` recoloca as peças, `aw-livre.js` reaplica (e
desfaz primeiro, o que limpa os `transform` do ramo anterior), `aw-blocos.js`
redesenha a barra e as Definições atualizam a contagem.

### A sala das Definições também se molda (`public/aw-definicoes.js`)

A ferramenta tem três medidas próprias, todas em `localStorage['aw-sala']` e
nenhuma no `aw-ui`:

| O que | Como se muda | Onde se guarda |
| --- | --- | --- |
| largura da pré-visualização | separador vertical no meio do caminho entre as listas e o quadro (`←` `→`, ±20 px; `Shift`, ±60) | `col` → `--df-col` na grelha |
| altura do quadro | alça na beira de baixo da caixa do iframe (`↑` `↓` idem) | `alt` → `--df-alt`, e `altIm` → `--df-alt-im` em modo cheio |
| pré-visualização a cheio | icone do canto do quadro, e `Esc` para sair | `im` |

O separador só existe quando a sala tem duas colunas: abaixo de 1100 px a grelha
passa a uma coluna e o alvo é `display:none` — um punho que não agarra nada é
pior do que não ter punho. Em modo cheio caem as bordas de navegação (o
`aw-layout.js` desfez a `.aw-sidebar` em bordas, por isso é às bordas que se manda
calar), o cabeçalho e a coluna das listas, e a altura passa a valer a janela toda;
o botão fica com `aria-pressed="true"` e com o icone de sair, e o estado sobrevive
a um recarregar.

Dois botões de icone foram para o cabeçalho do quadro no lugar do botão
«Recarregar» escrito: recarregar e cheio. A barra de cima ficou com o título, o
selector de página, o botão do aparelho (um, com menu — ver «Três modos») e as
ações do tema, de recarregar e de cheio. Uma
janela de teste a 907 px não deixa medir a sala a duas colunas, por isso o que foi
medido aqui foi o **caminho do gesto**, não o aspeto: um `pointerdown/move/up` no
separador escreveu `--df-col: 487px` (o teto `innerWidth − 420`, exatamente) e
`aw-sala.col = 487`; uma `←` somou 20 e ficou no teto; a alça da altura levou o
quadro de 370 a **470** px com um puxão de 100, guardou `alt: 470`, e ao
recarregar o quadro voltou a 470 sem qualquer escrita. O `aw-sala` foi apagado no
fim, como todo o resto do teste.

### A escala é o `Ctrl` +/− que só cresce o Area Way


`--aw-zoom` (0.75 a 1.5, de 5 em 5) aplica-se como `zoom` no `<html>`, portanto
magnifica o layout: letras, botões, cartões e janelas crescem todos juntos, e as
`@media` continuam a ver o mesmo de antes. Daí duas regras que atravessam o
projeto inteiro:

- **nenhum cálculo de posição usa `window.innerWidth`** — vai-se sempre por
  `AwConfig.vidro()`, que devolve `{w: innerWidth/escala, h: innerHeight/escala, z}`,
  porque o `zoom` multiplica o `getBoundingClientRect()` mas não divide o
  `innerWidth`;
- **o ecrã dimensiona-se por `--aw-vw` / `--aw-vh`**, não por `vw`/`vh`, que
  também não sentem a escala.

Foram medidas as duas pontas: a 1.5 e a 0.75, os cartões dos menus e do inspetor
cabem dentro do ecrã, o `overflow-x` é 0 e fechar no scroll continua a funcionar.

**A sala das Definições não cresce com ela.** `definicoes.html` tem
`html{zoom:1}`: a ferramenta é uma coisa, a página desenhada é outra, e uma sala
que se ampliasse a si mesma empurrava a pré-visualização — que é onde se
trabalha — para fora do ecrã (medido: com a escala a 1.5 o quadro ia ter o topo
a 2420 px, numa janela de 735). Por causa disso `AwConfig.escala()` deixou de ser
um número lido da configuração e passou a ser **medido no documento**
(`getComputedStyle(html).zoom`), porque é a escala *desta* folha que conversões
como `--aw-vw` e as coordenadas dos menus têm de respeitar. A nota por baixo dos
deslizadores do «Medidas» diz-no, em vez de deixar um controlo parecer partido.

### Pop-up paralelo de widgets (`public/aw-widgets.js`)

É o segundo cartão, ao lado do menu de contexto: um `contextmenu` passa a abrir
dois pop-ups em vez de um, e as widgets escolhem-se **arrastando** as peças da
bandeja para dentro da caixa, em Definições > **Dados**.

O catálogo são quatro widgets, todas com dados verdadeiros:

| Widget | De onde vem o que mostra |
| --- | --- |
| Relógio e data | `Date()` do sistema, ao vivo; o temporizador é desligado quando o painel fecha |
| Páginas guardadas | `AwTabs.getAll()` — as que estão neste browser; um clique abre a página no separador atual; se não houver nenhuma, o cartão diz que não há nenhuma |
| Sob o cursor | o elemento onde o menu foi aberto, medido: etiqueta, largura, altura, posição e `href`/`src` |
| Separadores da pesquisa | os `.g-tab[data-tab]` que a página tem naquele momento, com o em uso marcado; o clique é um clique real |

O cartão é desenhado pelo mesmo motor do menu e pinta-se com os tokens `--aw-ctx-bg`,
`--aw-ctx-row`, `--aw-ctx-row-hi` e `--aw-ctx-fg`. Vivem na **raiz** do documento
e não só como reserva dentro do menu, porque é da raiz que o **Pintar** parte
para reconhecer uma cor: enquanto só existiram como valor de recurso dentro do
componente, o editor da pré-visualização não as conseguia nomear, e haveria uma
escolha guardada que nenhuma peça da página mostrava. Medido depois da mudança:
o Pintar nomeia «Texto do menu de contexto» e escreve `cor.dark.--aw-ctx-fg`; no
claro o cartão é `#fff` e no escuro `rgb(38, 43, 69)`, à medida que o `Tema`
vira. Por isso o que se muda no Pintar muda-o também. A largura (180 a 420 px)
ajusta-se com o deslizador da linha em **Dados** ou agarrando a pega do próprio
pop-up — e a medição vai para a configuração ao largar.

### Limites assumidos em voz alta

- **Os dois cartões lado a lado precisam de 900 px de conteúdo.** A conta é
  feita com a escala dentro (`vidro()`), por isso descer a escala também conta
  como alargar a janela. Abaixo disso o pop-up de widgets **não aparece** — não
  há empilhamento nem remendo; nas Definições o interruptor fica desligado com a
  mensagem medida: «Precisam de 900 px para caberem lado a lado com o menu. Esta
  janela tem N px — alarga-a ou desce a escala para as poder ligar.»
- **A escala é só do Area Way.** Os sites externos abrem no separador atual e
  têm o layout deles; `--aw-zoom` não os controla.
- **Só a moldura se arrasta, nunca o conteúdo.** As peças do catálogo são o
  logótipo, a hora, os ícones de navegação, o mosaico de separadores e o
  interruptor do tema. A barra de pesquisa e os separadores web/imagens/notícias/
  vídeos ficam de fora, deliberadamente: são conteúdo daquela página, não estrutura
  do interface. Na pré-visualização da página de resultados, aliás, só aparecem
  as peças que essa página tem — os quatro ícones de navegação vivem em `COM_NAV`
  (todas as páginas *menos* `aw-search.html`) e por isso não há ali nada a
  arrastar deles.
- **Uma borda vazia é uma barra que não existe.** Sem peças, a barra desaparece
  das páginas (`:empty{display:none}`), porque senão comia largura e altura à
  coluna; no modo de edição volta sempre, porque é para lá que se arrasta — e foi
  medido: com `direita` e `baixo` sem peças, as duas continuam desenhadas no vidro
  como destinos.
- **O `--aw-vh` da pré-visualização só se recomputa ao recarregar.** O ambiente
  de teste não despacha `resize` dentro de iframes (contado: 0 eventos), por isso
  as barras laterais, que se dimensionam por essa variável, ficam com o vidro do
  momento em que a página carregou. O botão «Recarregar» das Definições resolve,
  e o modo de edição volta sozinho porque o painel reenvia o aperto de mão no
  `load`.
- **O arrasto foi exercitado com eventos construídos, não com rato.** A ferramenta
  de teste não consegue arrastar um ponteiro para dentro de um iframe, por isso
  `dragstart`, `dragover`, `drop` e `dragend` foram despachados como `DragEvent`
  reais com um `DataTransfer` — o mesmo caminho por que o rato passa lá dentro. O
  que fica por validar assim é o gesto físico em si.
- **Num ecrã tátil ainda não há caminho para mudar de borda.** O HTML5 drag and
  drop não nasce do toque: o browser não transforma um dedo em `dragstart`. O
  teclado cobre os dois gestos desde que as filas do painel saíram — `←` `→`
  trocam o lugar na barra, `↑` `↓` passam-na para a barra seguinte — mas chegar a
  uma peça custa um `Tab` por peça, e isso continua a precisar de teclado. O que
  falta é um arrasto por toque à medida, ou medalhas de direção que só apareçam
  com `(pointer:coarse)`. É a decisão em aberto desta separatura.
- **Nem toda a imagem da net pinta daqui.** Alguns sites recusam o uso da imagem
  noutra origem, ou tapam a página com verificação de robô — foi o que a nossa
  pesquisa encontrou ao pedir `wallpaperaccess.com` pelo proxy: um «Attention
  Required! | Cloudflare» em vez da galeria. O teste de carga diz isso em voz
  alta em vez de deixar o ecrã preto sem explicação, e a solução é escolher outra
  medalha da grelha ou o ficheiro do disco.
- **Há um teto de armazenamento.** Uma foto grande em base64 pode não caber no
  `localStorage` da página; nesse caso a escrita falha, o `definir()` devolve
  `false`, o ecrã volta ao estado guardado e a linha diz que o browser não
  guardou — nunca fica uma escolha aplicada que se perde ao recarregar.
- **O editor só vive na pré-visualização das Definições.** A barra está ligada
  enquanto Personalizar está aberta, e desliga-se só se o iframe for outro; nas
  páginas normais não há contornos de edição nem superfícies que se pintam, porque
  a decisão tomada à partida foi essa: as páginas obedecem, a pré-visualização é a
  mesa de trabalho.
- **O código próprio e os programas não têm caixa de areia.** Correm com o alcance
  todo da página, como um marcador de código do browser: leem o que lá está,
  escrevem no DOM e falam com a rede como a página fala. É a pessoa que os escreve,
  no browser dela, e o editor diz isso antes de se guardar um. O que o motor não faz
  é executar o que venha de fora: os blocos das pilhas passam por uma tabela
  fechada de treze nomes e nenhum texto guardado entra em `eval`.
- **Os seletores do modo livre são os que a página permite.** Com id fica `#id`;
  sem id o caminho é posicional (`… > div:nth-of-type(3)`), e se a página mudar de
  estrutura o movimento deixa de acertar — a entrada fica guardada e é ignorada em
  silêncio, porque um seletor que não acha nada não é um erro da pessoa.
- **As páginas externas não obedecem.** Abrem no separador atual, fora do
  Area Way, por isso nem modo livre, nem botões, nem tokens as personalizam. O
  que se personaliza é o Area Way.
- **A reordenação dos botões criados usa o drag and drop de HTML5**, que não nasce
  do toque; num ecrã tátil o caminho são as setas da lista, que escrevem o mesmo.
- **A medalha por teclado não se pôde ver neste ambiente.** O handler de `focus`
  está ligado (verificado por despacho do próprio evento: a camada aparece com o
  nome e esconde-se no `blur`, na sala e no vidro), mas o documento de teste vive
  com `visibilityState: hidden` e o browser não lhe entrega focos reais — por isso
  o caminho do ponteiro (320 ms) e o do toque (450 ms) foram medidos a acontecer e
  o do teclado ficou na verificação do despacho.
- **A sala a duas colunas não foi mensurada.** A janela de teste ficou-se pelos
  907 CSS px (`window.resizeTo` não altera o `innerWidth`), abaixo dos 1100 px em
  que a grelha passa a uma coluna. O que se mediu foi o valor escrito e a
  persistência; a aparência do separador nesse modo, não.
- **As alças e os cabos foram puxados com eventos construídos**, os mesmos
  `pointerdown/pointermove/pointerup` com `pointerId` e `setPointerCapture` por que
  passa o rato — falta o gesto físico, e com ele falta a sensação do peso.
- **`--plasma-3` não pinta nada em lado nenhum.** Está no catálogo como token de
  cor, mas nenhum `var(--plasma-3)` existe nas folhas nem nos `:root` das páginas:
  foi medido, e a procura não devolve consumidor. Por isso o **Pintar** nunca a
  pode nomear — não há superfície cuja cor calculada se lhe compare. Não lhe foi
  dado um controlo falso nas Definições para disfarçar isso; resta no catálogo
  como herança do degradê de fábrica, e é isto que se diz em voz alta.
- **O seletor de cor do sistema não foi exercitado neste ambiente.** O que foi
  escrito pelo código foi o *código da cor* (o campo ao lado do seletor) e as
  medalhas da palete; a janela que o `input[type=color]` abre pertence ao browser
  e ao sistema, e uma página não a pode abrir por ti nem ver o que lá se passou.
  O valor que sai dela entra pelo mesmo `escreve()` que o campo, pelo que o
  caminho está coberto — o gesto de rato na janela do sistema, não.
- **O `confirm` do «Repor» foi lido com uma função emprestada.** Para saber a
  mensagem exata, o teste trocou `window.confirm` por uma que devolvia `true`; a
  caixa real é a do browser, e o texto que ela mostra é o que está no código:
  «Apagar todas as escolhas e voltar ao estado de fábrica?».
- **Num vidro pequeno, o cartão pode tapar a peça.** A 150% numa pré-visualização
  de 665 px (443 px de folha) há peças para as quais não existe lado livre para
  um cartão de 280 px: ele encosta-se à borda vazia por baixo ou por cima, e só
  quando também isso não cabe — cartão de 183 px de altura com 224 de vidro — é
  que fica por cima. É a consequência de o vidro ser pequeno, não um remendo: a
  alternativa seria uma sala maior, não um painel ao lado — e é nele que tudo se
  passa desde que as listas por peça saíram do painel.
- **Só se pinta o que o browser expõe.** A cor de um `::before`, a de um site
  servido pelo proxy (origem opaca pelo `sandbox` da CSP) ou a de uma imagem
  raster não são consultáveis por `getComputedStyle`: nesses casos a ficha diz
  «nada aqui tem cor do interface» ou «carrega para medir o que pinta isto», em
  vez de inventar um token.
- **Nada é simulado.** Se o browser não expõe algo a esta página, esse controlo
  não existe — e as páginas do proxy, com origem opaca pelo `sandbox` da CSP, são
  o caso onde isso acontece mais vezes.
- Validação desta ronda foi **estrutural, por medição**: o ambiente de teste não
  permite capturas de ecrã. A geometria lado a lado foi exercitada com
  `--aw-zoom: 0.5` — valor abaixo do mínimo do deslizador, posto à mão só para
  obter 900 px de conteúdo na janela de 450 px do teste. O editor da
  pré-visualização foi validado gesto a gesto, com o `localStorage` despejado
  depois de cada um: marco e caixa coincidiram a 0,000000 de diferença em 0.75,
  1 e 1.5; cada escrita deixou *uma* diferença e nada mais (`{}` → `cor.light
  --text` → `cor.light --panel-solid` com alfa → `{}` ao Repor); um grupo que
  fica sem diferenças desaparece do armazenamento, em vez de lá deixar
  `{"cor":{"light":{}}}` agarrado; e o puxão de 90 px na pega deu exatamente
  120 px de folha a 75%.
- E a ronda em que o painel deixou de ser lista foi medida do mesmo modo: as
  separaturas passaram a «Personalizar · Dados · Atalhos · Sobre», sem sub-barra
  (`subs:0`); o vidro acordou com `data-aw-edit` posto e a barra toda; `→` trocou
  `logotipo` e `relogio` mantendo o foco, `↓` escreveu `borda:{logotipo:"cima"}`;
  um arrastar dentro do vidro pôs o relógio na `direita` e a barra acendeu sozinha;
  «Repor a peça» desceu de 4 para 2 quando as peças sem rótulo deixaram de o ter;
  uma imagem base64 chegou ao `body` do vidro; `--aw-solidez: 0.6` escreveu-se
  pela barra do **Medidas**; e o `Repor` do vidro deixou `{}` nos dois documentos.
  No fim ficou um valor que não se conseguiu reproduzir (`#b06bff` numa cor) e
  descobriu-se porquê: o *script* de teste tinha postado um objeto onde o motor
  esperava texto, e a chave ficou `"[object Object]"`. O motor recusa agora o que
  não for string. Na ronda seguinte o **Imagens** saiu do painel e passou a aba do
  vidro — o argumento de que um iframe não pode ter seletor de ficheiro caiu, porque
  a pré-visualização é página real da mesma origem.
- A ronda dos icones e das caixas moldáveis foi medida assim, com `aw-vidro` e
  `aw-sala` despejados a cada passo: os oito botões da barra do vidro têm `<svg>` e
  texto vazio; as seis filas do **Medidas** idem, com o nome no `aria-label` do
  deslizador e na medalha (medida por `pointerenter`: camada `.aw-dica` criada,
  folha `aw-ferramenta-css` injetada, texto certo, `data-v` a 1 e a 0 ao sair); a
  escala `+`/`−` foi de 100% a 105% e a 95% e voltou ao 100%, e a diferença saiu
  sozinha do `aw-ui` ao tocar a fábrica; o painel arrastado ficou em `175/185`, a
  alça do canto o levou a `500×317`, `Enter` no cabo devolveu-o à posição de
  origem da altura — o cais de baixo, que era a regra desse dia —, e ao
  recarregar voltou `75/275` com `430×257` e a aba **Medidas**; o cartão de 194 px
  de altura esticou a 284 e o `auto` colou-o de novo à peça. As caixas deixaram
  desde então de ter cais ou cola: abrem ao meio e ficam presas à janela, como
  está medido mais acima. Na sala, o separador
  escreveu `--df-col: 487px` (o teto) e a alça levou o quadro de 370 a 470 px, com
  `aw-sala` a guardar ambos; o modo cheio escondeu as bordas, o cabeçalho, a
  coluna das listas e a nota, pôs `aria-pressed="true"`, trocou o icone e o nome,
  e saiu por `Esc`.

## A página inicial é o cartaz do `area-way-search-2.svg`

A referência é um SVG de 1320×852 (viewBox `32 24 1320 852`) e a inicial imita-lhe
a composição e as medidas, não o conteúdo inventado. Tudo está em HTML/CSS/JS
nosso — incluindo o mar, que deixou de ser a fotografia `fundo-mar.jpg`.

**O mar e as nuvens são desenhados em código.** `aw-mar.js` pinta a cena num
`<canvas>` fixo atrás da página (`#aw-mar`); `aw-mar-dados.js` tem só números
medidos na referência de 421×494. A medição é feita em duas passadas: primeiro
uma silhueta aproximada por filtro de percentil largo em cada linha, depois um
modelo polinomial de seis termos do céu ajustado aos píxeles limpos dessa
silhueta (RMS ≈ 1,5 por canal). Cada amostra de nuvem guarda então **o desvio de
cor face a esse modelo e um alfa suave** — o céu clarear para a direita e para a
linha de água deixou de ser confundido com nuvem, que era o que aparecia como
um bloco retangular com aresta vertical. O alfa sobe em `smoothstep` ao longo de
10 unidades de vermelho, por isso as bordas são transições e não cortes; não há
qualquer alisamento 3×3 nem camada opaca. O mar é calculado ao tamanho da janela
com as cores medianas interpoladas entre linhas e as ondas são ruído suave
torcido para não saírem em régua. Nenhum ficheiro de imagem é carregado para o
fundo; o CSS guarda um degradê com o mesmo céu e o mesmo mar para o instante
antes do script correr.

**O painel deriva e não tem fim.** As nuvens são montadas num painel largo uma
só vez por redimensionamento, por segmentos que se sobrepõem 20 colunas: a torre
alta existe uma única vez em cada ciclo e o banco repete-se em espelho, acabando
sempre na coluna 280 — a mesma onde a torre começa. Assim só há uma costura por
ciclo, entre a última coluna da referência e a primeira, e as duas beiras são
nuvem baixa do mesmo lado; na sobreposição as formas dissolvem-se uma na outra
em vez de se cortarem. O painel é desenhado com o céu já por baixo (o desvio é
somado ao degradê medido ao meio da imagem) e um fator 1,15 no desvio, para as
nuvens ficarem quentes como na referência. `requestAnimationFrame` desloca o
painel; a fotografia escolhida nas Definições pára a animação.

**O mar é fundo de fábrica, não imposição.** `index.html` escreve
`:root{--bg-img:var(--ceu)}`; quem escolher uma imagem nas Definições põe
`--bg-img` no estilo do próprio `html`, que vence a regra, e «Repor tudo» apaga a
escolha e devolve o mar. O canvas lê esse mesmo sinal por `MutationObserver`: com
fotografia esconde-se e o véu escuro volta, sem fotografia aparece e o véu fica
quase transparente (`html.aw-ceu`), porque um escuro por cima desviava as cores
medidas. A linha de água está a **47,57%** da altura da cena
(`--aw-linha:47.6%`), e é esse número que `linhaDeAgua()` lê do estilo computado.

**Na página de resultados o mar não apaga o véu por inteiro.** O texto ali vive
solto sobre a cena: o título e o subtítulo da entidade, a linha de contagem e as
abas não têm cartão próprio, e sobre o céu claro perdiam-se. Por isso
`aw-search.html` (que é autónoma, sem `shared.css`) faz três coisas: a coluna
inteira de resultados (`.g-body`) assenta numa **folha translúcida** na cor do
chão (`--bg-block`) com margem, cantos arredondados e fio, que dá fundo e leitura
ao bloco sem esconder o mar das ilhargas; as **abas** deixaram de ser uma régua
com sublinhado e passaram a um **retângulo de cantos arredondados** com o texto
lá dentro, o ativo marcado por uma pílula cheia; e por cima de tudo fica um véu
suave na cor do tema (`--aw-veu`) mais uma auréola de texto (`--aw-texto-auréola`)
na linha de contagem, que é a única peça fora da folha. A página inicial, sem
texto sobre o céu, continua com o véu quase transparente — só a de resultados o
segura.

**O tema claro/escuro muda a luz, nunca o desenho.** `aw-mar.js` guarda duas
paletas com o mesmo formato — `DIA` (medida ao sol) e `NOITE` (medida depois do
pôr do sol, `aw-mar-noite-dados.js`) — e escolhe uma por `P` conforme
`document.documentElement` traz `data-theme="light"`. Um `MutationObserver` sobre
o atributo `data-theme` troca a paleta a quente, sem recarregar. A geometria das
nuvens é **uma só**: o painel (`accR/accG/accB/accP`) acumula sempre os mesmos
desvios medidos de dia, e as duas paletas só mudam a cor que essa acumulação
recebe — `ceu + accR·k` de dia, `ceu + dir·f` de noite, com `f` a mesma
normalização de brilho. Por isso as nuvens noturnas têm exatamente a mesma forma
que as diurnas; o que muda é a cor. A referência noturna fecha o céu em violeta e
afoga o mar em preto, demasiado saturados para tão pouca luz, por isso cada cor
noturna é misturada com o peso `LUZ = 0,18` da cena medida ao sol (`clarear`), o
que lhe dá a clareza do dia. As estrelas só existem no tema escuro (`P.estrelas`),
fixas no céu por cima do painel, e só nascem onde a cobertura de nuvem é fina
(`cobertura.dados`). O monograma, a barra e o resto da página seguem o mesmo
`data-theme` pelo CSS, como sempre.

**O mar é uma de três cenas.** `aw-cenas.js` é o controlador e o único dono do
`<canvas id="aw-mar">`: trata do tamanho (com o teto de píxeis e o `dpr` de
sempre), do ciclo `requestAnimationFrame`, do tema, do sinal de fotografia
(`--bg-img` inline no `html`) e da troca de cena. Cada fundo é um módulo que se
registra com `AwCenas.registrar(id, cena)` e obedece a um contrato — `{ id, nome,
linha, ceu:{claro,escuro}, criar(canvas,ctx) -> { preparar(largura,altura,tema),
frame(agora) } }`. Há três: **mar** (`aw-mar.js`, a cena medida), **cidade**
(`aw-cidade.js`) e **floresta** (`aw-floresta.js`). As duas novas foram feitas
para ter a mesma estrutura e elegância das nuvens, com **perspetiva
atmosférica**: cada cena pinta várias fiadas sucessivas e cada uma desvanece
para a cor do céu quanto mais longe (`mix(bruma, cor_perto, solidez)`), o que dá
profundidade sem uma só aresta dura. A **cidade** (`aw-cidade.js`) é ilustrada
ao jeito da referência noturna, com sombra que dá volume tridimensional: três
prédios de apartamentos em primeiro plano, cada fachada com um degradê vertical
(ambiente no topo, sombra em baixo), **alvenaria em blocos** (fiadas com juntas
verticais alternadas e um tom próprio por bloco), oclusão de arestas e parapeito
com lábio de sombra, e uma grelha de janelas com **moldura de pedra em relevo**,
**peitoril** que apanha luz e topo **em arco** no prédio de pedra, vidros que
refletem o céu ou acendem em luz quente, montantes e **transbordo de luz**
(radial por `globalCompositeOperation='lighter'`) que tremula de noite; varandas
com balaustrada, **plantas em maceta** e estendal de roupa, cordões de pedra
entre pisos, toldos listados com **sanefa ondulada**, lojas de r/chão com
estores-rola, tanques e caixas de ar condicionado e antenas com luz vermelha no
telhado. Atrás, três fiadas de arranha-céus com perspetiva atmosférica, janelas
acesas e balizas. À frente, candeeiros de sódio com halo, árvores e vedação, e
uma **rua molhada** que reflete os prédios (`translate(0,2*sy); scale(1,-1)`
recortado à faixa do chão, desfocado, esbatido e ondulado), com poças de luz dos
candeeiros e vinheta. A **floresta** tem cinco cristas em linha de colinas
cobertas de pinheiros desenhados em andares triangulares sobrepostos de arestas
variáveis (orla irregular, não régua), névoa encostada a cada base, neblina que
desliza em duas velocidades nos vales, raios de sol desfocados de dia e estrelas
e pirilampos de noite. Todas partilham a regra do mar: **a geometria é uma só, o
que muda com o tema é a luz**. A escolha fica em `localStorage['aw-cena']`
(omissão `mar`), é lida por todas as cinco páginas e aplicada a quente sem
recarregar. O degradê de chão (`--ceu`) e a linha de água (`--aw-linha`) de cada
cena vão para um `<style id="aw-cena-css">` próprio — nunca para o estilo do
`html`, que o `MutationObserver` vigia e fechar-se-ia num ciclo. Na página
inicial, o **pincel do rodapé** (`#home-pincel`, uma pill com o nome «Personalizar»)
abre a **folha «Personalizar»** (`.aw-pz`), ao jeito do painel de personalização
do Chrome: 384 px a deslizar pela direita, o título e o `✕` no topo. Debaixo do
cabeçalho há **três separadores** — **Fundo**, **Cores**, **Código** — e só um
painel de cada vez está visível: a folha não mostra a personalização toda junta
num rolo comprido. O separador ativo leva um traço de 3 px em `--plasma-1` na sua
base (`role=tablist` + `role=tabpanel`, aria a postos) e fica em
`localStorage['aw-pz-aba']`, por isso reabrir continua de onde se ficou. Dentro
deles as secções têm nome do que mostram — no **Fundo** estão **Cenas** e **A tua
imagem**, no **Cores** estão **Cor do fundo**, **Paletas** e **Cor de destaque**, e
o **Código** é a própria caixa, sem título repetido por cima. Cada opção mostra o
que faz: as cenas são miniaturas do próprio céu
com a linha de água no sítio, as paletas são o quadro da página em pequeno (o céu
profundo da tinta, a barra lateral no tom do vidro, a barra de pesquisa). Abrir a
folha **empurra a página para a esquerda** (`html.aw-pz-aberto` dá `padding-right`
ao `body`, só acima dos 1000 px), por isso escolher o fundo é ver o fundo; abaixo
dos 760 px a folha vira folha de baixo, presa acima da barra de navegação. Não
fecha ao carregar fora — só no `✕`, no `Esc` ou no próprio botão — e trocar uma
opção re-renderiza sem fechar nem perder o deslocamento. Os seus tokens (`--pz-*`)
são próprios porque a folha tem de se ler sobre **qualquer** fundo: acompanham o
tema e, por cima dele, a luminância da cor escolhida. Escolher uma cena troca o
fundo em toda a
app. Uma fotografia escolhida nas Definições continua a vencer qualquer cena: o
canvas esconde-se e o `aw-ceu` cai.

A secção **«A tua imagem»** é o fundo escolhido pela pessoa, sem sair da inicial, e
tem a mesma moeda visual das cenas: uma tira de três quadradinhos — **Do
dispositivo** (o `input type=file` dentro de um `<label>`, com o ícone de adicionar
imagem), **A tua imagem** (a pré-visualização real, com o visto azul por cima, que
só aparece com imagem posta) e **Retirar** (o círculo com um ✕, que a tira). Por
baixo, o campo de endereço em pílula com **Aplicar imagem**. Não há um segundo
mecanismo — tudo passa por
`AwConfig.definir('--bg-img', …)`, por isso a imagem é a mesma que o editor do
vidro escreve, obedece à mesma precedência (imagem > cor > cena) e fica guardada
no mesmo sítio. Antes de aplicar, a imagem **carrega-se a sério** com `new Image()`:
um link para a página onde a imagem está não é o ficheiro, e sem este teste o ecrã
ficaria com um fundo partido e sem explicação. Os erros dizem o que falhou — o
endereço que não carrega, o ficheiro que não é imagem, o que é grande demais para
o `localStorage` guardar.

O separador **«Código»** deixa programar o fundo: uma linha curta a dizer o
contrato, a caixa de código em superfície cinza monoespaçada, e as duas ações
encostadas à direita ao jeito do Google — **Exemplo** como botão de texto e
**Aplicar código** preenchido na cor de destaque (uma aurora com cortinas, estrelas
e brilho de horizonte serve de modelo). O texto fica em `localStorage['aw-codigo']` e
corre como corpo de uma função assíncrona a quem é dado `Aw` — por isso `await`
funciona e não há teto curto de caracteres. Aceita o objeto com `return` e a
**expressão sozinha** (`({ nome, ceu, criar })`, como muitos exemplos de fora são
escritos), e o `criar()` pode devolver tanto `{ preparar, frame, destruir }` como
a sua própria animação com uma função de parar ao lado — essa função é chamada
quando a cena troca, para o ciclo escrito à mão não ficar a pintar por trás das
outras. `Aw` é um objeto só, vivo, pendurado também em `window.Aw`: traz `tema`
(função, com `.modo` para quem a trata como valor), `hash`, `suave`, `ruido`,
`medidas()`, `canvas`, `ctx` e os nomes do browser (`página`/`document`,
`janela`/`window`). O que sai da caixa é uma cena registada como as outras: entra
na grelha «Cenas» com o seu nome, troca a quente, vale nas cinco páginas. **Não é
uma caixa de areia** — corre nesta página, com o alcance todo, e a folha diz isso
mesmo por baixo da caixa. Os erros vêm em voz alta e distinguem as três causas:
*Sintaxe: …*, *Correção: …* (o código rebentou ao correr) e o contrato que falta.
A caixa vazia, aplicada, retira o código e devolve o fundo que estava por baixo.

A secção **«Cor de destaque»** traz alguns presets de
acento (Padrão azul→violeta, Azul, Violeta, Verde, Âmbar, Vermelho, Ciano) que
pintam toda a app — o disco de submeter, o realce da selecção, o anel de foco da
barra, a barra de progresso, os botões-ia. Cada preset escreve `--plasma-1/2/3` e
`--gradient` num `<style id="aw-acento-css">` próprio (mesma razão do `aw-cena-css`:
nunca no `html`), e como todas as páginas consomem esses tokens por `var()`, a cor
aparece em qualquer uma. A escolha fica em `localStorage['aw-acento']` e aplica-se
na arranque do `aw-cenas.js`, que corre nas cinco páginas. O preset «Padrão» é
exatamente a paleta de fábrica, por isso a omissão não se vê.

A secção **«Cor do fundo»** substitui o fundo pintado por
**cor** em toda a app, **nunca preta, nunca cor morta, nunca ácida e nunca
seca**. São duas secções: a **fila de cores normais** (tons soltos, só o fundo; as
`CORES` já não trazem preto, e a fila abre com um círculo tracejado — «sem cor»,
que devolve a cena) e **«Paletas»**, as cinco famílias por 2×2 (RedBerry, Couple,
Cherry, King, Atmosphere). O que deu vida à cor foi tratá-la como as cenas tratam
o céu: **um degradê vertical atmosférico** (`ceuDe`), com a matiz da paleta a
clarear para cima (luz 30% no topo) e a afundar para a base (10% em baixo) — o
mesmo fôlego do mar, pintado pela cor escolhida. A **célula preta nunca vai para o
fundo**, e o degradê **não é o corte diagonal das 4 cores em quadrantes** (esse o
dono rejeitou com «sem gradiente» — o que ele não queria era a costura a dividir
o ecrã, não a profundidade). A cor solta recebe o mesmo tratamento: clareada 14
pontos de luz no topo, afundada 12 na base, saturação presa entre 26 e 62%. As
outras cores **tematizam a barra lateral** por `temaCSS()`: `--aw-veu` é **vidro
translúcido** (`hsla` com α .5, para o degradê respirar por trás, como nas cenas),
`--aw-veu-borda` nas bordas/relógio/hover, e o texto da barra leva a cor pastel da
paleta (`c1`). É
um terceiro modo de fundo ao lado das cenas e da fotografia: `fundoAtivo()` é
verdadeiro e o `<canvas>` esconde-se.

O **logótipo e o texto da página seguem a luminância do fundo, não o botão
claro/escuro**: `fundoEscuro()` devolve `true`/`false` conforme o fundo escolhido
for escuro ou claro (com paleta é sempre escuro), e `aplicarCSS()` põe
`html.aw-fundo-escuro` ou `html.aw-fundo-claro`. Essas classes, em `shared.css`,
têm mais especificidade que `:root`/`[data-theme=light]` e trocam `--text` e a
imagem do logótipo (`logo-dark.png` branca / `logo-light.png` escura) — por isso
**num fundo escuro o monograma e o texto ficam brancos**, e num claro ficam
escuros, seja qual for o tema. Sem cor ativa (cena ou foto) nenhuma das classes é
posta e volta a mandar o `data-theme`. Os **acentos não são tocados pela paleta**:
quem manda neles é a secção «Cor de destaque», o que evita o contraste mau de usar um
tom pastel como disco de submeter com texto branco. Guarda-se em `localStorage` —
`aw-cor` (o hex da cor solta) e `aw-paleta` (o índice da paleta), mutuamente
exclusivos; aplicada no `arranque()` nas cinco páginas. **Precedência:** foto
(`--bg-img` inline) > cor/paleta > cena; **escolher uma cena limpa ambos** (`mudar`
faz `removeItem`), e clicar de novo a paleta ou a cor ativa apaga-a e volta à cena.
Um `html.aw-cor` dá-lhe um véu leve e uniforme (na página de resultados, onde o
texto vive solto, mantém o véu de leitura do mar), para as cores se lerem sem
sacrificar o contraste.

`alinharCenario()` é o que põe **a barra de pesquisa** a meio do ecrã — não o
monograma, e já não em cima da linha de água da cena. Lê o retângulo da
`.home-searchbar`, tira ao `marginTop` do cenário a diferença entre o meio dela e
`linhaBarra()` — que é uma fração fixa do ecrã, **47,6%** — (dividida pela escala
do `html{zoom}`, porque a folha e o ecrã não medem o mesmo) e escreve o resultado.
Antes a barra assentava na `--aw-linha` da cena; com cidade (60%) e floresta (63%)
isso deixava-a **caír abaixo do centro**, e o dono queixou-se de que «abaixa-se e
não fica no centro». A `--aw-linha` continua a ser da cena (é ela que corta o céu
do mar no fundo); o que passou a ser fixo é só o apoio da barra — o mar fica
exatamente como estava (47,6%) e as outras cenas vêm ter com ele ao centro. Medido
em 1366×768, o meio da barra fica a 47–48% nas três cenas e **não se move ao
trocar de tema** (o toggle chama `alinharCenario` via `AwConfig.onChange`, mas o
apoio é constante, logo o resultado é idempotente). Corre na montagem, no `resize`
e duas vezes mais (120 ms, 600 ms) porque a moldura monta-se depois. **Se a imagem
não for o mar, a função sai-se e a cena volta ao ritmo da página.**

**A barra de pesquisa segue o tema**, como o resto da casa: `--bg-elevated`
(branca no claro, grafite no escuro) com `--text`, `--text-secondary` e
`--bg-hover` na tinta, no placeholder e nos controlos, e o «Modo IA» a `--bg-input`.
Só o disco de submissão mantém o degradê plasma em qualquer tema. Antes era
superfície fixa branca; o dono pediu que mudasse de cor com o escuro.

**O monograma é uma peça da página, não do cenário: uma só cor por tema.** No
claro usa `logo-light.png` (glifo preto), no escuro `logo-dark.png` (glifo
branco); a escolha é feita por CSS com `[data-theme=light]`, os dois `<img>`
estão no markup e um deles fica a `display:none`. Já não há risca de linha de
água nem reflexo debaixo do glifo, e o glifo deixou de ter um ponto de apoio
próprio — quem assenta no horizonte é a barra.

**Da página de referência saíram três peças**: a frase por baixo do título, o
título `Area Way Search 2` debaixo do monograma e a grelha de atalhos
(`.home-atalhos`, com os cartões Explorar/Guardados/Definições e o «Novo
atalho»). O `+` que fica dentro da barra continua a abrir o pop-up de atalho
novo, e os atalhos continuam a abrir-se com Alt+1..9 e a gerir-se nas
Definições → Atalhos; só deixaram de ter cartões na página inicial. O `<h1>`
era o único da página — a marca passou a viver só na faixa e no rodapé.

**As medidas saíram todas do ficheiro**, à escala da coluna (a página de
referência tem 1320, a nossa coluna ~1080):

| peça | SVG | aqui |
|---|---|---|
| barra | 600×56, `rx28` | `max-width:600`, 54 de alto, pílula |
| cartões de ação | 240×56, `rx14`, `#282828`, intervalo 14, medalha a 25, texto a 56 | `.home-cta-cartao`, `min-height:56`, `#282828`, medalha 32 |
| pílulas | 30 de alto, `rx15`, 12 (ativa 700) | `min-height:30`, 12, ativa 700 |
| faixa | 1240×100, `rx20`, botão 264×40 branco `#075C70` | `min-height:100`, `rx20`, botão 40 `#075c70` |
| rodapé | 11,5 | 11,5 |

**O que a referência tem existe e faz alguma coisa.** O «Entrar» do canto superior
direito pede um endereço na barra e abre-o (o que tem forma de endereço vai para o
painel, o resto pesquisa); o «Modo IA» é uma escolha guardada em `aw-modo-ia` que a
página de resultados lê para abrir já com o resumo da web expandido e a primeira
pergunta do «As pessoas também perguntam» respondida; o «Criar imagens» escolhe o
separador de imagens e deixa o cursor na barra. Não foram copiados a lente de
pesquisa inversa de imagem, o separador «Mapas» e o «Definir como motor
predefinido», porque não existem no Area Way e a página não promete o que não faz.
O `+` da barra chama `AwAtalhos.mostrarNovo()` — o mesmo cartão de
«Novo atalho», colado ao botão —, o microfone é Web Speech API real (`pt-PT`, com
`error` e `end` a devolverem o botão ao normal), os cartões são os atalhos do
módulo, a faixa vai para `definicoes.html` e o rodapé para Explorar, Guardados e
Definições. O mosaico de separadores guardados, quando não há nada guardado,
encolhe até ao marcador (132×118 → 38 redondos): é o mesmo botão, só deixa de
ocupar o canto com uma frase.

**A moldura ficou como estava** — barra lateral de vidro sobre o mar, com as peças
na borda que a pessoa escolher. Chegou a experimentar-se barras flutuantes sem
faixa nenhuma, como o SVG não tem moldura nenhuma; voltou atrás por decisão do
dono da página: o que tinha de mudar eram os elementos da inicial, não a moldura.

Validação: `node server.js` + Chrome sem interface (`capturar.mjs`), 1920×1080 e
1440×900 para as faixas e a proporção das nuvens, além dos dois temas, 820×1180 e
390×844; o `+` aberto por cima dos cartões; `erros.mjs` sem erros na consola;
`linha.mjs` a medir a linha de água; e o ciclo fotografia→mar, com o canvas a
esconder-se e a voltar e o véu a trocar no mesmo instante.

## Página seguinte do plano

A personalização tem **uma** mesa de trabalho — a pré-visualização — e um painel
que só tem a barra de estado («N escolhas ativas» + «Repor tudo») e, em **Dados**,
o pop-up paralelo de widgets. As listas por peça saíram todas; **Imagens** foi com
elas e hoje é uma aba do editor, dentro do vidro. A barra desse editor passou a
ser de **só icones**, ao jeito do Figma, com o nome de cada controlo no
`aria-label` e numa medalha; painel e cartão são caixas **moldáveis** — arrastam-se
pelo cabo, esticam-se por três alças, abrem sempre ao meio da janela e não
conseguem sair dela, e voltam ao meio por dupla-clique, `Enter` ou pelo icone da
mira. A sala das Definições também se molda: separador
entre as listas e o quadro, alça para a altura do quadro e um modo cheio com
`Esc`/botão para sair. As três famílias de medidas têm chaves distintas e
justificadas — `aw-ui` (as escolhas que as páginas obedecem), `aw-vidro` (a
geometria do editor) e `aw-sala` (a geometria da ferramenta) — porque «Repor tudo»
não tem nada a ver com o lugar onde cada pessoa trabalha.

A isso juntaram-se três coisas que alargam o que se pode fazer, sem sair da mesma
mesa de trabalho: o **modo livre** (arrastar, esticar e apagar qualquer elemento
de qualquer página, guardado por página), a **barra dos botões criados** — com
ações fechadas, código próprio que aceita um script inteiro e programas de pilhas
ao jeito do Scratch — e a página de **Definições** no selector da
pré-visualização, para que a ferramenta também se personalize a si própria.

Falta: o caminho de toque para trocar de borda (na secção dos limites), medir por
fora as outras páginas com layouts escolhidos (índice, explorar e guardados com
peças em todas as bordas ao mesmo tempo), ver a sala a duas colunas e o gesto
físico de rato numa janela real — o modo livre e a reordenação dos botões foram
exercitados com gestos sintéticos, não com uma mão num rato. Uma decisão fica
tomada e não em aberto: **o painel não volta a ser lista** — onde há escolha
repetida, a que se vê é a da pré-visualização.

