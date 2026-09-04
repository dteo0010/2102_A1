/**
 * action.test.ts
 * Tests the pure game logic in isolation from RxJS and the DOM.
 * Since every function in action.ts is a pure State -> State (or
 * smaller) transform, each can be tested directly by constructing
 * an input State, applying the function, and asserting on the
 * output — no mocking, no async, no rendering required.
 */

import { describe, expect, it } from "vitest";
import type { State, DigitBank, FallingTargetView, PowerUpType } from "../src/types";
import { initialState, initialDigitBank } from "../src/types";
import {
    tick,
    flipDigit,
    spawn,
    restart,
    togglePause,
    reduceState,
    fallSpeedAt,
    flipBit,
    moveTarget,
    isPastCheckLine,
    unlessGameEnded,
    unlessPaused,
    loseHealth,
    scoreMatch,
    resolveLowestTarget,
    isPowerUpActive,
    activatePowerUp,
    decayPowerUps,
    applySlowFallMultiplier,
} from "../src/action";
import { digitBankToHex, matchesTarget } from "../src/util";

/** Builds a DigitBank from a hex byte (0x00–0xFF), for readable test setup */
const digitBankFromHex = (hex: number): DigitBank => ({
    bits: Array.from({ length: 8 }, (_, i) =>
        ((hex >> (7 - i)) & 1) as 0 | 1,
    ),
});
const makeTarget = (
    overrides: Partial<FallingTargetView> = {},
): FallingTargetView => ({
    id: "t1",
    value: 0x4b,
    x: 100,
    y: 0,
    spawnTime: 0,
    powerUp: null,
    ...overrides,
});
/** Builds a State with sensible defaults, overridable per test */
const makeState = (overrides: Partial<State> = {}): State => ({
    ...initialState,
    ...overrides,
});

describe("digitBankToHex / matchesTarget (base-16 conversion)", () => {
    it("converts an all-zero DigitBank to '00'", () => {
        expect(digitBankToHex(initialDigitBank)).toBe("00");
    });

    it("converts an all-one DigitBank to 'FF'", () => {
        const allOnes: DigitBank = { bits: Array(8).fill(1) };
        expect(digitBankToHex(allOnes)).toBe("FF");
    });

    it("converts a mixed bit pattern to the correct hex string", () => {
        // 0100 1011 = 0x4B
        const bank: DigitBank = { bits: [0, 1, 0, 0, 1, 0, 1, 1] };
        expect(digitBankToHex(bank)).toBe("4B");
    });

    it("round-trips every value 0x00–0xFF through digitBankFromHex/digitBankToHex", () => {
        for (let hex = 0; hex <= 0xff; hex++) {
            const bank = digitBankFromHex(hex);
            const expected = hex.toString(16).toUpperCase().padStart(2, "0");
            expect(digitBankToHex(bank)).toBe(expected);
        }
    });

    it("matchesTarget is true only when the hex values are equal", () => {
        const target = makeTarget({ value: 0xa3 });
        expect(matchesTarget(digitBankFromHex(0xa3), target)).toBe(true);
        expect(matchesTarget(digitBankFromHex(0xa2), target)).toBe(false);
        expect(matchesTarget(initialDigitBank, target)).toBe(false);
    });
});

describe("flipBit", () => {
    it("flips 0 to 1 and 1 to 0", () => {
        expect(flipBit(0)).toBe(1);
        expect(flipBit(1)).toBe(0);
    });
});

