import { describe, expect, it } from "vitest";
import { priorityOf } from "./queue";

describe("processing queue: job priority", () => {
  it("puts watched work first, then processing steps and extraction, then Evaluations", () => {
    const urgent = priorityOf("risk_check");
    expect(priorityOf("suggestions")).toBe(urgent);
    expect(priorityOf("question")).toBe(urgent);
    const processing = priorityOf(undefined);
    expect(priorityOf("step")).toBe(processing);
    expect(priorityOf("extraction")).toBe(processing);
    const evaluation = priorityOf("evaluation");

    expect(urgent).toBeGreaterThan(processing);
    expect(processing).toBeGreaterThan(evaluation);
    // The reserved slot takes urgent and processing work (minPriority 5), never an Evaluation.
    expect(urgent).toBe(10);
    expect(processing).toBe(5);
    expect(evaluation).toBeLessThan(5);
  });
});
