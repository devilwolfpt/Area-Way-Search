'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');

const handoffScript = fs.readFileSync(
  path.join(__dirname, '..', 'public', 'aw-neuria-handoff.js'),
  'utf8',
);

test('opens hosted Neuria Chat and transfers the question for automatic sending', () => {
  const timers = [];
  let openedUrl = '';
  let storageReads = 0;
  const fakeWindow = {
    localStorage: {
      getItem() {
        storageReads++;
        return 'http://127.0.0.1:5174/';
      },
    },
    btoa: value => Buffer.from(value, 'binary').toString('base64'),
    open(url, target) {
      assert.equal(target, '_blank');
      openedUrl = url;
      return { postMessage() {} };
    },
    addEventListener() {},
    removeEventListener() {},
    setTimeout(callback) {
      timers.push(callback);
    },
  };
  vm.runInNewContext(handoffScript, { window: fakeWindow, TextEncoder });

  const payload = {
    provider: 'gemini',
    query: 'Qual é a capital de Portugal?',
    autoSend: true,
    messages: [{ role: 'user', text: 'Qual é a capital de Portugal?' }],
    sources: [],
  };
  fakeWindow.AwNeuriaHandoff.send(payload);

  const destination = new URL(openedUrl);
  assert.equal(destination.origin + destination.pathname, 'https://devilwolfpt.github.io/Neuria-chat/');
  assert.equal(destination.hash.startsWith('#/?handoff='), true);
  const encodedPayload = new URLSearchParams(destination.hash.slice(2)).get('handoff');
  const decodedPayload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
  assert.deepEqual(decodedPayload, payload);
  assert.equal(storageReads, 0);
  assert.equal(timers.length, 2);
});
