// Presentation helpers for the hint feature (P3 bounded refactor).
// Pure functions: no DOM, network, clock or randomness, and inputs are never mutated.
// They only turn game facts into display text; they never apply a move.
import { DIRECTION_ORDER, evaluate, type Board, type Direction, type GameState, type Reason } from './rules.js';
import type { Envelope } from './contracts.js';

export interface MoveOption {
  direction: Direction;
  permitted: boolean;
  reason: Reason | null; // why the move is blocked (EDGE, WALL, GAME_COMPLETE); null when permitted
}

const REASON_TEXT: Record<Reason, string> = {
  EDGE: 'edge',
  WALL: 'wall',
  INVALID_ACTION: 'invalid',
  GAME_COMPLETE: 'game over',
};

// For each direction in the fixed N, E, S, W order: is it permitted now, and if not, why?
// Asks the rule evaluator; the trial result state is discarded, so `state` is unchanged.
export function moveOptions(board: Board, state: GameState): MoveOption[] {
  return DIRECTION_ORDER.map((direction) => {
    const trial = evaluate(board, state, { type: 'move', direction });
    return { direction, permitted: trial.accepted, reason: trial.accepted ? null : trial.reason };
  });
}

// One line for the page, e.g. "Allowed: east, south. Blocked: north (edge), west (edge)."
export function describeMoves(options: readonly MoveOption[]): string {
  const allowed = options.filter((o) => o.permitted).map((o) => o.direction);
  if (allowed.length === 0) return 'No permitted moves (game over).';
  const blocked = options
    .filter((o) => !o.permitted)
    .map((o) => `${o.direction} (${o.reason ? REASON_TEXT[o.reason] : 'blocked'})`);
  const blockedText = blocked.length > 0 ? ` Blocked: ${blocked.join(', ')}.` : '';
  return `Allowed: ${allowed.join(', ')}.${blockedText}`;
}

// Advice text for one envelope, including why the suggested move is permitted in the current state.
export function explainAdvice(envelope: Envelope, options: readonly MoveOption[]): string {
  const meta = `(source: ${envelope.source}, request ID: ${envelope.requestId})`;
  if (envelope.hint === null) return `No permitted action. ${meta}`;
  const direction = envelope.hint.action.direction;
  const option = options.find((o) => o.direction === direction);
  const why = option?.permitted
    ? `Why permitted: ${direction} stays on the board and is not a wall.`
    : `Not permitted here: ${direction} is blocked; do not follow this advice.`;
  return `Suggested: ${direction} - ${envelope.hint.explanation} ${why} ${meta}`;
}
