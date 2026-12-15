// lib/answers.js
//
// Respostas instantâneas (zero cliques): a partir do texto da pesquisa,
// deteta se é um cálculo, uma conversão de unidades/moedas, uma percentagem,
// uma hora numa cidade ou uma data — e devolve a resposta diretamente, sem
// chamar motor nenhum de scraping. Tudo o que não for reconhecido devolve
// null e a pesquisa segue o caminho normal (Bing).
//
// Não há eval() nem new Function(): a expressão matemática passa por um
// parser próprio (tokenizer + descida recursiva) que só aceita o vocabulário
// abaixo — consultas tipo "covid-19" ou "windows 10" não são apanhadas por
// engano porque o parser exige consumir TODOS os tokens.

// ---------- utils ----------

function norm(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function fmtNum(n, maxFrac) {
  const v = parseFloat(n.toPrecision(12)); // mata ruído de vírgula flutuante (0.30000000000000004)
  if (!Number.isFinite(v)) return '';
  const frac = Number.isInteger(v) ? 0 : (maxFrac != null ? maxFrac : 6);
  return v.toLocaleString('pt-PT', { maximumFractionDigits: frac });
}

// ---------- 1. CALCULADORA ----------

const FUNCS = {
  sqrt: Math.sqrt, raiz: Math.sqrt, raizquadrada: Math.sqrt,
  sin: Math.sin, sen: Math.sin,
  cos: Math.cos, tan: Math.tan, tg: Math.tan,
  log: Math.log10, ln: Math.log, abs: Math.abs,
};
const CONSTS = { pi: Math.PI, e: Math.E };

// Tokenizer: números (vírgula decimal pt), identificadores e operadores.
function tokenizeMath(s) {
  const tokens = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c) || (c === ',' && /[0-9]/.test(s[i + 1] || ''))) {
      let j = i;
      while (j < s.length && /[0-9.,]/.test(s[j])) j++;
      const num = parseFloat(s.slice(i, j).replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
      if (!Number.isFinite(num)) return null;
      tokens.push({ t: 'num', v: num });
      i = j;
      continue;
    }
    if (/[a-zπ]/.test(c)) {
      let j = i;
      while (j < s.length && /[a-zπ]/.test(s[j])) j++;
      const word = s.slice(i, j).replace(/π/g, 'pi');
      tokens.push({ t: 'id', v: word });
      i = j;
      continue;
    }
    if ('+-*/^%'.includes(c)) { tokens.push({ t: 'op', v: c }); i++; continue; }
    if (c === '(' || c === ')') { tokens.push({ t: c }); i++; continue; }
    return null; // carácter inesperado → não é um cálculo
  }
  return tokens;
}

// Parser de descida recursiva: expr → term → unary → pow → atom
function parseMath(tokens) {
  let pos = 0;
  const peek = () => tokens[pos];
  const eat = () => tokens[pos++];

  function expr() {
    let v = term();
    if (v == null) return null;
    while (peek() && peek().t === 'op' && (peek().v === '+' || peek().v === '-')) {
      const op = eat().v;
      const rhs = term();
      if (rhs == null) return null;
      v = op === '+' ? v + rhs : v - rhs;
    }
    return v;
  }
  function term() {
    let v = unary();
    if (v == null) return null;
    while (peek() && ((peek().t === 'op' && (peek().v === '*' || peek().v === '/' || peek().v === '%')) || peek().t === 'id' || peek().t === '(')) {
      // multiplicação implícita ("2 pi", "3(4+1)") para além de * e /
      let op = '*';
      if (peek().t === 'op') { op = eat().v; if (op === '%') { const rhs = unary(); if (rhs == null) return null; v = v % rhs; continue; } }
      const rhs = unary();
      if (rhs == null) return null;
      v = op === '*' ? v * rhs : v / rhs;
    }
    return v;
  }
  function unary() {
    if (peek() && peek().t === 'op' && (peek().v === '-' || peek().v === '+')) {
      const op = eat().v;
      const v = unary();
      if (v == null) return null;
      return op === '-' ? -v : v;
    }
    return pow();
  }
  function pow() {
    const base = atom();
    if (base == null) return null;
    if (peek() && peek().t === 'op' && peek().v === '^') {
      eat();
      const exp = unary(); // associativo à direita: 2^3^2 = 2^(3^2)
      if (exp == null) return null;
      return Math.pow(base, exp);
    }
    return base;
  }
  function atom() {
    const tk = peek();
    if (!tk) return null;
    if (tk.t === 'num') { eat(); return tk.v; }
    if (tk.t === 'id') {
      eat();
      if (CONSTS[tk.v] != null) return CONSTS[tk.v];
      if (FUNCS[tk.v]) {
        if (!peek() || peek().t !== '(') return null;
        eat();
        const arg = expr();
        if (arg == null || !peek() || peek().t !== ')') return null;
        eat();
        const out = FUNCS[tk.v](arg);
        return Number.isFinite(out) ? out : null;
      }
      return null; // palavra desconhecida → não é matemática
    }
    if (tk.t === '(') {
      eat();
      const v = expr();
      if (v == null || !peek() || peek().t !== ')') return null;
      eat();
      return v;
    }
    return null;
  }

  const v = expr();
  if (v == null || pos !== tokens.length || !Number.isFinite(v)) return null; // tem de consumir tudo
  return v;
}

