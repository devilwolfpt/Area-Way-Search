// Resumo da web sem modelo externo: seleciona excertos dos resultados e
// mantém cada afirmação ligada à fonte original.

const MAX_SENTENCES = 3;
const STOP_WORDS = new Set([
  'que', 'com', 'para', 'uma', 'uns', 'umas', 'dos', 'das', 'por', 'entre',
  'sobre', 'mais', 'menos', 'tambem', 'como', 'quando', 'onde', 'qual',
  'quais', 'quem', 'porque', 'the', 'and', 'for', 'with', 'from', 'this',
  'that', 'what', 'when', 'where', 'which', 'who', 'how', 'are', 'was',
  'were', 'you', 'your', 'into', 'than', 'then', 'have', 'has', 'had',
  'will', 'can', 'not', 'but', 'about', 'after', 'before', 'using', 'used',
  'also', 'there', 'these', 'those', 'its',
]);

function normWords(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(w => w.length >= 3)
    .map(w => {
      if (w.length > 5 && /[^aeiou]ies$/.test(w)) return w.slice(0, -3) + 'y';
      if (w.length > 5 && /oes$/.test(w)) return w.slice(0, -3) + 'ao';
      if (w.length > 4 && /es$/.test(w)) return w.slice(0, -2);
      if (w.length > 4 && /s$/.test(w) && !/ss$/.test(w)) return w.slice(0, -1);
      return w;
    });
}

function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch (e) {
    return '';
  }
}

function isQuestionLike(query) {
  const t = String(query || '').toLowerCase().trim();
  return !!t && (/^(o que|quem|por que|porque|porquê|como|quando|onde|qual|quais|quanto|quantos|quantas|sera que|é verdade|existe)\b/.test(t) || /\?$/.test(t));
}

function summarizeWeb(query, results) {
  if (!Array.isArray(results) || !results.length) return null;
  const queryText = String(query || '')
    .replace(/\b(?:site|filetype|intitle|inurl):[^\s"]+/gi, ' ')
    .replace(/"([^"]+)"/g, '$1')
    .replace(/(?:^|\s)-\S+/g, ' ');
  const queryWords = new Set(normWords(queryText).filter(w => !STOP_WORDS.has(w)));
  if (!queryWords.size) return null;
  const minHits = Math.min(2, Math.max(1, Math.ceil(queryWords.size * 0.4)));
  const candidates = [];

  results.forEach((result, index) => {
    if (!result || !/^https?:\/\//i.test(result.url || '') || !result.snippet) return;
    const domain = domainOf(result.url);
    if (!domain) return;
    const snippets = String(result.snippet)
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const sentences = snippets.match(/[^.!?…]+[.!?…]+|[^.!?…]+$/g) || [];
    for (const raw of sentences) {
      const text = raw.trim();
      if (text.length < 45 || text.length > 400) continue;
      const words = new Set(normWords(text).filter(w => !STOP_WORDS.has(w)));
      let hits = 0;
      for (const word of queryWords) if (words.has(word)) hits++;
      const coverage = hits / queryWords.size;
      const density = words.size ? hits / words.size : 0;
      if (!hits || words.size < 6) continue;
      const titleWords = new Set(normWords(result.title).filter(w => !STOP_WORDS.has(w)));
      const titleHits = [...queryWords].filter(w => titleWords.has(w)).length;
      const score = coverage * 4 + density + (titleHits / queryWords.size) * 0.25 +
        (result.consensus ? 0.2 : 0) - index * 0.001;
      candidates.push({
        text,
        score,
        domain,
        url: result.url,
        highConfidence: hits >= minHits && coverage >= 0.4 && density >= 0.025,
      });
    }
  });

  candidates.sort((a, b) => b.score - a.score);
  const confident = candidates.filter(candidate => candidate.highConfidence);
  const selectedPool = confident.length ? confident : candidates.slice(0, 1);
  const selected = [];
  const domains = new Set();
  const texts = new Set();
  for (const candidate of selectedPool) {
    const key = candidate.text.toLowerCase().normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
    if (domains.has(candidate.domain) || texts.has(key)) continue;
    domains.add(candidate.domain);
    texts.add(key);
    selected.push({
      text: candidate.text,
      domain: candidate.domain,
      url: candidate.url,
    });
    if (selected.length >= MAX_SENTENCES) break;
  }
  return selected.length ? { sentences: selected, fallback: confident.length === 0 } : null;
}

module.exports = { summarizeWeb, isQuestionLike };
