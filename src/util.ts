/**
 * util.ts
 * Small pure helpers with no dependency on Observable or State
 * beyond their own parameters — independently unit-testable.
 */

import type { Bit, DigitBank, FallingTargetView } from "./types";

/** The single underlying numeric value (0–255) an 8-bit DigitBank
 *  represents, independent of any particular display base. */
export const bitsToNumber = (bits: ReadonlyArray<Bit>): number =>
    parseInt(bits.join(""), 2);

const nibbleToHexChar = (bits: ReadonlyArray<Bit>): string =>
    bitsToNumber(bits).toString(16).toUpperCase();

/** Renders a DigitBank as a 2-character hex string, e.g. "4B" */
export const digitBankToHex = (bank: DigitBank): string => {
    const high = bank.bits.slice(0, 4);
    const low = bank.bits.slice(4, 8);
    return `${nibbleToHexChar(high)}${nibbleToHexChar(low)}`;
};

const targetToHex = (target: FallingTargetView): string =>
    target.value.toString(16).toUpperCase().padStart(2, "0");

/**
 * True if the player's current DigitBank matches a target's value.
 * Compares hex representations specifically — but since converting
 * to hex is a bijection (each of the 256 possible values maps to
 * exactly one 2-character hex string and back), this is equivalent
 * to comparing the raw numbers directly. That equivalence is what
 * makes live base-switching (see digitBankToBase below) purely a
 * DISPLAY concern: whatever base the player is currently reading
 * numbers in, match correctness here is completely unaffected.
 */
export const matchesTarget = (
    bank: DigitBank,
    target: FallingTargetView,
): boolean => digitBankToHex(bank) === targetToHex(target);

/**
 * How many digits are needed to represent the largest possible
 * 8-bit value (255) in a given base — e.g. 2 for hex, 3 for octal,
 * 8 for binary. Used so displayed numbers are always zero-padded to
 * a consistent width for that base, the same way digitBankToHex
 * always shows exactly 2 characters.
 */
const digitsNeededForBase = (base: number): number =>
    Math.ceil(Math.log(256) / Math.log(base));

/**
 * Renders a DigitBank's underlying value in an arbitrary base
 * (2–16), zero-padded to a consistent width. Generalizes
 * digitBankToHex (which stays untouched, as the base-16 special
 * case already relied on elsewhere) to any base a player might
 * pick via the live base-changing slider.
 */
export const digitBankToBase = (bank: DigitBank, base: number): string =>
    bitsToNumber(bank.bits)
        .toString(base)
        .toUpperCase()
        .padStart(digitsNeededForBase(base), "0");

/** Same conversion for a target's raw numeric value, so a target
 *  and the player's answer always display in the same base. */
export const numberToBase = (value: number, base: number): string =>
    value
        .toString(base)
        .toUpperCase()
        .padStart(digitsNeededForBase(base), "0");

/**
 * Left-to-right function composition for same-typed transforms.
 * Generic over T so it works for State, or any other pipeline of
 * pure transforms elsewhere in the codebase — not State-specific.
 */
export const pipe =
    <T>(...fns: ReadonlyArray<(x: T) => T>): ((x: T) => T) =>
    (x: T): T =>
        fns.reduce((acc: T, fn: (x: T) => T): T => fn(acc), x);