describe("flipDigit action", () => {
    it("flips only the targeted bit, leaving all others unchanged", () => {
        const result = flipDigit(3)(initialState);
        expect(result.digitBank.bits).toEqual([0, 0, 0, 1, 0, 0, 0, 0]);
    });

    it("flipping the same bit twice returns it to its original value", () => {
        const once = flipDigit(5)(initialState);
        const twice = flipDigit(5)(once);
        expect(twice.digitBank).toEqual(initialState.digitBank);
    });

    it("does nothing once the game has ended", () => {
        const ended = makeState({ gameEnd: true });
        const result = flipDigit(0)(ended);
        expect(result).toBe(ended); // unchanged reference: true no-op
    });

    it("does not mutate other State fields", () => {
        const before = makeState({ score: 7, healthReserve: 2 });
        const after = flipDigit(0)(before);
        expect(after.score).toBe(7);
        expect(after.healthReserve).toBe(2);
    });

    it("still works while paused — deliberately not guarded by unlessPaused, so the player can prepare their answer during a pause", () => {
        const paused = makeState({ isPaused: true });
        const result = flipDigit(2)(paused);
        expect(result.digitBank.bits[2]).toBe(1);
    });
});

describe("spawn action", () => {
    it("appends a new target with the given value, x, and id", () => {
        const result = spawn(0x1f, 250, "target-1")(initialState);
        expect(result.allCurrentTargetsInPlay).toHaveLength(1);
        expect(result.allCurrentTargetsInPlay[0]).toMatchObject({
            id: "target-1",
            value: 0x1f,
            x: 250,
            y: 0,
        });
    });

    it("stamps spawnTime from the state's current elapsedTicks", () => {
        const s = makeState({ elapsedTicks: 42 });
        const result = spawn(0x00, 0, "t")(s);
        expect(result.allCurrentTargetsInPlay[0].spawnTime).toBe(42);
    });

    it("appends to the end, preserving existing targets and their order", () => {
        const existing = makeTarget({ id: "existing" });
        const s = makeState({ allCurrentTargetsInPlay: [existing] });
        const result = spawn(0x00, 0, "new")(s);
        expect(result.allCurrentTargetsInPlay.map(t => t.id)).toEqual([
            "existing",
            "new",
        ]);
    });

    it("does nothing once the game has ended", () => {
        const ended = makeState({ gameEnd: true });
        const result = spawn(0x00, 0, "t")(ended);
        expect(result).toBe(ended);
    });

    it("does nothing while the game is paused", () => {
        const paused = makeState({ isPaused: true });
        const result = spawn(0x00, 0, "t")(paused);
        expect(result).toBe(paused);
    });
});

describe("unlessGameEnded", () => {
    const addOne = (s: State): State => ({ ...s, score: s.score + 1 });

    it("applies the transform when the game has not ended", () => {
        const result = unlessGameEnded(addOne)(makeState({ score: 0 }));
        expect(result.score).toBe(1);
    });

    it("is a no-op once the game has ended", () => {
        const ended = makeState({ gameEnd: true, score: 0 });
        const result = unlessGameEnded(addOne)(ended);
        expect(result).toBe(ended);
    });
});

describe("unlessPaused", () => {
    const addOne = (s: State): State => ({ ...s, score: s.score + 1 });

    it("applies the transform when the game is not paused", () => {
        const result = unlessPaused(addOne)(makeState({ score: 0 }));
        expect(result.score).toBe(1);
    });

    it("is a no-op while the game is paused", () => {
        const paused = makeState({ isPaused: true, score: 0 });
        const result = unlessPaused(addOne)(paused);
        expect(result).toBe(paused);
    });
});

describe("togglePause action", () => {
    it("pauses the game when it is not currently paused", () => {
        const result = togglePause(makeState({ isPaused: false }));
        expect(result.isPaused).toBe(true);
    });

    it("resumes the game when it is currently paused", () => {
        const result = togglePause(makeState({ isPaused: true }));
        expect(result.isPaused).toBe(false);
    });

    it("toggling twice returns isPaused to its original value", () => {
        const once = togglePause(initialState);
        const twice = togglePause(once);
        expect(twice.isPaused).toBe(initialState.isPaused);
    });

    it("does not affect any other State field", () => {
        const before = makeState({ score: 5, elapsedTicks: 10 });
        const after = togglePause(before);
        expect(after.score).toBe(5);
        expect(after.elapsedTicks).toBe(10);
    });

    it("does nothing once the game has ended (pausing a finished game is meaningless)", () => {
        const ended = makeState({ gameEnd: true, isPaused: false });
        const result = togglePause(ended);
        expect(result).toBe(ended);
    });

    it("still works while the game is already paused — otherwise the game could never be resumed", () => {
        const paused = makeState({ isPaused: true });
        const result = togglePause(paused);
        expect(result.isPaused).toBe(false);
    });
});

