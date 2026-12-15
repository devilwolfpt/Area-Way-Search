'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  classifyAccess,
  shouldRetryNavigation,
  MAX_TRANSIENT_ATTEMPTS,
} = require('../lib/browser-ai-diagnostics');

test('classifies Google traffic checks and does not retry them', () => {
  const classification = classifyAccess({
    url: 'https://www.google.com/sorry/index',
    status: 200,
    text: 'Os nossos sistemas detetaram tráfego fora do comum.',
  });
  assert.equal(classification, 'verification-required');
  assert.equal(shouldRetryNavigation({ attempt: 1, status: 200, classification }), false);
});

test('classifies access limits and refuses retries', () => {
  assert.equal(classifyAccess({ status: 429 }), 'rate-limited');
  assert.equal(classifyAccess({ status: 403 }), 'access-denied');
  assert.equal(shouldRetryNavigation({ attempt: 1, status: 429 }), false);
  assert.equal(shouldRetryNavigation({ attempt: 1, status: 403 }), false);
});

test('classifies login requirements for the two browser providers', () => {
  assert.equal(classifyAccess({ url: 'https://accounts.google.com/signin' }), 'sign-in-required');
  assert.equal(classifyAccess({ url: 'https://chatgpt.com/auth/login' }), 'sign-in-required');
});

test('retries only transient network and server failures, with a strict limit', () => {
  assert.equal(MAX_TRANSIENT_ATTEMPTS, 3);
  assert.equal(shouldRetryNavigation({ attempt: 1, status: 503, classification: 'upstream-error' }), true);
  assert.equal(shouldRetryNavigation({ attempt: 1, error: new Error('net::ERR_CONNECTION_RESET') }), true);
  assert.equal(shouldRetryNavigation({ attempt: 3, status: 503, classification: 'upstream-error' }), false);
  assert.equal(shouldRetryNavigation({ attempt: 1, status: 200, error: new Error('selector timeout') }), false);
});
