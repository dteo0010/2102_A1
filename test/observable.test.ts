/**
 * observable.test.ts
 * Tests the RxJS stream wiring itself — timing, event mapping, and
 * merge/scan composition — as distinct from action.test.ts, which
 * tests the pure State transforms those streams produce. Fake
 * timers give deterministic control over timer()/repeat(); jsdom's
 * document lets us dispatch real KeyboardEvent/MouseEvent objects
 * to drive fromEvent()-based streams the same way a real user would.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { firstValueFrom } from "rxjs";
import { take, toArray } from "rxjs/operators";
import { tick as tickAction } from "../src/action";
import {
    tick$,
    spawn$,
    keyFlip$,
    clickFlip$,
    restart$,
    action$,
    state$,
    keyToDigitIndex,
    randomPowerUp,
    digitIndexFromEventTarget,
    Constants,
} from "../src/observable";
import { initialState } from "../src/types";
import type { Action } from "../src/types";

describe("keyToDigitIndex (pure helper)", () => {
    it("maps Digit1–Digit8 to indices 0–7", () => {
        expect(keyToDigitIndex("Digit1")).toBe(0);
        expect(keyToDigitIndex("Digit8")).toBe(7);
    });
 
    it("returns null for keys with no digit mapping", () => {
        expect(keyToDigitIndex("Space")).toBeNull();
        expect(keyToDigitIndex("KeyR")).toBeNull();
    });
});
 
describe("digitIndexFromEventTarget (pure helper)", () => {
    it("reads the index directly off a matching element", () => {
        const el = document.createElement("rect");
        el.setAttribute("data-fb-digit-index", "5");
        expect(digitIndexFromEventTarget(el)).toBe(5);
    });
 
    it("resolves through a child node via closest()", () => {
        const parent = document.createElement("g");
        parent.setAttribute("data-fb-digit-index", "3");
        const child = document.createElement("text");
        parent.appendChild(child);
        expect(digitIndexFromEventTarget(child)).toBe(3);
    });
 
    it("returns null when nothing in the ancestor chain matches", () => {
        const el = document.createElement("div");
        expect(digitIndexFromEventTarget(el)).toBeNull();
    });
 
    it("returns null for a non-Element target", () => {
        expect(digitIndexFromEventTarget(null)).toBeNull();
    });
});
 
describe("tick$", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());
 
    it("emits the same tick Action on every firing, every TICK_RATE_MS", async () => {
        const result = firstValueFrom(tick$.pipe(take(3), toArray()));
        await vi.advanceTimersByTimeAsync(0); // first emission fires immediately
        await vi.advanceTimersByTimeAsync(Constants.TICK_RATE_MS);
        await vi.advanceTimersByTimeAsync(Constants.TICK_RATE_MS);
        const actions = await result;

        // tick$ no longer encodes an absolute count per emission — it
        // always emits the identical tick reference, since tick derives
        // elapsedTicks from State itself (see action.ts). Repeatedly
        // applying it, the way scan() does inside state$(), is what
        // actually accumulates time.
        expect(actions.every(a => a === tickAction)).toBe(true);
        const chained = actions.reduce((s, a) => a(s), initialState);
        expect(chained.elapsedTicks).toBe(3);
    });
});
 
describe("keyFlip$", () => {
    it("maps a Digit keydown into the correct flipDigit Action", async () => {
        const result = firstValueFrom(keyFlip$);
        document.dispatchEvent(
            new KeyboardEvent("keydown", { code: "Digit3" }),
        );
        const action = await result;
        expect(action(initialState).digitBank.bits[2]).toBe(1);
    });
 
    it("does not emit at all for keys with no digit mapping", async () => {
        let emitted = false;
        const sub = keyFlip$.subscribe(() => {
            emitted = true;
        });
        document.dispatchEvent(new KeyboardEvent("keydown", { code: "Space" }));
        expect(emitted).toBe(false);
        sub.unsubscribe();
    });
});
 
describe("clickFlip$", () => {
    it("maps a click on a digit element into the correct flipDigit Action", async () => {
        const el = document.createElement("rect");
        el.setAttribute("data-fb-digit-index", "6");
        document.body.appendChild(el);
 
        const result = firstValueFrom(clickFlip$);
        el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        const action = await result;
 
        expect(action(initialState).digitBank.bits[6]).toBe(1);
        document.body.removeChild(el);
    });
 
    it("resolves clicks on a child element (e.g. the text label) to the same digit", async () => {
        const rect = document.createElement("g");
        rect.setAttribute("data-fb-digit-index", "1");
        const label = document.createElement("text");
        rect.appendChild(label);
        document.body.appendChild(rect);
 
        const result = firstValueFrom(clickFlip$);
        label.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        const action = await result;
 
        expect(action(initialState).digitBank.bits[1]).toBe(1);
        document.body.removeChild(rect);
    });
 
    it("does not emit for clicks outside any digit element", async () => {
        let emitted = false;
        const sub = clickFlip$.subscribe(() => {
            emitted = true;
        });
        document.body.dispatchEvent(
            new MouseEvent("click", { bubbles: true }),
        );
        expect(emitted).toBe(false);
        sub.unsubscribe();
    });
});
 
describe("restart$", () => {
    it("emits the restart Action when the R key is pressed", async () => {
        const result = firstValueFrom(restart$);
        document.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyR" }));
        const action = await result;
 
        const messyState = {
            ...initialState,
            score: 50,
            gameEnd: true,
        };
        expect(action(messyState)).toEqual(initialState);
    });
 
    it("emits the restart Action when the game-over overlay is clicked", async () => {
        const overlay = document.createElement("g");
        overlay.id = "gameOver";
        const label = document.createElement("text");
        overlay.appendChild(label);
        document.body.appendChild(overlay);
 
        const result = firstValueFrom(restart$);
        label.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        const action = await result;
 
        expect(action({ ...initialState, score: 9 })).toEqual(initialState);
        document.body.removeChild(overlay);
    });
 
    it("does not emit for an unrelated click elsewhere on the page", async () => {
        let emitted = false;
        const sub = restart$.subscribe(() => {
            emitted = true;
        });
        document.body.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        expect(emitted).toBe(false);
        sub.unsubscribe();
    });
});
 
describe("spawn$", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });
    it("spawns a target after the computed random delay, using randomised value/x", async () => {
        // Math.random is called 3 times per cycle, in order:
        // (1) the spawn delay itself, (2) the target's hex value,
        // (3) the target's x position. Mocking each call explicitly
        // makes the resulting target's fields fully predictable.
        const randomSpy = vi
            .spyOn(Math, "random")
            .mockReturnValueOnce(0.5) // delay: 1000 + 0.5*(3000-1000) = 2000ms
            .mockReturnValueOnce(0.2) // value: floor(0.2*256) = 51 (0x33)
            .mockReturnValueOnce(0.9); // x: 0.9*(600-64) = 482.4
        const result = firstValueFrom(spawn$.pipe(take(1)));
        await vi.advanceTimersByTimeAsync(2000);
        const action: Action = await result;
        const state = action(initialState);
        expect(state.allCurrentTargetsInPlay).toHaveLength(1);
        expect(state.allCurrentTargetsInPlay[0]).toMatchObject({
            id: "target-1",
            value: 51,
            y: 0,
        });
        expect(state.allCurrentTargetsInPlay[0].x).toBeCloseTo(482.4);
        randomSpy.mockRestore();
    });

    it("assigns strictly increasing ids across successive spawns", async () => {
        vi.spyOn(Math, "random").mockReturnValue(0); // fixed: every delay = 1000ms
        const result = firstValueFrom(spawn$.pipe(take(3), toArray()));
        await vi.advanceTimersByTimeAsync(1000);
        await vi.advanceTimersByTimeAsync(1000);
        await vi.advanceTimersByTimeAsync(1000);
        const actions = await result;
        const ids = actions.map(a => a(initialState).allCurrentTargetsInPlay[0].id);
        expect(ids).toEqual(["target-1", "target-2", "target-3"]);
    });

    it("carries a power-up through end-to-end when randomPowerUp selects one", async () => {
        // Five sequential Math.random() calls per cycle, in order:
        // (1) spawn delay, (2) hex value, (3) x position,
        // (4) power-up gate (< POWERUP_SPAWN_CHANCE means "yes"),
        // (5) power-up type (< 0.5 -> slowFall, else doubleScore).
        const randomSpy = vi
            .spyOn(Math, "random")
            .mockReturnValueOnce(0) // delay: 1000ms
            .mockReturnValueOnce(0) // value: 0x00
            .mockReturnValueOnce(0) // x: 0
            .mockReturnValueOnce(0.01) // gate: well under the 1/6 chance
            .mockReturnValueOnce(0.9); // type: >= 0.5 -> doubleScore

        const result = firstValueFrom(spawn$.pipe(take(1)));
        await vi.advanceTimersByTimeAsync(1000);
        const action = await result;
        const state = action(initialState);

        expect(state.allCurrentTargetsInPlay[0].powerUp).toBe("doubleScore");
        randomSpy.mockRestore();
    });

    it("carries no power-up when the gate roll misses", async () => {
        const randomSpy = vi
            .spyOn(Math, "random")
            .mockReturnValueOnce(0) // delay
            .mockReturnValueOnce(0) // value
            .mockReturnValueOnce(0) // x
            .mockReturnValueOnce(0.99); // gate: well over the 1/6 chance -> no power-up

        const result = firstValueFrom(spawn$.pipe(take(1)));
        await vi.advanceTimersByTimeAsync(1000);
        const action = await result;
        const state = action(initialState);

        expect(state.allCurrentTargetsInPlay[0].powerUp).toBeNull();
        randomSpy.mockRestore();
    });
});

describe("randomPowerUp (pure helper)", () => {
    afterEach(() => vi.restoreAllMocks());

    it("returns null when the gate roll is at or above the spawn chance", () => {
        vi.spyOn(Math, "random").mockReturnValueOnce(0.99);
        expect(randomPowerUp()).toBeNull();
    });

    it("returns slowFall when the gate passes and the type roll is under 0.5", () => {
        vi.spyOn(Math, "random")
            .mockReturnValueOnce(0.01) // gate: passes
            .mockReturnValueOnce(0.2); // type: < 0.5
        expect(randomPowerUp()).toBe("slowFall");
    });

    it("returns doubleScore when the gate passes and the type roll is 0.5 or above", () => {
        vi.spyOn(Math, "random")
            .mockReturnValueOnce(0.01) // gate: passes
            .mockReturnValueOnce(0.8); // type: >= 0.5
        expect(randomPowerUp()).toBe("doubleScore");
    });
});

describe("action$ (merged stream)", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("combines actions from multiple independent sources into one stream", async () => {
        const result = firstValueFrom(action$.pipe(take(2), toArray()));
        // One action from tick$ (fires immediately) and one from a
        // real keyboard event dispatched a moment later — proving
        // merge() actually carries both sources through as one.
        await vi.advanceTimersByTimeAsync(0);
        document.dispatchEvent(
            new KeyboardEvent("keydown", { code: "Digit4" }),
        );
        const actions = await result;
        const states = actions.map(a => a(initialState));

        const sawTick = states.some(s => s.elapsedTicks === 0);
        const sawFlip = states.some(s => s.digitBank.bits[3] === 1);
        expect(sawTick).toBe(true);
        expect(sawFlip).toBe(true);
    });
});

describe("state$ (full integration)", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("accumulates State correctly across a real tick and a real key flip together", async () => {
        const states$ = state$();
        const result = firstValueFrom(states$.pipe(take(2), toArray()));
        await vi.advanceTimersByTimeAsync(0); // first tick: elapsedTicks -> 0
        // "Digit1" maps to digitBank index 0 (see keyToDigitIndex) — not
        // to be confused with a literal "Digit0", which doesn't exist.
        document.dispatchEvent(
            new KeyboardEvent("keydown", { code: "Digit1" }),
        );
        const states = await result;

        // scan() folds every action seen so far into one running
        // State — by the second emission, both the tick and the
        // flip should be reflected together, not just the latest one.
        const last = states[states.length - 1];
        expect(last.elapsedTicks).toBe(1);
        expect(last.digitBank.bits[0]).toBe(1);
    });
});