describe("moveTarget / isPastCheckLine (falling motion)", () => {
    it("moves a target down by exactly the given speed", () => {
        const t = makeTarget({ y: 100 });
        expect(moveTarget(4)(t).y).toBe(104);
    });

    it("leaves every other field unchanged", () => {
        const t = makeTarget({ y: 100, value: 0x99, x: 42 });
        const moved = moveTarget(4)(t);
        expect(moved.value).toBe(0x99);
        expect(moved.x).toBe(42);
        expect(moved.id).toBe(t.id);
    });

    it("isPastCheckLine is false below the line and true at/beyond it", () => {
        expect(isPastCheckLine(makeTarget({ y: 0 }))).toBe(false);
        expect(isPastCheckLine(makeTarget({ y: 309 }))).toBe(false);
        expect(isPastCheckLine(makeTarget({ y: 310 }))).toBe(true);
        expect(isPastCheckLine(makeTarget({ y: 500 }))).toBe(true);
    });
});

describe("fallSpeedAt (difficulty ramp)", () => {
    it("starts at the base speed when elapsedTicks is 0", () => {
        expect(fallSpeedAt(0)).toBe(4);
    });

    it("increases as elapsedTicks grows", () => {
        expect(fallSpeedAt(100)).toBeGreaterThan(fallSpeedAt(0));
        expect(fallSpeedAt(200)).toBeGreaterThan(fallSpeedAt(100));
    });

    it("never exceeds the maximum fall speed, however large elapsedTicks gets", () => {
        expect(fallSpeedAt(10_000)).toBe(14);
        expect(fallSpeedAt(1_000_000)).toBe(14);
    });
});

describe("loseHealth", () => {
    it("decrements healthReserve by exactly one", () => {
        const s = makeState({ healthReserve: 3 });
        expect(loseHealth(s).healthReserve).toBe(2);
    });

    it("does not end the game while healthReserve remains above zero", () => {
        const s = makeState({ healthReserve: 3 });
        expect(loseHealth(s).gameEnd).toBe(false);
    });

    it("ends the game exactly when healthReserve reaches zero", () => {
        const s = makeState({ healthReserve: 1 });
        const result = loseHealth(s);
        expect(result.healthReserve).toBe(0);
        expect(result.gameEnd).toBe(true);
    });
});

describe("scoreMatch", () => {
    it("increments score by exactly one", () => {
        const s = makeState({ score: 5 });
        expect(scoreMatch(s).score).toBe(6);
    });

    it("resets digitBank to all zero bits", () => {
        const flipped = flipDigit(2)(flipDigit(6)(initialState));
        const result = scoreMatch(flipped);
        expect(result.digitBank).toEqual(initialDigitBank);
    });
});

