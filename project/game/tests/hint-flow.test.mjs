// P3 owned integration tests: browser client -> real local HTTP host -> handler -> validator -> event,
// then the display text from the presentation module. Expected values come from board facts
// (start (0,0): only east and south are permitted; fallback order N, E, S, W), not from the code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHost } from '../dist/server.js';
import { modeClient } from '../dist/scenarios.js';
import { initialState, REFERENCE_BOARD } from '../dist/rules.js';
import { explainAdvice, moveOptions } from '../dist/presentation.js';
import { askForHint } from '../browser/client.mjs';

const FALLBACK = 'A permitted next move.';
const at = (x, y, extra = {}) => ({ ...initialState(), position: { x, y }, ...extra });

// Starts the real host on a free local port with one chosen stub client; collects emitted events.
async function startHost(client, timeoutMs) {
  const events = [];
  const host = createHost({ clientFor: () => ({ client, timeoutMs }), emit: (e) => events.push(e) });
  await new Promise((resolve) => host.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${host.address().port}`;
  return { baseUrl, events, close: () => new Promise((resolve) => host.close(resolve)) };
}

async function ask(baseUrl, state) {
  const body = { boardId: 'reference', state, stateVersion: 0 };
  const before = structuredClone(body);
  const envelope = await askForHint(body, { baseUrl });
  assert.deepEqual(body, before, 'requesting advice never changes the browser state');
  return envelope;
}

test('A1 permitted advice at the start is accepted from the model and explained', async (t) => {
  const client = modeClient('success');
  const host = await startHost(client);
  t.after(host.close);
  const state = initialState();
  const envelope = await ask(host.baseUrl, state);
  assert.equal(envelope.source, 'model');
  assert.equal(envelope.hint.action.direction, 'east');
  assert.match(envelope.requestId, /^hint-[0-9a-f]{8}$/);
  assert.deepEqual(host.events, [{ requestId: envelope.requestId, latencyMs: host.events[0].latencyMs, outcome: 'model-success', fallback: false }]);
  assert.match(explainAdvice(envelope, moveOptions(REFERENCE_BOARD, state)), /^Suggested: east - .* Why permitted: east/);
});

test('A2 well-shaped but illegal advice (north at the start) falls back to east', async (t) => {
  const host = await startHost(modeClient('validation'));
  t.after(host.close);
  const envelope = await ask(host.baseUrl, initialState());
  assert.equal(envelope.source, 'fallback');
  assert.deepEqual(envelope.hint, { action: { type: 'move', direction: 'east' }, explanation: FALLBACK });
  assert.equal(host.events[0].requestId, envelope.requestId);
  assert.equal(host.events[0].outcome, 'validation-failure');
  assert.equal(host.events[0].fallback, true);
});

test('A3 a model timeout falls back to the same deterministic east and is logged as timeout', async (t) => {
  const host = await startHost(modeClient('timeout'), 50); // short server deadline keeps the test fast
  t.after(host.close);
  const envelope = await ask(host.baseUrl, initialState());
  assert.equal(envelope.source, 'fallback');
  assert.equal(envelope.hint.action.direction, 'east');
  assert.equal(host.events[0].outcome, 'timeout');
  assert.equal(host.events[0].requestId, envelope.requestId);
});

test('A4 a provider failure also falls back, but its event names a different cause', async (t) => {
  const host = await startHost(modeClient('provider-failure'));
  t.after(host.close);
  const envelope = await ask(host.baseUrl, initialState());
  assert.equal(envelope.hint.action.direction, 'east');
  assert.equal(host.events[0].outcome, 'provider-failure');
});

test('A5 a won game has no permitted action: null hint and no model call', async (t) => {
  const client = modeClient('success');
  const host = await startHost(client);
  t.after(host.close);
  const won = at(2, 2, { movesRemaining: 2, score: 10, collected: ['t1'], status: 'won' });
  const envelope = await ask(host.baseUrl, won);
  assert.equal(envelope.hint, null);
  assert.equal(envelope.source, 'fallback');
  assert.equal(client.calls.length, 0, 'the model client is never called');
  assert.equal(host.events[0].outcome, 'no-action');
  assert.match(explainAdvice(envelope, moveOptions(REFERENCE_BOARD, won)), /^No permitted action\./);
});

test('A6 fallback at (2,1) is north (first of the permitted north and south)', async (t) => {
  const host = await startHost(modeClient('validation'));
  t.after(host.close);
  const envelope = await ask(host.baseUrl, at(2, 1, { movesRemaining: 3, score: 10, collected: ['t1'] }));
  assert.equal(envelope.source, 'fallback');
  assert.equal(envelope.hint.action.direction, 'north');
});

test('A7 an unreachable server rejects, so the page can show "Advice unavailable"', async () => {
  const host = await startHost(modeClient('success'));
  const { baseUrl } = host;
  await host.close(); // server stopped: nothing listens on that port any more
  await assert.rejects(askForHint({ boardId: 'reference', state: initialState(), stateVersion: 0 }, { baseUrl }));
});

test('A8 a server that never replies is abandoned by the browser deadline', async () => {
  // Fake fetch that only settles when its abort signal fires, like a hung connection.
  const hungFetch = (_url, init) => new Promise((_resolve, reject) => {
    init.signal.addEventListener('abort', () => reject(init.signal.reason));
  });
  // AbortSignal.timeout uses an unref'd timer in Node: with nothing else pending, Node 22 ended the
  // test file before the abort fired and cancelled A8/A9. This ref'd timer keeps the test alive.
  const keepAlive = setTimeout(() => {}, 1000);
  const started = Date.now();
  try {
    await assert.rejects(
      askForHint({ boardId: 'reference', state: initialState(), stateVersion: 0 }, { fetchImpl: hungFetch, timeoutMs: 30 }),
      (error) => error.name === 'TimeoutError',
    );
  } finally {
    clearTimeout(keepAlive);
  }
  assert.ok(Date.now() - started < 1000, 'gave up near the 30 ms deadline');
});

test('A9 an HTTP error response rejects instead of being shown as advice', async (t) => {
  const host = await startHost(modeClient('success'));
  t.after(host.close);
  await assert.rejects(askForHint({ boardId: 'unknown-board', state: initialState(), stateVersion: 0 }, { baseUrl: host.baseUrl }), /HTTP 400/);
});
