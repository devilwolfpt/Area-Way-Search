import assert from 'node:assert/strict';
import sessionCookie from '../lib/copilot-session-cookie.js';

const { normalizeSessionCookies, readBingSessionCookie, writeBingSessionCookie } = sessionCookie;
const bingCookies = 'MUID=anonymous123; SRCHD=AF=NOFORM';
const cookie = writeBingSessionCookie(bingCookies);

assert.match(cookie, /; HttpOnly/);
assert.match(cookie, /; Secure/);
assert.match(cookie, /; SameSite=Lax/);
assert.equal(readBingSessionCookie('theme=dark; ' + cookie), bingCookies);
assert.equal(readBingSessionCookie('aw_bing_session=%E0%A4%A'), '');
assert.equal(normalizeSessionCookies('MUID=anonymous123\r\nInjected=value'), '');
assert.equal(writeBingSessionCookie('invalid-cookie-pair'), '');

console.log('Copilot session cookie tests passed');
