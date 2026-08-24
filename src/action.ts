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

const advanceElapsedTicks =
    (elapsedTicks: number) =>
    (s: State): State => ({ ...s, elapsedTicks });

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
 * Advances the game by one tick. Composed from three small steps
 * via pipe(): stamp the tick count, move every target, then resolve
 * the lowest one if it's crossed the check line.
 */
export const tick = (elapsedTicks: number): Action =>
    unlessGameEnded(
        pipe<State>(
            advanceElapsedTicks(elapsedTicks),
            moveAllTargets,
            resolveLowestTarget,
        ),
    );

/** Flips the bit at `index`, from keyboard or mouse input */
export const flipDigit = (index: number): Action =>
    unlessGameEnded(
        (s: State): State => ({
            ...s,
            digitBank: {
                bits: s.digitBank.bits.map(
                    (b: Bit, i: number): Bit => (i === index ? flipBit(b) : b),
                ),
            },
        }),
    );

/** Adds a new falling target with the given hex value and x position */
export const spawn = (value: number, x: number, id: string): Action =>
    unlessGameEnded(
        (s: State): State => ({
            ...s,
            allCurrentTargetsInPlay: [
                ...s.allCurrentTargetsInPlay,
                { id, value, x, y: 0, spawnTime: s.elapsedTicks },
            ],
        }),
    );

/** The reducer used by scan(): folds a single Action into State */
export const reduceState = (s: State, action: Action): State => action(s);

/**
 * Resets the game entirely: all falling targets, score, digitBank
 * progress, and healthReserve are discarded in favour of a brand
 * new initialState. Deliberately NOT wrapped by unlessGameEnded and
 * ignores the incoming State completely — this is the one action
 * that must work identically whether triggered mid-game or from
 * the game-over screen, so it can't be gated by gameEnd at all.
 */
export const restart: Action = (): State => initialState;