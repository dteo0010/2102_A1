/** A single binary digit */
type Bit = 0 | 1;

/**
 * The player's current answer: an 8-digit binary number the player
 * builds by flipping individual bits. Represented as an immutable
 * array rather than a raw number so each digit's position is easy
 * to reference/render without repeated bit-shifting.
 */
type DigitBank = Readonly<{
    bits: ReadonlyArray<Bit>; // length 8, index 0 = most significant bit
}>;

/**
 * Runtime representation of a single falling target on screen.
 * `value` is the base-16 number the player must match in binary
 * before it reaches the check line.
 */
type FallingTargetView = Readonly<{
    id: string;
    value: number; // 0–255, representable in 8 bits
    y: number; // current vertical position
    spawnTime: number; // tick count at which this target appeared
}>;

/** Full game state, updated once per action via the reducer */
type State = Readonly<{
    digitBank: DigitBank;
    allCurrentTargetsInPlay: ReadonlyArray<FallingTargetView>;
    healthReserve: number;
    score: number;
    elapsedTicks: number;
    gameEnd: boolean;
}>;

const initialDigitBank: DigitBank = {
    bits: Array.from({ length: 8 }, () => 0 as Bit),
};

const initialState: State = {
    digitBank: initialDigitBank,
    allCurrentTargetsInPlay: [],
    healthReserve: 3,
    score: 0,
    elapsedTicks: 0,
    gameEnd: false,
};