// Operadores escritos por extenso. Só vale porque o parser continua a
// exigir que TODOS os tokens sejam consumidos: «2 ovos por receita» tem
// números mas não consome, e vai para a pesquisa normal.
function porSimbolos(s) {
  return s
    .replace(/\braiz\s+(?:quadrada\s+)?(?:de\s+)?([\d.,]+|\([^()]*\))/g, 'sqrt($1)')
    .replace(/\belevado a\s*/g, '^')
    .replace(/\bao quadrado\b/g, '^2')
    .replace(/\bdividido[sa]?\s+por\b/g, '/')
    .replace(/\bvezes\b/g, '*')
    .replace(/\bmais\b/g, '+')
    .replace(/\bmenos\b/g, '-')
    .replace(/\b(?:mod|resto de)\b/g, '%');
}

// Uma data não é uma subtração: «12-05-2026» ou «2026-05-12» são dias, e
// uma calculadora a responder -2001 é precisamente o que faz desconfiar do
// resto da página.
function pareceData(s) {
  return /^\d{4}[\/.-]\d{1,2}[\/.-]\d{1,4}$/.test(s) || /^\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}$/.test(s);
}

// «1914-1918» é um período, não uma subtração: o que quem pergunta quer é a
// Segunda Guerra, não o -4. Dois anos unidos por um traço ficam de fora da
// calculadora; qualquer outra conta com números de quatro dígitos continua a
// ser calculada.
function parecePeriodo(s) {
  return /^\d{4}\s*[\/.\-]\s*\d{4}$/.test(s);
}

function tryCalc(ql) {
  // tiramos prefixos de pergunta comuns antes de tentar
  const stripped = ql
    .replace(/^(quanto e|quanto (e|eh|he|vale|da|faz)|calcula(r)?|calc|qual (e|a|o resultado de)|resultado de|resolve|r?sqrt)\s+/, '')
    .replace(/^(.*?)\s*=\s*\??$/, '$1')
    .trim();
  if (!stripped || !/[0-9]/.test(stripped)) return null;
  if (pareceData(stripped) || parecePeriodo(stripped)) return null;
  const normalized = porSimbolos(stripped).replace(/×|·/g, '*').replace(/÷/g, '/');
  // tem de haver operador/parêntesis/função — um número isolado não é cálculo
  if (!/[+\-*/^%()]|sqrt|sen|sin|cos|tan|tg|log|ln|abs|pi/.test(normalized)) return null;
  const tokens = tokenizeMath(normalized);
  if (!tokens || tokens.length < 2) return null;
  const v = parseMath(tokens);
  if (v == null) return null;
  return {
    kind: 'calc',
    value: fmtNum(v, 8),
    title: stripped,
    subtitle: 'Calculadora',
  };
}

// ---------- 2. PERCENTAGEM ----------

