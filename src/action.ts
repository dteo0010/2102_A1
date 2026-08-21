/**
 * actions.ts
 * Every export has type `(...) => Action`: a curried function that
 * takes event-specific data and returns a pure State -> State
 * transform. No mutation, no side effects — those live only in
 * view.ts and the subscribe() callback in main.ts.
 */

import type { State, Bit, FallingTargetView, Action } from "./types";
import { matchesTarget, pipe } from "./util";

const FALL_SPEED = 4;
const CHECK_LINE_Y = 340;

const flipBit = (b: Bit): Bit => (1 - b) as Bit;

const moveTarget = (t: FallingTargetView): FallingTargetView => ({
    ...t,
    y: t.y + FALL_SPEED,
});

const isPastCheckLine = (t: FallingTargetView): boolean =>
    t.y >= CHECK_LINE_Y;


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
    allCurrentTargetsInPlay: s.allCurrentTargetsInPlay.map(moveTarget),
});

/** Decrements healthReserve, ending the game once it hits zero */
const loseHealth = (s: State): State => {
    const healthReserve = s.healthReserve - 1;
    return { ...s, healthReserve, gameEnd: healthReserve <= 0 };
};

/**
 * Resolves the lowest (front-most) target against the check line
 * if it has arrived. Only the lowest target is ever compared —
 * targets behind it are ignored, per spec.
 */
const resolveLowestTarget = (s: State): State => {
    const [lowest, ...rest] = s.allCurrentTargetsInPlay;
    if (lowest === undefined || !isPastCheckLine(lowest)) return s;

    return matchesTarget(s.digitBank, lowest)
        ? { ...s, score: s.score + 1, allCurrentTargetsInPlay: rest }
        : { ...s, gameEnd: true };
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
/** Adds a new falling target with the given hex value */
export const spawn = (value: number, id: string): Action =>
    unlessGameEnded(
        (s: State): State => ({
            ...s,
            allCurrentTargetsInPlay: [
                ...s.allCurrentTargetsInPlay,
                { id, value, y: 0, spawnTime: s.elapsedTicks },
            ],
        }),
    );

/** The reducer used by scan(): folds a single Action into State */
export const reduceState = (s: State, action: Action): State => action(s);