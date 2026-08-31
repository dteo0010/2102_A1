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

import type { State, Bit, FallingTargetView, Action, PowerUpType} from "./types";
import { initialDigitBank, initialState } from "./types";
import { matchesTarget, pipe } from "./util";

const BASE_FALL_SPEED = 4;
const FALL_SPEED_GROWTH_PER_TICK = 0.03;
const MAX_FALL_SPEED = 14;
const CHECK_LINE_Y = 310;

// Power-up tuning: how long an effect lasts, and how much slowFall
// reduces speed by. Both expressed in the same units the rest of
// the game already uses (ticks, and a plain speed multiplier).
const POWERUP_DURATION_TICKS = 10; // 10 ticks * 500ms = 5 seconds
const SLOW_FALL_MULTIPLIER = 0.5;
const DOUBLE_SCORE_MULTIPLIER = 2;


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
 * True if a power-up of the given type is currently in effect —
 * i.e. present in activePowerUps and not yet past its expiry tick.
 * A pure query over State alone; nothing outside State (no wall
 * clock, no external counter) determines whether an effect is live.
 */
export const isPowerUpActive = (s: State, type: PowerUpType): boolean =>
    s.activePowerUps.some(
        p => p.type === type && p.expiresAtTick > s.elapsedTicks,
    );
 
/**
 * Adds a new active power-up, timed to expire POWERUP_DURATION_TICKS
 * from now. Note this always appends a fresh entry rather than
 * refreshing an existing one of the same type — picking up two
 * slowFall targets in a row currently produces two independently-
 * expiring entries, which is harmless (isPowerUpActive only needs
 * one to still be live) but worth knowing if extending this further.
 */
export const activatePowerUp = (s: State, type: PowerUpType): State => ({
    ...s,
    activePowerUps: [
        ...s.activePowerUps,
        { type, expiresAtTick: s.elapsedTicks + POWERUP_DURATION_TICKS },
    ],
});
 
/**
 * Removes any power-ups whose expiry has passed, using the State's
 * own elapsedTicks — called once per tick, right after
 * advanceElapsedTicks, so effects decay in lockstep with the same
 * counter that drives the difficulty ramp. Because this depends
 * only on elapsedTicks (which itself only advances when an
 * unpaused tick is actually applied — see unlessPaused), a paused
 * game freezes power-up durations for free, with no extra logic.
 */
export const decayPowerUps = (s: State): State => ({
    ...s,
    activePowerUps: s.activePowerUps.filter(
        p => p.expiresAtTick > s.elapsedTicks,
    ),
});
 
/**
 * Applies the slowFall multiplier to a base speed when active,
 * otherwise returns it unchanged. Kept separate from fallSpeedAt
 * deliberately: fallSpeedAt stays a pure function of elapsedTicks
 * alone (the underlying difficulty ramp), while this composes a
 * second, independent concern on top of it — two small functions
 * combined, rather than one function doing two jobs.
 */
export const applySlowFallMultiplier = (baseSpeed: number, active: boolean): number =>
    active ? baseSpeed * SLOW_FALL_MULTIPLIER : baseSpeed;
 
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
 
const moveAllTargets = (s: State): State => {
    const speed = applySlowFallMultiplier(
        fallSpeedAt(s.elapsedTicks),
        isPowerUpActive(s, "slowFall"),
    );
    return {
        ...s,
        allCurrentTargetsInPlay: s.allCurrentTargetsInPlay.map(
            moveTarget(speed),
        ),
    };
};
 
/** Decrements healthReserve, ending the game once it hits zero */
export const loseHealth = (s: State): State => {
    const healthReserve = s.healthReserve - 1;
    return { ...s, healthReserve, gameEnd: healthReserve <= 0 };
};
 
/**
 * On a successful match: removes the matched target, awards score
 * (doubled while doubleScore is active), and resets digitBank back
 * to all-zero bits so the player starts the next target with a
 * clean slate rather than having to manually flip bits back down.
 */
export const scoreMatch = (s: State): State => {
    const gained = isPowerUpActive(s, "doubleScore")
        ? DOUBLE_SCORE_MULTIPLIER
        : 1;
    return { ...s, score: s.score + gained, digitBank: initialDigitBank };
};
 
