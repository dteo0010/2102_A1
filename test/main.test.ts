import { assert, describe, it } from "vitest";
import { state$ } from "../src/observable";

describe("state$", () => {
    it("is defined", () => {
        assert.isDefined(state$);
    });
    it("is a function", () => {
        assert.isFunction(state$);
    });
});