describe("resolveLowestTarget", () => {
    it("does nothing when there are no targets in play", () => {
        expect(resolveLowestTarget(initialState)).toBe(initialState);
    });

    it("removes, scores, and resets digitBank on a match — even before the check line", () => {
        const target = makeTarget({ id: "match-me", value: 0x4b, y: 5 });
        const s = makeState({
            digitBank: digitBankFromHex(0x4b),
            allCurrentTargetsInPlay: [target],
            score: 0,
        });
        const result = resolveLowestTarget(s);
        expect(result.allCurrentTargetsInPlay).toHaveLength(0);
        expect(result.score).toBe(1);
        expect(result.digitBank).toEqual(initialDigitBank);
    });

    it("only ever compares the lowest (first) target, ignoring the rest", () => {
        const lowest = makeTarget({ id: "lowest", value: 0x11, y: 5 });
        const behind = makeTarget({ id: "behind", value: 0x22, y: 5 });
        const s = makeState({
            digitBank: digitBankFromHex(0x22), // matches "behind", not "lowest"
            allCurrentTargetsInPlay: [lowest, behind],
        });
        const result = resolveLowestTarget(s);
        // No match against the lowest target, and it hasn't crossed the
        // check line yet, so nothing should have been resolved at all.
        expect(result).toBe(s);
    });

    it("leaves an unmatched target alone if it hasn't reached the check line", () => {
        const target = makeTarget({ value: 0x4b, y: 5 });
        const s = makeState({
            digitBank: initialDigitBank, // does not match 0x4b
            allCurrentTargetsInPlay: [target],
        });
        expect(resolveLowestTarget(s)).toBe(s);
    });

    it("removes the target and decrements health on a miss at the check line", () => {
        const target = makeTarget({ value: 0x4b, y: 320 }); // past CHECK_LINE_Y
        const s = makeState({
            digitBank: initialDigitBank, // wrong answer
            allCurrentTargetsInPlay: [target],
            healthReserve: 3,
        });
        const result = resolveLowestTarget(s);
        expect(result.allCurrentTargetsInPlay).toHaveLength(0);
        expect(result.healthReserve).toBe(2);
        expect(result.gameEnd).toBe(false);
    });

    it("ends the game when a miss at the check line brings healthReserve to zero", () => {
        const target = makeTarget({ value: 0x4b, y: 320 });
        const s = makeState({
            digitBank: initialDigitBank,
            allCurrentTargetsInPlay: [target],
            healthReserve: 1,
        });
        const result = resolveLowestTarget(s);
        expect(result.healthReserve).toBe(0);
        expect(result.gameEnd).toBe(true);
    });

      it("grants the target's power-up in addition to scoring, on a match", () => {
        const target = makeTarget({
            value: 0x4b,
            y: 5,
            powerUp: "slowFall",
        });
        const s = makeState({
            digitBank: digitBankFromHex(0x4b),
            allCurrentTargetsInPlay: [target],
            elapsedTicks: 0,
        });
        const result = resolveLowestTarget(s);
        expect(result.score).toBe(1);
        expect(result.activePowerUps).toHaveLength(1);
        expect(result.activePowerUps[0].type).toBe("slowFall");
    });
 
    it("grants no power-up when matching an ordinary target", () => {
        const target = makeTarget({ value: 0x4b, y: 5, powerUp: null });
        const s = makeState({
            digitBank: digitBankFromHex(0x4b),
            allCurrentTargetsInPlay: [target],
        });
        const result = resolveLowestTarget(s);
        expect(result.activePowerUps).toHaveLength(0);
    });
 
    it("does not grant a power-up on a miss, even if the missed target carried one", () => {
        const target = makeTarget({
            value: 0x4b,
            y: 320,
            powerUp: "doubleScore",
        });
        const s = makeState({
            digitBank: initialDigitBank, // wrong answer
            allCurrentTargetsInPlay: [target],
        });
        const result = resolveLowestTarget(s);
        expect(result.activePowerUps).toHaveLength(0);
    });

});

