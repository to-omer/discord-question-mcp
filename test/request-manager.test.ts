import { describe, expect, it } from "vitest";
import { QuestionRequestManager } from "../src/request-manager.js";
import type { AskHumanInput } from "../src/schema.js";

const input: AskHumanInput = {
  questions: [
    {
      id: "decision",
      prompt: "Pick one",
      type: "single_select",
      options: [{ value: "yes", label: "Yes" }],
    },
  ],
};

describe("QuestionRequestManager", () => {
  it("keeps the tool promise pending until submit resolves it", async () => {
    const manager = new QuestionRequestManager();
    const { promise } = manager.create(input, "session-1");

    let resolved = false;
    promise.then(() => {
      resolved = true;
    });

    await Promise.resolve();
    expect(resolved).toBe(false);

    manager.answer("session-1", 0, { kind: "option", values: ["yes"] });
    const result = manager.submit("session-1", new Date("2026-04-29T00:00:00.000Z"));

    expect(result).not.toHaveProperty("sessionId");
    await expect(promise).resolves.toEqual(result);
    expect(resolved).toBe(true);
  });

  it("can discard pending requests after setup failures", () => {
    const manager = new QuestionRequestManager();
    manager.create(input, "session-1");

    manager.discard("session-1");

    expect(() => manager.answer("session-1", 0, { kind: "option", values: ["yes"] })).toThrow(/no longer active/);
  });
});
