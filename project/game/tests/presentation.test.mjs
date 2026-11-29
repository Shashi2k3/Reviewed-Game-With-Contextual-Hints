// P3 owned tests for src/presentation.ts. Expected values come from the reference board
// (3x3, start (0,0), wall (1,1), treasure t1 at (2,0), exit (2,2)), not from the function under test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { REFERENCE_BOARD, initialState } from '../dist/rules.js';
import { describeMoves, explainAdvice, moveOptions } from '../dist/presentation.js';

const board = REFERENCE_BOARD;
const at = (x, y, extra = {}) => ({ ...initialState(board), position: { x, y }, ...extra });
const permitted = (options) => options.filter((o) => o.permitted).map((o) => o.direction);

test('P1 normal: at the start east and south are permitted, north and west hit the edge', () => {
  const options = moveOptions(board, initialState(board));
  assert.deepEqual(options, [
    { direction: 'north', permitted: false, reason: 'EDGE' },
    { direction: 'east', permitted: true, reason: null },
    { direction: 'south', permitted: true, reason: null },
    { direction: 'west', permitted: false, reason: 'EDGE' },
  ]);
  assert.equal(describeMoves(options), 'Allowed: east, south. Blocked: north (edge), west (edge).');
});

test('P2 normal: beside the wall at (1,0) south is blocked by the wall', () => {
  const options = moveOptions(board, at(1, 0, { movesRemaining: 5 }));
  assert.deepEqual(permitted(options), ['east', 'west']);
  assert.equal(options.find((o) => o.direction === 'south').reason, 'WALL');
  assert.equal(options.find((o) => o.direction === 'north').reason, 'EDGE');
});

test('P3 boundary: a won game has no permitted moves', () => {
  const won = at(2, 2, { movesRemaining: 2, score: 10, collected: ['t1'], status: 'won' });
  const options = moveOptions(board, won);
  assert.deepEqual(permitted(options), []);
  assert.ok(options.every((o) => o.reason === 'GAME_COMPLETE'));
  assert.equal(describeMoves(options), 'No permitted moves (game over).');
});

test('P4 boundary: with one move left at (2,1) the last move is still permitted', () => {
  const options = moveOptions(board, at(2, 1, { movesRemaining: 1, score: 10, collected: ['t1'] }));
  assert.deepEqual(permitted(options), ['north', 'south']);
  assert.equal(options.find((o) => o.direction === 'west').reason, 'WALL');
});

test('P5 moveOptions does not change the state it is given', () => {
  const state = initialState(board);
  const before = structuredClone(state);
  moveOptions(board, state);
  assert.deepEqual(state, before);
});

test('P6 permitted advice is explained with its source and request ID', () => {
  const options = moveOptions(board, initialState(board));
  const envelope = { hint: { action: { type: 'move', direction: 'east' }, explanation: 'East is open.' }, source: 'model', requestId: 'hint-test0001' };
  assert.equal(
    explainAdvice(envelope, options),
    'Suggested: east - East is open. Why permitted: east stays on the board and is not a wall. (source: model, request ID: hint-test0001)',
  );
});

test('P7 a null hint says there is no permitted action', () => {
  const envelope = { hint: null, source: 'fallback', requestId: 'hint-test0002' };
  assert.equal(explainAdvice(envelope, []), 'No permitted action. (source: fallback, request ID: hint-test0002)');
});

test('P8 advice for a blocked direction is flagged, never presented as permitted', () => {
  const options = moveOptions(board, initialState(board));
  const envelope = { hint: { action: { type: 'move', direction: 'north' }, explanation: 'Go north.' }, source: 'model', requestId: 'hint-test0003' };
  const text = explainAdvice(envelope, options);
  assert.match(text, /Not permitted here: north is blocked/);
  assert.doesNotMatch(text, /Why permitted/);
});