describe("tick action (integration of movement + resolution)", () => {
    it("advances elapsedTicks by exactly one per call", () => {
        expect(tick(initialState).elapsedTicks).toBe(1);
        const s = makeState({ elapsedTicks: 10 });
        expect(tick(s).elapsedTicks).toBe(11);
    });

    it("moves every in-play target down using the speed for the tick just applied", () => {
        // moveAllTargets runs BEFORE advanceElapsedTicks in tick's pipe,
        // so movement this call uses fallSpeedAt(elapsedTicks) as it was
        // going IN — fallSpeedAt(0) === 4 here, then elapsedTicks -> 1.
        const s = makeState({
            elapsedTicks: 0,
            allCurrentTargetsInPlay: [makeTarget({ y: 0 })],
        });
        const result = tick(s);
        expect(result.allCurrentTargetsInPlay[0].y).toBe(4);
        expect(result.elapsedTicks).toBe(1);
    });

    it("moves every target, but only ever resolves the lowest — even if a later target's value would also match", () => {
        const lowest = makeTarget({ id: "lowest", value: 0x11, y: 0 });
        const behind = makeTarget({ id: "behind", value: 0x22, y: 0 });
        const s = makeState({
            elapsedTicks: 0,
            digitBank: digitBankFromHex(0x22), // matches "behind", not "lowest"
            allCurrentTargetsInPlay: [lowest, behind],
        });
        const result = tick(s);
        // Neither resolved (lowest doesn't match and hasn't hit the line),
        // but both should still have physically moved down this tick.
        expect(result.allCurrentTargetsInPlay).toHaveLength(2);
        expect(result.allCurrentTargetsInPlay[0]).toMatchObject({
            id: "lowest",
            y: 4,
        });
        expect(result.allCurrentTargetsInPlay[1]).toMatchObject({
            id: "behind",
            y: 4,
        });
    });

    it("resolves a target that only crosses the check line as a result of this tick's movement", () => {
        // y=308 is below CHECK_LINE_Y (310) before moving, but
        // fallSpeedAt(0) === 4 pushes it to 312 — past the line —
        // within this same tick. Resolution must not require a
        // separate subsequent tick to notice this.
        const target = makeTarget({ value: 0x99, y: 308 });
        const s = makeState({
            elapsedTicks: 0,
            digitBank: initialDigitBank, // wrong answer
            allCurrentTargetsInPlay: [target],
            healthReserve: 3,
        });
        const result = tick(s);
        expect(result.allCurrentTargetsInPlay).toHaveLength(0);
        expect(result.healthReserve).toBe(2);
    });

    it("leaves digitBank untouched when the tick resolves nothing", () => {
        const bank = digitBankFromHex(0x33);
        const s = makeState({
            digitBank: bank,
            allCurrentTargetsInPlay: [makeTarget({ value: 0x44, y: 0 })],
        });
        const result = tick(s);
        expect(result.digitBank).toEqual(bank);
    });

    it("accumulates target position correctly across several real successive ticks", () => {
        let s = makeState({ allCurrentTargetsInPlay: [makeTarget({ y: 0 })] });
        const numTicks = 5;
        let expectedY = 0;
        for (let i = 0; i < numTicks; i++) {
            // Movement each call uses elapsedTicks as it stands BEFORE
            // this call's own increment — the same sequence of speeds
            // (fallSpeedAt(0), fallSpeedAt(1), ...) as before, just now
            // driven by tick's own internal counter instead of a
            // parameter supplied from outside.
            expectedY += fallSpeedAt(s.elapsedTicks);
            s = tick(s);
        }
        expect(s.allCurrentTargetsInPlay[0].y).toBeCloseTo(expectedY);
        expect(s.elapsedTicks).toBe(numTicks);
    });

    it("simply advances elapsedTicks by one and does nothing else when no targets are in play", () => {
        const result = tick(initialState);
        expect(result.elapsedTicks).toBe(1);
        expect(result.allCurrentTargetsInPlay).toHaveLength(0);
        expect(result.digitBank).toEqual(initialDigitBank);
        expect(result.score).toBe(0);
        expect(result.healthReserve).toBe(3);
    });

    it("destroys a target the moment digitBank matches it, before the check line", () => {
        const s = makeState({
            digitBank: digitBankFromHex(0x77),
            allCurrentTargetsInPlay: [makeTarget({ value: 0x77, y: 0 })],
        });
        const result = tick(s);
        expect(result.allCurrentTargetsInPlay).toHaveLength(0);
        expect(result.score).toBe(1);
    });

    it("simulates a full miss-out: three misses in a row end the game", () => {
        const missAtCheckLine = (s: State): State =>
            tick({
                ...s,
                allCurrentTargetsInPlay: [
                    makeTarget({ value: 0x99, y: 320, id: `t-${s.score}` }),
                ],
            });

        const afterOne = missAtCheckLine(initialState);
        expect(afterOne.healthReserve).toBe(2);
        expect(afterOne.gameEnd).toBe(false);

        const afterTwo = missAtCheckLine(afterOne);
        expect(afterTwo.healthReserve).toBe(1);
        expect(afterTwo.gameEnd).toBe(false);

        const afterThree = missAtCheckLine(afterTwo);
        expect(afterThree.healthReserve).toBe(0);
        expect(afterThree.gameEnd).toBe(true);
    });

    it("does nothing at all once the game has ended", () => {
        const ended = makeState({
            gameEnd: true,
            allCurrentTargetsInPlay: [makeTarget({ y: 0 })],
        });
        const result = tick(ended);
        expect(result).toBe(ended);
    });

    it("does nothing at all while the game is paused", () => {
        const paused = makeState({
            isPaused: true,
            elapsedTicks: 5,
            allCurrentTargetsInPlay: [makeTarget({ y: 100 })],
        });
        const result = tick(paused);
        expect(result).toBe(paused);
    });
});