function tryPercent(ql) {
  const m = ql.match(/^quanto e\s+([\d.,]+)\s*(?:%|por cento)\s*de\s+([\d.,]+)\??$/) ||
    ql.match(/^([\d.,]+)\s*(?:%|por cento)\s*de\s+([\d.,]+)\??$/);
  if (!m) return null;
  const p = parseFloat(m[1].replace(',', '.'));
  const total = parseFloat(m[2].replace(',', '.'));
  if (!Number.isFinite(p) || !Number.isFinite(total)) return null;
  return {
    kind: 'percent',
    value: fmtNum(p / 100 * total, 4),
    title: m[1] + '% de ' + m[2],
    subtitle: 'Percentagem',
  };
}

// ---------- 3. CONVERSÃO DE UNIDADES ----------

// dicionário: nome → { dim, f (fator para a unidade-base), nome legível }
const UNITS = {};
function addUnit(dim, canonical, names, factor) {
  UNITS[dim] = UNITS[dim] || {};
  for (const n of names) UNITS[dim][norm(n)] = { f: factor, label: canonical };
}
addUnit('length', 'quilómetros', ['km', 'quilometro', 'quilometros', 'quilómetro', 'quilómetros'], 1000);
addUnit('length', 'metros', ['m', 'metro', 'metros'], 1);
addUnit('length', 'centímetros', ['cm', 'centimetro', 'centimetros'], 0.01);
addUnit('length', 'milímetros', ['mm', 'milimetro', 'milimetros'], 0.001);
addUnit('length', 'milhas', ['mi', 'milha', 'milhas'], 1609.344);
addUnit('length', 'pés', ['ft', 'pe', 'pes', 'foot', 'feet'], 0.3048);
addUnit('length', 'polegadas', ['in', 'polegada', 'polegadas', 'inch', 'inches'], 0.0254);
addUnit('length', 'jardas', ['yd', 'jarda', 'jardas'], 0.9144);
addUnit('length', 'milhas náuticas', ['nmi', 'milha nautica', 'milhas nauticas'], 1852);
addUnit('mass', 'quilogramas', ['kg', 'quilo', 'quilos', 'quilograma', 'quilogramas'], 1);
addUnit('mass', 'gramas', ['g', 'grama', 'gramas'], 0.001);
addUnit('mass', 'miligramas', ['mg', 'miligrama', 'miligramas'], 0.000001);
addUnit('mass', 'toneladas', ['t', 'tonelada', 'toneladas'], 1000);
addUnit('mass', 'libras', ['lb', 'lbs', 'libra', 'libras'], 0.45359237);
addUnit('mass', 'onças', ['oz', 'onca', 'oncas'], 0.028349523125);
addUnit('volume', 'litros', ['l', 'litro', 'litros'], 1);
addUnit('volume', 'mililitros', ['ml', 'mililitro', 'mililitros'], 0.001);
addUnit('volume', 'galões (US)', ['gal', 'galao', 'galois', 'gallon', 'gallons'], 3.785411784);
addUnit('volume', 'metros cúbicos', ['m3', 'm³'], 1000);
addUnit('speed', 'km/h', ['km/h', 'kmh', 'kph'], 1 / 3.6);
addUnit('speed', 'mph', ['mph'], 0.44704);
addUnit('speed', 'm/s', ['m/s', 'ms-1'], 1);
addUnit('speed', 'nós', ['kn', 'knot', 'knots', 'no', 'nos'], 0.514444);
addUnit('area', 'm²', ['m2', 'm²'], 1);
addUnit('area', 'km²', ['km2', 'km²'], 1000000);
addUnit('area', 'hectares', ['ha', 'hectare', 'hectares'], 10000);
addUnit('area', 'acres', ['acre', 'acres'], 4046.8564224);
addUnit('data', 'megabytes', ['mb', 'megabyte', 'megabytes', 'mega', 'megas'], 1e6);
addUnit('data', 'kilobytes', ['kb', 'kilobyte', 'kilobytes'], 1e3);
addUnit('data', 'gigabytes', ['gb', 'gigabyte', 'gigabytes', 'giga', 'gigas'], 1e9);
addUnit('data', 'terabytes', ['tb', 'terabyte', 'terabytes', 'tera', 'teras'], 1e12);
addUnit('data', 'mebibytes', ['mib'], 1048576);
addUnit('data', 'gibibytes', ['gib'], 1073741824);

