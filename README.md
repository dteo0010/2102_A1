# Assignment 1

## Github
https://github.com/dteo0010/2102_A1

## Usage

Setup (requires node.js):

```bash
> npm install
```

Start tests:

```bash
> npm test
```

Serve up the App (and ctrl-click the URL that appears in the console)

```bash
> npm run dev
```

To format your code, for the assignment specifications:

```bash
npx prettier . --write
```

The configuration for this is set in `.prettierrc.json`. Feel free to change this to your heart's desire, but try to ensure it still fits the assignment guidelines.

If you are using VS Code, you can also install the [Prettier extension](https://marketplace.visualstudio.com/items?itemName=esbenp.prettier-vscode). This skeleton code is set up to automatically format your code on save. You can disable this in `.vscode/settings.json` by changing `"editor.formatOnSave": true` to `"editor.formatOnSave": false`.

## Implemented files

`src/`
  types.ts        -- all shared type definitions and initialState, no logic

  constants.ts     -- shared Viewport/Target sizing constants
  
  util.ts         -- small pure helpers (hex/base conversion, matching, pipe)
  
  action.ts        -- every State -> State transform (the pure reducer logic)
  
  observable.ts     -- RxJS stream composition: inputs/timers -> Actions -> state$
  
  view.ts         -- the only file that touches the DOM; pure State -> render
  
  main.ts         -- entry point; wires state$() to render(), nothing else

`test/`
  action.test.ts    -- unit tests for every pure function in action.ts/util.ts
  
  observable.test.ts -- tests for the RxJS streams themselves (timing, event mapping, merge/scan)
  
  main.test.ts      -- smoke test


**Core design principle throughout:** 
Action = (s: State) => State. Every keypress, click, tick, and spawn becomes a small curried function that transforms State into a new State. All of these are merged into one action$ stream and folded via a single scan(reduceState, initialState) into state$. render() is the only impure function — it reads State and writes to the DOM, and nothing else in the codebase touches the DOM or mutates data.


## Implemented Full Game Requirements

- Random target value + random 1–3s spawn gap     ->    randomHexValue(), defer(() => timer(randomSpawnDelayMs())).pipe(repeat()) in observable.ts
- Mouse in addition to keyboard flipping          ->    clickFlip$, using event delegation + closest("[data-fb-digit-index]")
- Restart at any point, no page refresh           ->    restart: Action — the one action that bypasses every guard, always returns initialState
- Score display, +1 per match                     ->    scoreMatch, rendered via #scoreText
- Speeds up the longer you survive                ->    fallSpeedAt(elapsedTicks), ramps from 4 to a capped 14 px/tick
- Random x-position per target                    ->    randomXValue(), clamped to stay on-canvas
- Match destroys the target immediately           ->    resolveLowestTarget checks for a match every tick, regardless of position
- digitBank resets to zero on a successful match  ->    scoreMatch


## Advanced (HD-tier) features

`Pause`
- State.isPaused: boolean, toggled by pressing P (togglePause$ → togglePause action)
- unlessPaused guard composed alongside unlessGameEnded on tick, s- pawn, and (deliberately not) flipDigit — flipping bits while paused is allowed on purpose, so a player can prepare their answer during a pause
- restart and togglePause itself both bypass the pause guard — otherwise the game could never be resumed
- Design choice: rather than genuinely unsubscribing from tick$'s underlying timer while paused (which would require redesigning tick to avoid a difficulty-ramp reset on resume — see "Key design decisions" below), pausing simply makes the relevant actions no-ops. From the player's perspective this is indistinguishable from a true suspend/resume: nothing moves, nothing spawns, and everything resumes exactly where it left off.
- Visible via a #paused overlay group in index.html, shown/hidden in view.ts

`Power-ups`

Two power-ups, each carried by a small fraction (~1-in-6) of randomly spawned targets, granted on a successful match:

- slowFall — halves fall speed for a limited time (applySlowFallMultiplier, composed with fallSpeedAt rather than merged into it — two small functions, not one doing both jobs)
- doubleScore — doubles the score gained per match for a limited time (scoreMatch checks isPowerUpActive)

Both decay over time, deliberately, per the spec's own guidance that a power-up only "non-trivially impacts state management" if it decays rather than applying permanently:

- ActivePowerUp = { type, expiresAtTick } — expiry is measured in ticks, not wall-clock time
- decayPowerUps runs every tick, right after advanceElapsedTicks, filtering out anything expired
- Because decay is driven entirely by elapsedTicks, and elapsedTicks only advances when an unpaused tick is actually applied, power-up durations correctly freeze during a pause for free — no special-case handling needed. This cross-feature interaction (pause and power-ups both being pure functions of the same elapsedTicks counter) is the main "interesting Observable/state management" story for this feature.
- Power-up targets are rendered in a distinct colour (light blue / gold) and tagged data-fb-power-up
- Active power-ups shown in a #powerUpText sidebar 

`Live base changing`
- State.numberBase: number (default 16), changed live via an <input type="range" id="baseSlider" min="2" max="16">
- baseSlider$ reads the slider's value via event delegation on document (not by querying the element at module-load time) — this specifically avoids breaking in the test environment, where no #baseSlider element exists in the DOM
- setBase/clampBase in action.ts clamp to [2, 16] so an out-of-range value can't slip through
- Key design insight: matchesTarget compares hex representations of the target and the player's answer, and hex conversion is a bijection — so comparing hex strings is exactly equivalent to comparing the raw underlying numbers. This means changing the display base has zero effect on match correctness — it's purely a rendering concern. digitBankToBase/numberToBase (in util.ts) generalize the existing hex-only conversion to any base 2–16, used only in view.ts for display; matchesTarget itself was never touched.
- Both the falling targets and the "Answer" readout re-render in whatever base is currently selected
- The slider's own DOM value is synced back from State on restart (since numberBase resets to 16), but that sync is skipped while the slider is actively focused/being dragged, to avoid fighting a live drag