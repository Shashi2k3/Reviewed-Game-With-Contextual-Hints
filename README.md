# Reviewed Game with Contextual Hints

**BP Software Engineering Academy · Week 3 · Project 3 (P3)**

A small treasure-hunt browser game with a **Hint** button. The hint suggests a next move and explains why it is
allowed, and the game stays fully playable when the advice is wrong, slow, stale or unavailable.

> **No real AI model is called.** Every "model" response comes from a deterministic local stub. `source: model` on
> the page names the adapter path that accepted the answer, not a live model call. No API keys or accounts needed.

---

## The game

        x=0  x=1  x=2
    y=0  P    .    T      P = player (start)    T = treasure t1 (10 points)
    y=1  .    #    .      # = wall
    y=2  .    .    E      E = exit

- You have **6 moves**. Collect the treasure, then reach the exit to **win**.
- Moving off the board or into the wall is rejected and costs nothing.
- Run out of moves without winning and you **lose**. A win on the very last move still counts.
- Shortest win: **East, East, South, South**.

## The hint feature

| What you see | Example |
|---|---|
| Allowed moves for the current position (updates after every move) | `Allowed: east, south. Blocked: north (edge), west (edge).` |
| Advice after clicking **Hint** | `Suggested: east - Explore the open eastern square. Why permitted: east stays on the board and is not a wall. (source: model, request ID: hint-41071555)` |

**Advice never changes the game.** Asking for a hint does not move you, spend a move, or change score or collected
items. Only the move buttons and Reset change the game state.

## When advice fails, play continues

| Situation | Player sees | Server event outcome |
|---|---|---|
| Valid advice | `Suggested: … (source: model …)` | `model-success` |
| Well-shaped but illegal advice (e.g. north at the start) | First permitted move in N, E, S, W order, `source: fallback` | `validation-failure` |
| Broken JSON from the model | Same deterministic fallback | `validation-failure` |
| Model does not answer within 2 s | Same deterministic fallback | `timeout` |
| Model provider error | Same deterministic fallback | `provider-failure` |
| Game already finished | `No permitted action.` (model is not called) | `no-action` |
| Waiting for advice | `Loading advice...`, Hint disabled, move buttons still work | - |
| Server stopped, or no reply within 5 s | `Advice unavailable; keep playing.`, moves still work | - |
| Player moved or reset while waiting | `State changed while waiting; request fresh advice.` (old answer discarded) | original request still logged |

## How a hint request flows

    Click Hint
     → browser/app.mjs      copy state, remember stateVersion, show "Loading advice..."
     → browser/client.mjs   POST /api/hint {boardId, state, stateVersion}      (5 s browser deadline)
     → src/server.ts        assign request ID hint-xxxxxxxx
     → src/handler.ts       check the posted state, derive permitted moves from the rules
                            (none → hint null, model not called)
     → src/request-hint.ts  model sees only board ID, position, moves left, permitted moves (2 s deadline)
     → src/validation.ts    shape + legality check, otherwise deterministic fallback
     → instrumentation      one terminal event: requestId, latencyMs, outcome, fallback
     → browser/app.mjs      discard if the state changed, else show text built by src/presentation.ts

## What I built (vs. the supplied starter)

The runnable base is the course's W3.10 reference starter: server, rule engine, hint handler, validator, fallback,
instrumentation and 29 fixed tests. Those files are unchanged. My changes:

| File | Change |
|---|---|
| `project/game/src/presentation.ts` | **New: the bounded refactor.** Pure functions that turn game facts into display text |
| `project/game/tests/presentation.test.mjs` | **New.** 8 unit tests: normal, boundary, no mutation, advice text |
| `project/game/tests/hint-flow.test.mjs` | **New.** 9 integration tests through the real HTTP server and browser client |
| `project/game/browser/app.mjs` | Shows allowed moves, builds advice text with `presentation.ts`, clears old advice after a move |
| `project/game/browser/index.html` | New `#allowed` line under the status |
| `project/game/browser/client.mjs` | Browser-side 5 s deadline, so a hung server cannot leave the page stuck on "Loading..." |

