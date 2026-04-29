import { describe, expect, it } from "vitest";
import { QuestionSession } from "../src/question-session.js";
import type { AskHumanInput } from "../src/schema.js";

const input: AskHumanInput = {
  questions: [
    {
      id: "runtime",
      prompt: "Which runtime?",
      type: "single_select",
      options: [
        { value: "node", label: "Node" },
        { value: "python", label: "Python" },
      ],
    },
    {
      id: "scope",
      prompt: "Which scopes?",
      type: "multi_select",
      options: [
        { value: "docs", label: "Docs" },
        { value: "tests", label: "Tests" },
      ],
    },
  ],
};

describe("QuestionSession", () => {
  it("requires every question before submit", () => {
    const session = new QuestionSession(input, "session-1");

    expect(session.canSubmit()).toBe(false);
    session.answerQuestion(0, { kind: "option", values: ["node"] });
    expect(session.canSubmit()).toBe(false);
    expect(() => session.toResult()).toThrow(/Cannot submit/);

    session.answerQuestion(1, { kind: "option", values: ["docs"] });
    expect(session.canSubmit()).toBe(true);
  });

  it("uses the last answer for each question", () => {
    const session = new QuestionSession(input, "session-1");

    session.answerQuestion(0, { kind: "option", values: ["node"] });
    session.answerQuestion(0, { kind: "text", text: "Use Bun if it is already present." });
    session.answerQuestion(1, { kind: "option", values: ["docs"] });

    expect(session.toResult(new Date("2026-04-29T00:00:00.000Z"))).toEqual({
      answers: {
        runtime: {
          kind: "text",
          text: "Use Bun if it is already present.",
        },
        scope: {
          kind: "option",
          values: ["docs"],
        },
      },
      submittedAt: "2026-04-29T00:00:00.000Z",
    });
  });

  it("rejects invalid option values", () => {
    const session = new QuestionSession(input, "session-1");

    expect(() => session.answerQuestion(0, { kind: "option", values: ["ruby"] })).toThrow(/Unknown option value/);
  });

  it("rejects multiple values for single select questions", () => {
    const session = new QuestionSession(input, "session-1");

    expect(() => session.answerQuestion(0, { kind: "option", values: ["node", "python"] })).toThrow(/exactly one/);
  });
});
