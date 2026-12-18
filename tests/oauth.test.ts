import test from 'node:test';
import assert from 'node:assert/strict';
import {
  consumeOAuthState,
  createOAuthState,
  createPkceChallenge,
} from '../server/oauth.ts';

test('OAuth state is bound to the nonce and can only be consumed once', () => {
  const flow = createOAuthState('spotify');

  assert.equal(
    consumeOAuthState(flow.state, flow.nonce)?.provider,
    'spotify',
  );
  assert.equal(consumeOAuthState(flow.state, flow.nonce), null);
});

test('OAuth state rejects a mismatched nonce', () => {
  const flow = createOAuthState('soundcloud');

  assert.equal(consumeOAuthState(flow.state, 'wrong-nonce'), null);
  // State is consumed on attempted validation to prevent replay.
  assert.equal(consumeOAuthState(flow.state, flow.nonce), null);
});

test('OAuth state rejects missing and unknown state values', () => {
  assert.equal(consumeOAuthState(undefined, 'nonce'), null);
  assert.equal(consumeOAuthState('unknown-state', 'nonce'), null);
  assert.equal(consumeOAuthState('unknown-state', undefined), null);
});

test('PKCE challenge uses URL-safe base64 without padding', () => {
  const challenge = createPkceChallenge('a'.repeat(64));

  assert.match(challenge, /^[A-Za-z0-9_-]+$/);
  assert.equal(challenge.includes('='), false);
});