// Temperatura não é proporcional — conversões próprias.
const TEMP = {
  c: { label: '°C', from: v => v, to: v => v },
  f: { label: '°F', from: v => (v - 32) * 5 / 9, to: v => v * 9 / 5 + 32 },
  k: { label: 'K', from: v => v - 273.15, to: v => v + 273.15 },
};
const TEMP_NAMES = {
  c: ['c', '°c', 'graus celsius', 'celsius', 'ºc'],
  f: ['f', '°f', 'ºf', 'graus fahrenheit', 'fahrenheit'],
  k: ['k', 'kelvin', 'graus kelvin'],
};

// As unidades estão todas no plural canónico porque é assim que aparecem na
// maioria das respostas; com 1 fica «1 gigabytes», que se lê mal.
function singular(w) {
  if (/ões$/.test(w)) return w.replace(/ões$/, 'ão');
  if (/s$/.test(w) && w.length > 2) return w.slice(0, -1);
  return w;
}

function rótulo(label, amount) {
  if (parseFloat(amount) !== 1) return label;
  // «galões (US)» tem o qualificativo colado ao nome — só o nome singulariza.
  const cauda = label.match(/\s+\(.*\)$/);
  const corpo = cauda ? label.slice(0, cauda.index) : label;
  return singular(corpo) + (cauda ? cauda[0] : '');
}

function findUnit(word) {
  const w = norm(word).replace(/\s+/g, ' ').trim();
  if (TEMP_NAMES.c.includes(w) || TEMP_NAMES.f.includes(w) || TEMP_NAMES.k.includes(w)) {
    const key = TEMP_NAMES.c.includes(w) ? 'c' : TEMP_NAMES.f.includes(w) ? 'f' : 'k';
    return { temp: key };
  }
  for (const dim of Object.keys(UNITS)) {
    if (UNITS[dim][w]) return { dim, def: UNITS[dim][w] };
  }
  return null;
}

