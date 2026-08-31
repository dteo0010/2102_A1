/**
 * observable.ts
 * Input/timing streams get mapped into Actions, merged into one
 * action$ stream, and folded into a State stream via scan(). This
 * file only composes streams — no game logic buried in operators.
 */

import { Observable, fromEvent, defer, timer, merge } from "rxjs";
import { map, filter, scan, repeat } from "rxjs/operators";
import type { Action, State, PowerUpType  } from "./types";
import { initialState } from "./types";
import { tick, flipDigit, spawn, togglePause, reduceState, setBase, restart } from "./action";

export const Constants = { TICK_RATE_MS: 500 } as const;
const SPAWN_DELAY_MIN_MS = 1000;
const SPAWN_DELAY_MAX_MS = 3000;
const Viewport = { CANVAS_WIDTH: 600, CANVAS_HEIGHT: 400 } as const
const Target = { WIDTH: 64, HEIGHT: 36 } as const;

const POWERUP_SPAWN_CHANCE = 1 / 6;

const randomSpawnDelayMs = (): number =>
    SPAWN_DELAY_MIN_MS +
    Math.random() * (SPAWN_DELAY_MAX_MS - SPAWN_DELAY_MIN_MS);

const randomHexValue = (): number => Math.floor(Math.random() * 256);

const randomXValue = (): number =>
    Math.random() * (Viewport.CANVAS_WIDTH - Target.WIDTH);

export const keyToDigitIndex = (code: string): number | null => {
    const keyMap: Readonly<Record<string, number>> = {
        Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3,
        Digit5: 4, Digit6: 5, Digit7: 6, Digit8: 7,
    };
    return code in keyMap ? keyMap[code] : null;
};

/**
 * Decides whether a newly spawned target carries a power-up, and
 * which one. Kept alongside the other randomHexValue/randomXValue
 * helpers deliberately — all randomness in the game lives at this
 * stream boundary, never inside action.ts, so every Action stays a
 * pure, referentially-transparent function of State alone.
 */
export const randomPowerUp = (): PowerUpType | null => {
    if (Math.random() >= POWERUP_SPAWN_CHANCE) return null;
    return Math.random() < 0.5 ? "slowFall" : "doubleScore";
};
 
/**
 * Reads a digit index off a clicked element via event delegation.
 * Uses closest() rather than a direct attribute read, so a click
 * landing on a child node (e.g. the text label inside a digit rect)
 * still resolves to the right index.
 */
export const digitIndexFromEventTarget = (target: EventTarget | null): number | null => {
    if (!(target instanceof Element)) return null;
    const el = target.closest("[data-fb-digit-index]");
    const raw = el?.getAttribute("data-fb-digit-index") ?? null;
    return raw === null ? null : Number(raw);
};
 
/**
 * Reusable HOF: turns any Observable of "maybe a digit index" into
 * an Observable of flipDigit Actions, filtering out non-matches.
 * Both keyboard and mouse input reduce to this one shared pipeline
 * instead of duplicating the filter/map logic per input source.
 */
const toFlipDigitAction$ = (
    index$: Observable<number | null>,
): Observable<Action> =>
    index$.pipe(
        filter((i: number | null): i is number => i !== null),
        map((i: number): Action => flipDigit(i)),
);
 
const keyDigitIndex$: Observable<number | null> = fromEvent<KeyboardEvent>(
    document,
    "keydown",
).pipe(map((e: KeyboardEvent): number | null => keyToDigitIndex(e.code)));
 
const clickDigitIndex$: Observable<number | null> = fromEvent<MouseEvent>(
    document,
    "click",
).pipe(map((e: MouseEvent): number | null => digitIndexFromEventTarget(e.target)));
 
export const keyFlip$: Observable<Action> = toFlipDigitAction$(keyDigitIndex$);
export const clickFlip$: Observable<Action> = toFlipDigitAction$(clickDigitIndex$);
 
/**
 * Restart can be triggered two ways: pressing "R" works at any
 * point during play, and clicking the game-over overlay works once
 * it's visible after a loss. Both simply map to the same restart
 * Action, merged into the same action$ stream as everything else —
 * restart isn't special-cased anywhere beyond this.
 */
const restartKey$: Observable<Action> = fromEvent<KeyboardEvent>(
    document,
    "keydown",
).pipe(
    filter((e: KeyboardEvent): boolean => e.code === "KeyR"),
    map((): Action => restart),
);
 
const restartClick$: Observable<Action> = fromEvent<MouseEvent>(
    document,
    "click",
).pipe(
    filter(
        (e: MouseEvent): boolean =>
            e.target instanceof Element &&
            e.target.closest("#gameOver") !== null,
    ),
    map((): Action => restart),
);
 
export const restart$: Observable<Action> = merge(restartKey$, restartClick$);
 
/**
 * Pressing "P" toggles isPaused. A single toggle (rather than
 * separate pause/resume triggers) means the player doesn't need to
 * track which state they're in — the same key always does the
 * right thing next, and togglePause itself decides whether that's
 * a pause or a resume based on current State.
 */
export const togglePause$: Observable<Action> = fromEvent<KeyboardEvent>(
    document,
    "keydown",
).pipe(
    filter((e: KeyboardEvent): boolean => e.code === "KeyP"),
    map((): Action => togglePause),
);
 

/**
 * Reads the new base off a slider's "input" event via event
 * delegation, the same way digitIndexFromEventTarget reads a digit
 * index off a click. Delegating to document (rather than querying
 * and subscribing to the #baseSlider element directly at module
 * load time) means this doesn't depend on that element existing
 * yet — important since this module is also imported directly by
 * tests, where no #baseSlider element exists in the DOM at all.
 */
export const baseFromEventTarget = (target: EventTarget | null): number | null =>
    target instanceof HTMLInputElement && target.id === "baseSlider"
        ? Number(target.value)
        : null;
 
export const baseSlider$: Observable<Action> = fromEvent<Event>(
    document,
    "input",
).pipe(
    map((e: Event): number | null => baseFromEventTarget(e.target)),
    filter((base: number | null): base is number => base !== null),
    map((base: number): Action => setBase(base)),
); 

/**
 * Fires every TICK_RATE_MS. Maps every emission to the SAME tick
 * constant (not a new curried action per emission) — the raw index
 * timer() produces isn't used for anything anymore, since tick
 * itself now derives elapsedTicks by incrementing State internally.
 * This is what makes pausing correct: applying tick has no effect
 * while paused, so no matter how many times this stream silently
 * fires underneath a pause, State's elapsedTicks doesn't move.
 */
export const tick$: Observable<Action> = timer(0, Constants.TICK_RATE_MS).pipe(
    map((): Action => tick),
);
 
 
export const spawn$: Observable<Action> = defer(() =>
    timer(randomSpawnDelayMs()),
).pipe(
    repeat(),
    scan((count: number): number => count + 1, 0),
    map(
        (count: number): Action =>
            spawn(
                randomHexValue(),
                randomXValue(),
                `target-${count}`,
                randomPowerUp(),
            ),
    ),
);
export const action$: Observable<Action> = merge(
    tick$,
    keyFlip$,
    clickFlip$,
    spawn$,
    restart$,
    togglePause$,
    baseSlider$,
);
 
/** The single source of truth: State over time */
export const state$ = (): Observable<State> =>
    action$.pipe(scan(reduceState, initialState));
 