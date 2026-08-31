/**
 * types.ts
 * Core type definitions. No logic lives here — only shapes — so
 * every other module can depend on one stable source of truth.
 */

/** A single binary digit */
export type Bit = 0 | 1;



/**
 * The two power-up effects a target can carry. slowFall reduces
 * fall speed for a limited time; doubleScore doubles the score
 * gained per match for a limited time. Kept as a closed string
 * union (not a boolean pair) so a third power-up type can be added
 * later without touching every call site that pattern-matches on it.
 */
export type PowerUpType = "slowFall" | "doubleScore";
 
/**
 * A power-up currently in effect. expiresAtTick is an elapsedTicks
 * value, not a real-world timestamp — deliberately, so decay is
 * driven entirely by State's own tick counter (see decayPowerUps in
 * action.ts) rather than a wall-clock timer. This means a paused
 * game correctly freezes power-up durations too, for free, with no
 * special-case handling needed.
 */
export type ActivePowerUp = Readonly<{
    type: PowerUpType;
    expiresAtTick: number;
}>;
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
    powerUp: PowerUpType | null;
}>;

/** Complete game state. Immutable — every update produces a new State. */
export type State = Readonly<{
    digitBank: DigitBank;
    allCurrentTargetsInPlay: ReadonlyArray<FallingTargetView>;
    activePowerUps: ReadonlyArray<ActivePowerUp>;
    healthReserve: number;
    score: number;
    elapsedTicks: number;
    gameEnd: boolean;
    isPaused: boolean;
    numberBase: number;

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
    activePowerUps: [],
    healthReserve: 3,
    score: 0,
    elapsedTicks: 0,
    gameEnd: false,
    isPaused: false,
    numberBase: 16,
};