function tryConvert(ql) {
  // O nome de uma unidade pode ter duas palavras («milha náutica», «metro
  // cúbico») e pode levar um algarismo («km2», «m3») — por isso o grupo
  // aceita um segundo termo e dígitos; a separa-los do «em/para» é o
  // backtracking da própria expressão.
  const m = ql.match(/(-?[\d.,]+)\s*(?:graus\s+|grau\s+)?([a-z0-9°º²³\/\-]+(?: [a-z0-9°º²³\/\-]+)?)\s+(?:em|para|a|to|in|=)\s+([a-z0-9°º²³\/\-]+(?: [a-z0-9°º²³\/\-]+)?)/);
  if (!m) return null;
  const amount = parseFloat(m[1].replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
  if (!Number.isFinite(amount)) return null;
  const a = findUnit(m[2]);
  const b = findUnit(m[3]);
  if (!a || !b) return null;

  if (a.temp && b.temp) {
    const celsius = TEMP[a.temp].from(amount);
    const out = TEMP[b.temp].to(celsius);
    return {
      kind: 'convert',
      value: fmtNum(out, 2) + ' ' + TEMP[b.temp].label,
      title: amount + ' ' + TEMP[a.temp].label + ' = ' + fmtNum(out, 2) + ' ' + TEMP[b.temp].label,
      subtitle: 'Conversão de temperatura',
    };
  }
  if (!a.temp && !b.temp && a.dim === b.dim) {
    const base = amount * a.def.f;
    const out = base / b.def.f;
    return {
      kind: 'convert',
      value: fmtNum(out, 6) + ' ' + rótulo(b.def.label, out),
      title: fmtNum(amount, 6) + ' ' + rótulo(a.def.label, amount) + ' = ' + fmtNum(out, 6) + ' ' + rótulo(b.def.label, out),
      subtitle: 'Conversão de unidades',
    };
  }
  return null; // dimensões diferentes ("5 kg em km") → pesquisa normal
}

// ---------- 4. MOEDAS (taxas em cache 12 h, open.er-api.com) ----------

const CURRENCIES = {
  EUR: ['eur', 'euro', 'euros', '€'],
  USD: ['usd', 'dolar', 'dolar americano', 'dolares', 'dolar dos eua', '$'],
  GBP: ['gbp', 'libra', 'libras', 'libra esterlina', '£'],
  JPY: ['jpy', 'iene', 'ienes', 'yen', 'yens', '¥'],
  BRL: ['brl', 'real', 'reais', 'real brasileiro', 'r$'],
  CHF: ['chf', 'franco suico', 'francos suicos'],
  CAD: ['cad', 'dolar canadiano', 'dolares canadianos'],
  AUD: ['aud', 'dolar australiano'],
  CNY: ['cny', 'yuan', 'renminbi'],
  INR: ['inr', 'rupia indiana', 'rupias indianas'],
  MXN: ['mxn', 'peso mexicano', 'pesos mexicanos'],
  ZAR: ['zar', 'rand'],
  SEK: ['sek', 'coroa sueca', 'coroas suecas'],
  NOK: ['nok', 'coroa norueguesa', 'coroas norueguesas'],
  DKK: ['dkk', 'coroa dinamarquesa', 'coroas dinamarquesas'],
  PLN: ['pln', 'zlote', 'zloty'],
  TRY: ['try', 'lira turca', 'liras turcas'],
};

let fxRates = null;   // { rates: {EUR:1, USD:1.08,...}, at: ts }
let fxJob = null;
const FX_TTL_MS = 12 * 60 * 60 * 1000;

async function getFxRates() {
  if (fxRates && Date.now() - fxRates.at < FX_TTL_MS) return fxRates.rates;
  if (!fxJob) {
    fxJob = (async () => {
      try {
        const res = await fetch('https://open.er-api.com/v6/latest/EUR', { signal: AbortSignal.timeout(6000) });
        if (!res.ok) throw new Error('taxas indisponíveis');
        const data = await res.json();
        if (!data || !data.rates || !data.rates.EUR) throw new Error('resposta inesperada');
        fxRates = { rates: data.rates, at: Date.now() };
        return data.rates;
      } catch (e) {
        return null; // sem taxas → sem resposta instantânea, pesquisa normal
      } finally {
        fxJob = null;
      }
    })();
  }
  return fxJob;
}

function findCurrency(word) {
  const w = norm(word).replace(/\s+/g, ' ').trim();
  for (const code of Object.keys(CURRENCIES)) {
    if (CURRENCIES[code].includes(w)) return code;
  }
  return null;
}

async function tryCurrency(ql) {
  const m = ql.match(/^(?:converter\s+|converte\s+|quanto e\s+|quanto vale[m]?\s+|mudar\s+)?([\d.,]+)?\s*([a-z$€£¥]+)\s+(?:em|para|to|in|a)\s+([a-z$€£¥]+)\s*\??$/) ||
    ql.match(/^([\d.,]+)\s*([a-z$€£¥]+)\s*(?:=|sao)\s*([a-z$€£¥]+)/);
  if (!m) return null;
  const from = findCurrency(m[2]);
  const to = findCurrency(m[3]);
  if (!from || !to || from === to) return null;
  const amount = m[1] ? parseFloat(m[1].replace(/\.(?=\d{3}\b)/g, '').replace(',', '.')) : 1;
  if (!Number.isFinite(amount)) return null;
  const rates = await getFxRates();
  if (!rates || !rates[from] || !rates[to]) return null;
  const out = amount / rates[from] * rates[to];
  const frac = out >= 1 ? 2 : 4;
  return {
    kind: 'currency',
    value: fmtNum(out, frac) + ' ' + to,
    title: fmtNum(amount, 2) + ' ' + from + ' = ' + fmtNum(out, frac) + ' ' + to,
    subtitle: 'Taxa: 1 ' + from + ' = ' + fmtNum(rates[to] / rates[from], 4) + ' ' + to + ' · taxas de câmbio médias do dia',
  };
}

// ---------- 5. HORA E DATA ----------

// cidades principais com nome pt → fuso IANA (Node tem a base completa via Intl)
const CITIES = {
  lisboa: 'Europe/Lisbon', porto: 'Europe/Lisbon', madeira: 'Atlantic/Madeira', 'ilhas da madeira': 'Atlantic/Madeira',
  açores: 'Atlantic/Azores', acores: 'Atlantic/Azores',
  madrid: 'Europe/Madrid', paris: 'Europe/Paris', londres: 'Europe/London', berlim: 'Europe/Berlin',
  roma: 'Europe/Rome', 'amesterdao': 'Europe/Amsterdam', bruxelas: 'Europe/Brussels', moscovo: 'Europe/Moscow',
  pequim: 'Asia/Shanghai', 'toquio': 'Asia/Tokyo', seul: 'Asia/Seoul', 'nova delhi': 'Asia/Kolkata',
  delhi: 'Asia/Kolkata', singapura: 'Asia/Singapore', 'hong kong': 'Asia/Hong_Kong', sydney: 'Australia/Sydney',
  auckland: 'Pacific/Auckland', 'nova iorque': 'America/New_York', 'nova york': 'America/New_York',
  'los angeles': 'America/Los_Angeles', chicago: 'America/Chicago', 'sao paulo': 'America/Sao_Paulo',
  'rio de janeiro': 'America/Sao_Paulo', brasilia: 'America/Sao_Paulo', dubai: 'Asia/Dubai',
  istambul: 'Europe/Istanbul', atenas: 'Europe/Athens', vancouver: 'America/Vancouver',
  toronto: 'America/Toronto', 'cidade do mexico': 'America/Mexico_City', cairo: 'Africa/Cairo',
  'cidade do cabo': 'Africa/Johannesburg', bangcoc: 'Asia/Bangkok',
};

// As chaves acima são normalizadas (sem acentos) para o matching — aqui está
// a forma com acentos para mostrar ao utilizador.
const CITY_NAMES = {
  acores: 'Açores', amesterdao: 'Amesterdão', toquio: 'Tóquio',
  'sao paulo': 'São Paulo', brasilia: 'Brasília', 'cidade do mexico': 'Cidade do México',
};

function tryTime(ql, tz) {
  let m = ql.match(/^(?:que horas sao|que hora e|hora atual em|hora em|horas em|as horas em)\s+(?:agora\s+)?(?:em\s+)?(.+?)\s*(?:agora)?\s*\??$/);
  const bare = /^(?:que horas sao|que hora e|horas?)\s*(?:agora)?\s*\??$/;
  let zone = null;
  let label = '';
  if (m) {
    const city = norm(m[1]).replace(/\?+$/, '').trim();
    zone = CITIES[city];
    if (!zone) return null;
    label = CITY_NAMES[city] || city.replace(/\b\w/g, c => c.toUpperCase());
  } else if (bare.test(ql)) {
    zone = tz || 'Europe/Lisbon';
    label = tz ? 'Hora local' : 'Hora de Lisboa';
  } else {
    return null;
  }
  const now = new Date();
  let hhmm, dateLine, offset;
  try {
    hhmm = new Intl.DateTimeFormat('pt-PT', { timeZone: zone, hour: '2-digit', minute: '2-digit' }).format(now);
    dateLine = new Intl.DateTimeFormat('pt-PT', { timeZone: zone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now);
    offset = new Intl.DateTimeFormat('pt-PT', { timeZone: zone, timeZoneName: 'shortOffset' })
      .formatToParts(now).find(p => p.type === 'timeZoneName');
  } catch (e) {
    return null;
  }
  return {
    kind: 'time',
    value: hhmm,
    title: label + ' · ' + (offset ? offset.value : ''),
    subtitle: dateLine,
  };
}

function tryDate(ql, tz) {
  if (!/^(que dia e hoje|data de hoje|dia de hoje|que dia e|data atual|qual e a data de hoje)\s*\??$/.test(ql)) return null;
  const zone = tz || 'Europe/Lisbon';
  try {
    const full = new Intl.DateTimeFormat('pt-PT', { timeZone: zone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
    return { kind: 'date', value: full, title: 'Hoje', subtitle: '' };
  } catch (e) {
    return null;
  }
}

// ---------- entry point ----------

// Devolve uma resposta instantânea para a consulta, ou null se não houver.
// `tz` é o fuso do utilizador (vem do browser) — só é usado em perguntas de
// hora/data sem cidade explícita.
async function computeAnswer(query, tz) {
  const ql = norm(String(query || '')).replace(/\s+/g, ' ').trim();
  if (!ql || ql.length > 120) return null;

  try {
    const a = tryPercent(ql) || tryConvert(ql) || tryCalc(ql);
    if (a) return a;
    const b = tryTime(ql, tz) || tryDate(ql, tz);
    if (b) return b;
    return await tryCurrency(ql);
  } catch (e) {
    return null; // qualquer falha numa resposta instantânea nunca parte a pesquisa
  }
}

module.exports = { computeAnswer };
