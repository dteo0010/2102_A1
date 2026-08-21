/**
 * util.ts
 * Small pure helpers with no dependency on Observable or State
 * beyond their own parameters — independently unit-testable.
 */

import type { Bit, DigitBank, FallingTargetView } from "./types";

const nibbleToHexChar = (bits: ReadonlyArray<Bit>): string =>
    parseInt(bits.join(""), 2).toString(16).toUpperCase();

/** Renders a DigitBank as a 2-character hex string, e.g. "4B" */
export const digitBankToHex = (bank: DigitBank): string => {
    const high = bank.bits.slice(0, 4);
    const low = bank.bits.slice(4, 8);
    return `${nibbleToHexChar(high)}${nibbleToHexChar(low)}`;
};

const targetToHex = (target: FallingTargetView): string =>
    target.value.toString(16).toUpperCase().padStart(2, "0");

/** True if the player's current DigitBank matches a target's value */
export const matchesTarget = (
    bank: DigitBank,
    target: FallingTargetView,
): boolean => digitBankToHex(bank) === targetToHex(target);

export const pipe =
    <T>(...fns: ReadonlyArray<(x: T) => T>): ((x: T) => T) =>
    (x: T): T =>
        fns.reduce((acc: T, fn: (x: T) => T): T => fn(acc), x);