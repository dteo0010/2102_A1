/**
 * actions.ts
 * Every export has type `(...) => Action`: a curried function that
 * takes event-specific data and returns a pure State -> State
 * transform. No mutation, no side effects — those live only in
 * view.ts and the subscribe() callback in main.ts.
 */

import type { State, Bit, FallingTargetView, Action } from "./types";
import { initialDigitBank, initialState } from "./types";
import { matchesTarget, pipe } from "./util";

const FALL_SPEED = 4;
const CHECK_LINE_Y = 310;
const FALL_SPEED_GROWTH_PER_TICK = 0.03;
const MAX_FALL_SPEED = 14;

/**
 * Fall speed grows linearly with elapsedTicks, capped at
 * MAX_FALL_SPEED so the game never becomes literally unplayable.
 * A pure function of elapsedTicks alone — no hidden counters or
 * mutable state — so difficulty is fully derived from State.
 */
const fallSpeedAt = (elapsedTicks: number): number =>
    Math.min(
        FALL_SPEED + elapsedTicks * FALL_SPEED_GROWTH_PER_TICK,
        MAX_FALL_SPEED,
    );

const flipBit = (b: Bit): Bit => (1 - b) as Bit;

const moveTarget =
    (speed: number) =>
    (t: FallingTargetView): FallingTargetView => ({
        ...t,
        y: t.y + speed,
    });

const isPastCheckLine = (t: FallingTargetView): boolean => t.y >= CHECK_LINE_Y;

/**
 * Wraps a State transform so it becomes a no-op once the game has
 * ended. Every action needs this check; centralising it here means
 * the check is written once and reused, rather than repeated in
 * every action body.
 */
const unlessGameEnded =
    (transform: (s: State) => State): Action =>
    (s: State): State =>
        s.gameEnd ? s : transform(s);

const advanceElapsedTicks =
    (elapsedTicks: number) =>
    (s: State): State => ({ ...s, elapsedTicks });

const moveAllTargets = (s: State): State => ({
    ...s,
    allCurrentTargetsInPlay: s.allCurrentTargetsInPlay.map(
        moveTarget(s.elapsedTicks),
    ),
});

/** Decrements healthReserve, ending the game once it hits zero */
const loseHealth = (s: State): State => {
    const healthReserve = s.healthReserve - 1;
    return { ...s, healthReserve, gameEnd: healthReserve <= 0 };
};

/**
 * On a successful match: removes the matched target, increments
 * score, and resets digitBank back to all-zero bits so the player
 * starts the next target with a clean slate rather than having to
 * manually flip bits back down themselves.
 */
const scoreMatch = (s: State): State => ({
    ...s,
    score: s.score + 1,
    digitBank: initialDigitBank,
});

/**
 * Resolves the lowest (front-most) target against the check line
 * if it has arrived. Only the lowest target is ever compared —
 * targets behind it are ignored, per spec.
 */
const resolveLowestTarget = (s: State): State => {
    const [lowest, ...rest] = s.allCurrentTargetsInPlay;
    if (lowest === undefined) return s;

    if (matchesTarget(s.digitBank, lowest)) {
        return scoreMatch({ ...s, allCurrentTargetsInPlay: rest });
    }

    return isPastCheckLine(lowest)
        ? loseHealth({ ...s, allCurrentTargetsInPlay: rest })
        : s;
};

/** Advances the game by one tick: moves targets, resolves the lowest */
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

/** Adds a new falling target with the given hex value */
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