/**
 * Resolves the lowest (front-most) target. Only the lowest target
 * is ever compared — targets behind it are ignored, per spec.
 *
 * The match check runs every tick, regardless of the target's
 * position, so a correct digitBank destroys the target as soon as
 * it's set — not only once the target reaches the check line. A
 * miss is only registered once the target actually crosses the
 * check line without having been matched. A matched target that
 * carries a power-up activates it in addition to scoring normally.
 */
export const resolveLowestTarget = (s: State): State => {
    const [lowest, ...rest] = s.allCurrentTargetsInPlay;
    if (lowest === undefined) return s;
 
    if (matchesTarget(s.digitBank, lowest)) {
        const scored = scoreMatch({ ...s, allCurrentTargetsInPlay: rest });
        return lowest.powerUp === null
            ? scored
            : activatePowerUp(scored, lowest.powerUp);
    }
 
    return isPastCheckLine(lowest)
        ? loseHealth({ ...s, allCurrentTargetsInPlay: rest })
        : s;
};
 
/**
 * Advances the game by one tick. Composed via pipe(): move every
 * target using the *current* elapsedTicks/power-up-derived speed,
 * THEN increment elapsedTicks for next time, THEN let any expired
 * power-ups lapse, THEN resolve the lowest target if it's crossed
 * the check line. Guarded by both unlessGameEnded and unlessPaused
 * — a tick has no effect at all once the game has ended or while
 * it's paused, which is also what makes power-up durations correctly
 * freeze during a pause: decayPowerUps only ever runs as part of an
 * applied tick.
 */
export const tick: Action = unlessGameEnded(
    unlessPaused(
        pipe<State>(
            moveAllTargets,
            advanceElapsedTicks,
            decayPowerUps,
            resolveLowestTarget,
        ),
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
 
/**
 * Adds a new falling target with the given hex value and x position,
 * optionally carrying a power-up to grant on a successful match.
 * powerUp defaults to null (an ordinary target) so every existing
 * call site that only ever passed (value, x, id) keeps compiling
 * unchanged. Guarded by unlessPaused as well as unlessGameEnded —
 * no new targets should appear while the game is paused.
 */
export const spawn = (
    value: number,
    x: number,
    id: string,
    powerUp: PowerUpType | null = null,
): Action =>
    unlessGameEnded(
        unlessPaused(
            (s: State): State => ({
                ...s,
                allCurrentTargetsInPlay: [
                    ...s.allCurrentTargetsInPlay,
                    { id, value, x, y: 0, spawnTime: s.elapsedTicks, powerUp },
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
 

const MIN_BASE = 2;
const MAX_BASE = 16;
 
/** Clamps a candidate base into [MIN_BASE, MAX_BASE] — guards
 *  against a stray or out-of-range slider value producing a
 *  nonsensical base (e.g. base 0 or 1, which toString() rejects). */
export const clampBase = (base: number): number =>
    Math.min(MAX_BASE, Math.max(MIN_BASE, base));
 
/**
 * Changes the base numbers are displayed in (e.g. hex, octal,
 * binary). Deliberately NOT wrapped by unlessPaused — a player may
 * want to explore different bases while paused to plan their next
 * move, and doing so has no effect on gameplay: matchesTarget (see
 * util.ts) compares the underlying binary value directly, so the
 * currently selected display base never changes whether a match is
 * correct. Still gated by unlessGameEnded, since changing display
 * preferences on a finished game serves no purpose.
 */
export const setBase = (base: number): Action =>
    unlessGameEnded((s: State): State => ({ ...s, numberBase: clampBase(base) }));
 

/**
 * Resets the game entirely: all falling targets, score, digitBank
 * progress, and healthReserve are discarded in favour of a brand
 * new initialState. Deliberately NOT wrapped by unlessGameEnded and
 * ignores the incoming State completely — this is the one action
 * that must work identically whether triggered mid-game or from
 * the game-over screen, so it can't be gated by gameEnd at all.
 */
export const restart: Action = (): State => initialState;
 