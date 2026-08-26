/**
 * types.ts
 * Core type definitions. No logic lives here — only shapes — so
 * every other module can depend on one stable source of truth.
 */

/** A single binary digit */
export type Bit = 0 | 1;

/**
 * The player's current answer, represented as an 8-digit binary
 * number. Stored as an array rather than a bitmask so individual
 * digit positions can be read/updated without bit-shift arithmetic.
 */
export type DigitBank = Readonly<{
    bits: ReadonlyArray<Bit>; // length 8, index 0 = most significant bit
}>;

/**
 * Runtime representation of a single falling target. `value` is
 * the base-16 (0x00–0xFF) number the player must match in binary
 * before it reaches the check line.
 */
export type FallingTargetView = Readonly<{
    id: string;
    value: number;
    x: number;
    y: number;
    spawnTime: number;
}>;

/** Complete game state. Immutable — every update produces a new State. */
export type State = Readonly<{
    digitBank: DigitBank;
    allCurrentTargetsInPlay: ReadonlyArray<FallingTargetView>;
    healthReserve: number;
    score: number;
    elapsedTicks: number;
    gameEnd: boolean;
    isPaused: boolean;
}>;

/**
 * An Action is any pure function transforming one State into the
 * next. Every input, tick, or spawn event is represented as an
 * Action — the whole game reduces to composing State -> State
 * functions, which is the central FRP idea this assignment marks on.
 */
export type Action = (s: State) => State;

export const initialDigitBank: DigitBank = {
    bits: Array.from({ length: 8 }, (): Bit => 0),
};

export const initialState: State = {
    digitBank: initialDigitBank,
    allCurrentTargetsInPlay: [],
    healthReserve: 3,
    score: 0,
    elapsedTicks: 0,
    gameEnd: false,
    isPaused: false,
};