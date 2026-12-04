import { describe, it, expect } from "vitest";
import { Effect } from "effect";
import { divide } from "./index.js";

describe("divide", () => {
  it("should divide two numbers", async () => {
    const result = await Effect.runPromise(divide(10, 2));
    expect(result).toBe(5);
  });

  it("should fail when dividing by zero", async () => {
    const result = await Effect.runPromiseExit(divide(10, 0));
    expect(result._tag).toBe("Failure");
  });
});