describe("restart action", () => {
    it("returns a fresh initialState with no targets in play", () => {
        const messyState = makeState({
            score: 99,
            healthReserve: 0,
            gameEnd: true,
            digitBank: digitBankFromHex(0xff),
            allCurrentTargetsInPlay: [makeTarget(), makeTarget({ id: "t2" })],
            elapsedTicks: 500,
        });
        expect(restart(messyState)).toEqual(initialState);
    });

    it("clears all previously spawned targets specifically", () => {
        const withTargets = makeState({
            allCurrentTargetsInPlay: [makeTarget(), makeTarget({ id: "t2" })],
        });
        expect(restart(withTargets).allCurrentTargetsInPlay).toHaveLength(0);
    });

    it("works even though the game has already ended (not gated by unlessGameEnded)", () => {
        const ended = makeState({ gameEnd: true, score: 10 });
        const result = restart(ended);
        expect(result.gameEnd).toBe(false);
        expect(result.score).toBe(0);
    });
});

describe("reduceState", () => {
    it("applies a single action to state, matching direct application", () => {
        const action = flipDigit(0);
        expect(reduceState(initialState, action)).toEqual(action(initialState));
    });

    it("folds a sequence of actions the same way Array.reduce would", () => {
        const actions = [flipDigit(0), flipDigit(1), spawn(0x10, 0, "t1")];
        const result = actions.reduce(reduceState, initialState);
        expect(result.digitBank.bits[0]).toBe(1);
        expect(result.digitBank.bits[1]).toBe(1);
        expect(result.allCurrentTargetsInPlay).toHaveLength(1);
    });
});
 
