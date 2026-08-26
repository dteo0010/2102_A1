/**
 * action.ts
 * State transition logic. The exported action creators (tick,
 * flipDigit, spawn, restart) each have type `(...) => Action`: a
 * curried function taking event-specific data and returning a pure
 * State -> State transform. Smaller helpers used to build those
 * (fallSpeedAt, moveTarget, resolveLowestTarget, etc.) are also
 * exported so each can be unit tested directly and in isolation,
 * rather than only indirectly through the composed actions.
 * No mutation, no side effects — those live only in view.ts and
 * the subscribe() callback in main.ts.
 */

import type { State, Bit, FallingTargetView, Action } from "./types";
import { initialDigitBank, initialState } from "./types";
import { matchesTarget, pipe } from "./util";

const BASE_FALL_SPEED = 4;
const FALL_SPEED_GROWTH_PER_TICK = 0.03;
const MAX_FALL_SPEED = 14;
const CHECK_LINE_Y = 310;

/**
 * Fall speed grows linearly with elapsedTicks, capped at
 * MAX_FALL_SPEED so the game never becomes literally unplayable.
 * A pure function of elapsedTicks alone — no hidden counters or
 * mutable state — so difficulty is fully derived from State.
 */
export const fallSpeedAt = (elapsedTicks: number): number =>
    Math.min(
        BASE_FALL_SPEED + elapsedTicks * FALL_SPEED_GROWTH_PER_TICK,
        MAX_FALL_SPEED,
    );

export const flipBit = (b: Bit): Bit => (1 - b) as Bit;

/** Curried on speed so the current difficulty can be partially
 *  applied once per tick and reused across every target in play. */
export const moveTarget =
    (speed: number) =>
    (t: FallingTargetView): FallingTargetView => ({
        ...t,
        y: t.y + speed,
    });

export const isPastCheckLine = (t: FallingTargetView): boolean =>
    t.y >= CHECK_LINE_Y;

/**
 * Wraps a State transform so it becomes a no-op once the game has
 * ended. Every action needs this check; centralising it here means
 * the check is written once and reused, rather than repeated in
 * every action body.
 */
export const unlessGameEnded =
    (transform: (s: State) => State): Action =>
    (s: State): State =>
        s.gameEnd ? s : transform(s);
 
/**
 * Wraps a State transform so it becomes a no-op while the game is
 * paused. Only applied to time-driven actions (tick, spawn) — NOT
 * to flipDigit, which deliberately stays usable while paused so a
 * player can still prepare their next answer. Deliberately separate
 * from unlessGameEnded rather than combined into one guard, since
 * the two conditions are independent and actions opt into each one
 * individually depending on what they represent.
 */
export const unlessPaused =
    (transform: (s: State) => State): Action =>
    (s: State): State =>
        s.isPaused ? s : transform(s);
 
/**
 * Increments elapsedTicks by exactly one, using only the current
 * State — never an externally supplied counter. This is what makes
 * pausing correct: elapsedTicks only ever moves forward as a result
 * of an *applied* tick, so however long the game sits paused (and
 * however many times the underlying timer silently fires in the
 * background while paused), difficulty resumes exactly where it
 * left off instead of jumping ahead to match real elapsed time.
 */
const advanceElapsedTicks = (s: State): State => ({
    ...s,
    elapsedTicks: s.elapsedTicks + 1,
});
 
const moveAllTargets = (s: State): State => ({
    ...s,
    allCurrentTargetsInPlay: s.allCurrentTargetsInPlay.map(
        moveTarget(fallSpeedAt(s.elapsedTicks)),
    ),
});
 
/** Decrements healthReserve, ending the game once it hits zero */
export const loseHealth = (s: State): State => {
    const healthReserve = s.healthReserve - 1;
    return { ...s, healthReserve, gameEnd: healthReserve <= 0 };
};
 
/**
 * On a successful match: removes the matched target, increments
 * score, and resets digitBank back to all-zero bits so the player
 * starts the next target with a clean slate rather than having to
 * manually flip bits back down themselves.
 */
export const scoreMatch = (s: State): State => ({
    ...s,
    score: s.score + 1,
    digitBank: initialDigitBank,
});
 
/**
 * Resolves the lowest (front-most) target. Only the lowest target
 * is ever compared — targets behind it are ignored, per spec.
 *
 * The match check runs every tick, regardless of the target's
 * position, so a correct digitBank destroys the target as soon as
 * it's set — not only once the target reaches the check line. A
 * miss is only registered once the target actually crosses the
 * check line without having been matched.
 */
export const resolveLowestTarget = (s: State): State => {
    const [lowest, ...rest] = s.allCurrentTargetsInPlay;
    if (lowest === undefined) return s;
 
    if (matchesTarget(s.digitBank, lowest)) {
        return scoreMatch({ ...s, allCurrentTargetsInPlay: rest });
    }
 
    return isPastCheckLine(lowest)
        ? loseHealth({ ...s, allCurrentTargetsInPlay: rest })
        : s;
};
 
/**
 * Advances the game by one tick. Composed via pipe(): move every
 * target using the *current* elapsedTicks-derived speed, THEN
 * increment elapsedTicks for next time, THEN resolve the lowest
 * target if it's crossed the check line. Guarded by both
 * unlessGameEnded and unlessPaused — a tick has no effect at all
 * once the game has ended or while it's paused. No longer takes an
 * external elapsedTicks parameter: applying the same tick constant
 * repeatedly is what advances the game, which is exactly what makes
 * pausing (simply not applying it) correct without any special-case
 * handling elsewhere.
 */
export const tick: Action = unlessGameEnded(
    unlessPaused(
        pipe<State>(moveAllTargets, advanceElapsedTicks, resolveLowestTarget),
    ),
);
 
export const flipDigit = (index: number): Action =>
    unlessGameEnded(
        unlessPaused(
            (s: State): State => ({
                ...s,
                digitBank: {
                    bits: s.digitBank.bits.map(
                        (b: Bit, i: number): Bit =>
                            i === index ? flipBit(b) : b,
                    ),
                },
            }),
        ),
    );
 
/** Adds a new falling target with the given hex value and x position.
 *  Guarded by unlessPaused as well as unlessGameEnded — no new
 *  targets should appear while the game is paused. */
export const spawn = (value: number, x: number, id: string): Action =>
    unlessGameEnded(
        unlessPaused(
            (s: State): State => ({
                ...s,
                allCurrentTargetsInPlay: [
                    ...s.allCurrentTargetsInPlay,
                    { id, value, x, y: 0, spawnTime: s.elapsedTicks },
                ],
            }),
        ),
    );
 
/** The reducer used by scan(): folds a single Action into State */
export const reduceState = (s: State, action: Action): State => action(s);
 
/**
 * Flips isPaused. Guarded by unlessGameEnded (pausing after the
 * game has already ended is meaningless) but deliberately NOT by
 * unlessPaused itself — that would make it impossible to ever
 * resume, since resuming is itself a pause-state transition.
 */
export const togglePause: Action = unlessGameEnded(
    (s: State): State => ({ ...s, isPaused: !s.isPaused }),
);
 
/**
 * Resets the game entirely: all falling targets, score, digitBank
 * progress, and healthReserve are discarded in favour of a brand
 * new initialState. Deliberately NOT wrapped by unlessGameEnded and
 * ignores the incoming State completely — this is the one action
 * that must work identically whether triggered mid-game or from
 * the game-over screen, so it can't be gated by gameEnd at all.
 */
export const restart: Action = (): State => initialState;
 