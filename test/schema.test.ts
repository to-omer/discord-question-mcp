import { describe, expect, it } from "vitest";
import { askHumanInputSchema } from "../src/schema.js";

const validInput = {
  title: "Decision",
  questions: [
    {
      id: "choice",
      prompt: "Choose one",
      type: "single_select" as const,
      options: [{ value: "a", label: "A" }],
    },
  ],
};

describe("askHumanInputSchema", () => {
  it("accepts required select questions", () => {
    expect(() => askHumanInputSchema.parse(validInput)).not.toThrow();
  });

  it("accepts longer option descriptions", () => {
    expect(() =>
      askHumanInputSchema.parse({
        questions: [
          {
            id: "choice",
            prompt: "Choose one",
            type: "single_select",
            options: [
              {
                value: "a",
                label: "A",
                description: "a".repeat(1_000),
              },
            ],
          },
        ],
      }),
    ).not.toThrow();
  });

  it("rejects context because it is not part of the tool input", () => {
    expect(() =>
      askHumanInputSchema.parse({
        ...validInput,
        context: "Do not accept unsupported context.",
      }),
    ).toThrow();
  });

  it("rejects missing options", () => {
    expect(() =>
      askHumanInputSchema.parse({
        questions: [
          {
            id: "choice",
            prompt: "Choose one",
            type: "single_select",
            options: [],
          },
        ],
      }),
    ).toThrow();
  });

  it("rejects text as a question type", () => {
    expect(() =>
      askHumanInputSchema.parse({
        questions: [
          {
            id: "choice",
            prompt: "Choose one",
            type: "text",
            options: [{ value: "a", label: "A" }],
          },
        ],
      }),
    ).toThrow();
  });

  it("rejects duplicate question ids", () => {
    expect(() =>
      askHumanInputSchema.parse({
        questions: [
          ...validInput.questions,
          {
            id: "choice",
            prompt: "Choose again",
            type: "multi_select",
            options: [{ value: "b", label: "B" }],
          },
        ],
      }),
    ).toThrow(/Duplicate question id/);
  });

  it("rejects more than 25 options", () => {
    expect(() =>
      askHumanInputSchema.parse({
        questions: [
          {
            id: "choice",
            prompt: "Choose one",
            type: "single_select",
            options: Array.from({ length: 26 }, (_, index) => ({
              value: `option-${index}`,
              label: `Option ${index}`,
            })),
          },
        ],
      }),
    ).toThrow();
  });
});