describe("power-up system", () => {
    describe("isPowerUpActive", () => {
        it("is true for a power-up whose expiry is still in the future", () => {
            const s = makeState({
                elapsedTicks: 5,
                activePowerUps: [{ type: "slowFall", expiresAtTick: 10 }],
            });
            expect(isPowerUpActive(s, "slowFall")).toBe(true);
        });
 
        it("is false once elapsedTicks has reached the expiry tick", () => {
            const s = makeState({
                elapsedTicks: 10,
                activePowerUps: [{ type: "slowFall", expiresAtTick: 10 }],
            });
            expect(isPowerUpActive(s, "slowFall")).toBe(false);
        });
 
        it("is false for a power-up type that isn't active, even if another type is", () => {
            const s = makeState({
                elapsedTicks: 0,
                activePowerUps: [{ type: "slowFall", expiresAtTick: 10 }],
            });
            expect(isPowerUpActive(s, "doubleScore")).toBe(false);
        });
 
        it("is false when activePowerUps is empty", () => {
            expect(isPowerUpActive(initialState, "slowFall")).toBe(false);
        });
    });
 
    describe("activatePowerUp", () => {
        it("appends a new entry expiring POWERUP_DURATION_TICKS from now", () => {
            const s = makeState({ elapsedTicks: 7, activePowerUps: [] });
            const result = activatePowerUp(s, "doubleScore");
            expect(result.activePowerUps).toHaveLength(1);
            expect(result.activePowerUps[0]).toEqual({
                type: "doubleScore",
                expiresAtTick: 17, // 7 + 10
            });
        });
 
        it("does not disturb any already-active power-ups", () => {
            const existing = { type: "slowFall" as const, expiresAtTick: 20 };
            const s = makeState({ elapsedTicks: 0, activePowerUps: [existing] });
            const result = activatePowerUp(s, "doubleScore");
            expect(result.activePowerUps).toContainEqual(existing);
            expect(result.activePowerUps).toHaveLength(2);
        });
    });
 
    describe("decayPowerUps", () => {
        it("removes a power-up once its expiry tick has passed", () => {
            const s = makeState({
                elapsedTicks: 15,
                activePowerUps: [{ type: "slowFall", expiresAtTick: 10 }],
            });
            expect(decayPowerUps(s).activePowerUps).toHaveLength(0);
        });
 
        it("keeps a power-up that hasn't expired yet", () => {
            const s = makeState({
                elapsedTicks: 5,
                activePowerUps: [{ type: "slowFall", expiresAtTick: 10 }],
            });
            expect(decayPowerUps(s).activePowerUps).toHaveLength(1);
        });
 
        it("independently decays each power-up in a mixed list", () => {
            const s = makeState({
                elapsedTicks: 10,
                activePowerUps: [
                    { type: "slowFall", expiresAtTick: 5 }, // expired
                    { type: "doubleScore", expiresAtTick: 20 }, // still active
                ],
            });
            const result = decayPowerUps(s);
            expect(result.activePowerUps).toHaveLength(1);
            expect(result.activePowerUps[0].type).toBe("doubleScore");
        });
    });
 
    describe("applySlowFallMultiplier", () => {
        it("halves the base speed when active", () => {
            expect(applySlowFallMultiplier(10, true)).toBe(5);
        });
 
        it("leaves the base speed unchanged when inactive", () => {
            expect(applySlowFallMultiplier(10, false)).toBe(10);
        });
    });
 
    describe("tick integration: slowFall actually slows movement", () => {
        it("moves a target at half speed while slowFall is active", () => {
            const s = makeState({
                elapsedTicks: 0, // fallSpeedAt(0) === 4, halved -> 2
                allCurrentTargetsInPlay: [makeTarget({ y: 0 })],
                activePowerUps: [{ type: "slowFall", expiresAtTick: 10 }],
            });
            const result = tick(s);
            expect(result.allCurrentTargetsInPlay[0].y).toBe(2);
        });
 
        it("returns to full speed once slowFall has decayed", () => {
            const s = makeState({
                elapsedTicks: 10, // at/past expiry
                allCurrentTargetsInPlay: [makeTarget({ y: 0 })],
                activePowerUps: [{ type: "slowFall", expiresAtTick: 10 }],
            });
            const result = tick(s);
            expect(result.allCurrentTargetsInPlay[0].y).toBe(
                fallSpeedAt(10),
            );
        });
    });
 
    describe("tick integration: power-ups decay automatically over time", () => {
        it("a power-up disappears from activePowerUps once its tick expires", () => {
            let s = makeState({
                elapsedTicks: 8,
                activePowerUps: [{ type: "doubleScore", expiresAtTick: 10 }],
            });
            s = tick(s); // elapsedTicks -> 9, still active
            expect(s.activePowerUps).toHaveLength(1);
            s = tick(s); // elapsedTicks -> 10, now expired
            expect(s.activePowerUps).toHaveLength(0);
        });
    });
 
    describe("tick integration: power-up durations freeze while paused", () => {
        it("a paused tick does not advance a power-up toward expiry", () => {
            const s = makeState({
                isPaused: true,
                elapsedTicks: 9,
                activePowerUps: [{ type: "slowFall", expiresAtTick: 10 }],
            });
            const result = tick(s);
            // tick is a full no-op while paused (see unlessPaused), so
            // nothing about elapsedTicks or activePowerUps should move.
            expect(result).toBe(s);
        });
    });
});