### The refactor's interface (`src/presentation.ts`)

    moveOptions(board, state)         → MoveOption[]   // {direction, permitted, reason} in N, E, S, W order
    describeMoves(options)            → string         // "Allowed: … Blocked: …" or "No permitted moves (game over)."
    explainAdvice(envelope, options)  → string         // suggestion + why it is permitted + source + request ID

No DOM, network, clock or randomness, and inputs are never mutated. `moveOptions` asks the rule evaluator about each
direction and throws the trial result away, so the real game state is untouched.

## Run it

**Needs:** Node.js 22.23.2 or newer, npm, Python 3. `make` is optional.

    git clone https://github.com/Shashi2k3/Reviewed-Game-With-Contextual-Hints.git
    cd Reviewed-Game-With-Contextual-Hints
    (cd project/game && npm ci)                          # installs the pinned TypeScript 5.9.3
    make serve CANDIDATE=project/game MODE=success       # open http://127.0.0.1:4310 , Ctrl+C stops

Without make: `python3 lab.py serve --candidate project/game --mode success` (Windows: `python lab.py ...`).

Restart the server with a different `MODE=` to see each behaviour:

| Mode | Stub behaviour |
|---|---|
| `success` | legal, sensible advice |
| `validation` | well-shaped but illegal advice |
| `malformed` | broken JSON |
| `timeout` | never answers (fallback after 2 s) |
| `provider-failure` | throws an error |
| `irrelevant` | legal move, useless explanation ("Bananas are yellow.") |

Port 4310 busy? `python3 lab.py serve --candidate project/game --mode success --port 4311`

## Tests

    make test CANDIDATE=project/game                 # the 29 fixed course checks only
    cd project/game && npm run test:all              # everything: 46 tests
    cd project/game && npm run fixtures              # rule cases F01-F11

| File | Tests | Covers | Owner |
|---|---|---|---|
| `evaluation.test.mjs` | 24 | valid, illegal, malformed, timeout, game-over and irrelevant advice | supplied |
| `signals.test.mjs` | 5 | the logged event | supplied |
| `presentation.test.mjs` | 8 | allowed moves, blocked reasons, game over, last move, no mutation, advice text | mine |
| `hint-flow.test.mjs` | 9 | browser client → real server → event → display; illegal, timeout, provider failure, no action, unreachable server, hung server, HTTP error | mine |

Tests check shape, legality and unchanged state automatically. Whether advice is actually **useful** is a human
judgement, recorded separately in `evidence/evaluation-record.md`.

## Observability

Each completed hint request prints exactly one line in the server terminal, with four fields only:

    {"requestId":"hint-99e14b15","latencyMs":0.8096029999996972,"outcome":"validation-failure","fallback":true}

The page shows the same request ID, so a failure seen in the browser can be matched to its event. These are local
terminal events, not Grafana evidence.

## Project structure

    .
    ├── README.md
    ├── Makefile, lab.py       build / test / serve commands (from the course)
    ├── P3-BRIEF.md            the project brief
    ├── evidence/              milestone, browser-check, evaluation, review and assistance records
    └── project/game/
        ├── src/               TypeScript: rules, server, hint handler, validation, presentation
        ├── browser/           page, UI logic, fetch client, styles
        ├── tests/             4 test files, 46 tests
        ├── fixtures/          reference board + rule cases F01-F11
        └── scripts/           verify-fixtures.mjs

## Known limitations

- Advice comes from local stubs only, so this says nothing about real model quality.
- Following only fallback hints can lose: at (2,1) the fallback is north (back to the treasure square), whose
  fallback is south, a legal but unhelpful loop.
- The server trusts the posted state (it does not replay moves), so it would advise on an impossible position.
- The model receives no map (walls, treasure, exit), so a real model could not plan a route yet.
- A response discarded as stale in the browser is still logged as completed on the server.
- Deployment is local only (`http://127.0.0.1:4310`); no hosted or BP deployment.

## How this was built

Developed on a personal branch (`p3-shashi`), one commit per milestone, merged through a pull request. I ran all tests
and the browser checks myself. Details are in `evidence/assistance-record.md`.
