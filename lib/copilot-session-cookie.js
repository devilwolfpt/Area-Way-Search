const COOKIE_NAME = 'aw_bing_session';
const COOKIE_PATH = '/.netlify/functions/search';
const MAX_COOKIE_HEADER_LENGTH = 3000;

function normalizeSessionCookies(value) {
  if (typeof value !== 'string' || !value || value.length > MAX_COOKIE_HEADER_LENGTH ||
      /[\u0000-\u001f\u007f]/.test(value)) return '';
  const pairs = value.split(/;\s*/).filter(Boolean);
  if (!pairs.length || pairs.length > 20) return '';
  for (const pair of pairs) {
    const separator = pair.indexOf('=');
    if (separator <= 0 ||
        !/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(pair.slice(0, separator))) return '';
  }
  return pairs.join('; ');
}

function readBingSessionCookie(header) {
  const prefix = COOKIE_NAME + '=';
  const pair = String(header || '').split(';').map(part => part.trim())
    .find(part => part.startsWith(prefix));
  if (!pair) return '';
  try {
    return normalizeSessionCookies(decodeURIComponent(pair.slice(prefix.length)));
  } catch (error) {
    return '';
  }
}

function writeBingSessionCookie(value, secure = true) {
  const cookies = normalizeSessionCookies(value);
  if (!cookies) return '';
  const encoded = encodeURIComponent(cookies);
  if (encoded.length > 3800) return '';
  return COOKIE_NAME + '=' + encoded +
    '; Path=' + COOKIE_PATH + '; HttpOnly; SameSite=Lax; Max-Age=1200' +
    (secure ? '; Secure' : '');
}

module.exports = { normalizeSessionCookies, readBingSessionCookie, writeBingSessionCookie };
