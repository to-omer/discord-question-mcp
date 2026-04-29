import { randomUUID } from "node:crypto";
import type { Answer, AskHumanInput, AskHumanResult, QuestionInput } from "./schema.js";

export class QuestionSessionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QuestionSessionError";
  }
}

export class QuestionSession {
  readonly sessionId: string;
  readonly input: AskHumanInput;

  private readonly answersByQuestionId = new Map<string, Answer>();

  constructor(input: AskHumanInput, sessionId: string = randomUUID()) {
    this.input = input;
    this.sessionId = sessionId;
  }

  get questions(): QuestionInput[] {
    return this.input.questions;
  }

  answerQuestion(questionIndex: number, answer: Answer): Answer {
    const question = this.questions[questionIndex];
    if (!question) {
      throw new QuestionSessionError(`Unknown question index: ${questionIndex}`);
    }

    const normalizedAnswer = this.normalizeAnswer(question, answer);
    this.answersByQuestionId.set(question.id, normalizedAnswer);
    return normalizedAnswer;
  }

  getAnswer(questionId: string): Answer | undefined {
    return this.answersByQuestionId.get(questionId);
  }

  getAnswerByIndex(questionIndex: number): Answer | undefined {
    const question = this.questions[questionIndex];
    return question ? this.getAnswer(question.id) : undefined;
  }

  canSubmit(): boolean {
    return this.questions.every((question) => this.answersByQuestionId.has(question.id));
  }

  missingQuestionIds(): string[] {
    return this.questions
      .filter((question) => !this.answersByQuestionId.has(question.id))
      .map((question) => question.id);
  }

  toResult(submittedAt = new Date()): AskHumanResult {
    if (!this.canSubmit()) {
      throw new QuestionSessionError(
        `Cannot submit until every question is answered. Missing: ${this.missingQuestionIds().join(", ")}`,
      );
    }

    const answers: Record<string, Answer> = {};
    for (const question of this.questions) {
      const answer = this.answersByQuestionId.get(question.id);
      if (!answer) {
        throw new QuestionSessionError(`Missing answer for question: ${question.id}`);
      }
      answers[question.id] = answer;
    }

    return {
      answers,
      submittedAt: submittedAt.toISOString(),
    };
  }

  private normalizeAnswer(question: QuestionInput, answer: Answer): Answer {
    if (answer.kind === "text") {
      const text = answer.text.trim();
      if (text.length === 0) {
        throw new QuestionSessionError("Text answers cannot be empty.");
      }
      if (text.length > 4_000) {
        throw new QuestionSessionError("Text answers cannot exceed 4000 characters.");
      }
      return { kind: "text", text };
    }

    if (answer.values.length === 0) {
      throw new QuestionSessionError("Option answers must include at least one value.");
    }

    if (question.type === "single_select" && answer.values.length !== 1) {
      throw new QuestionSessionError("Single select questions require exactly one value.");
    }

    const allowedValues = new Set(question.options.map((option) => option.value));
    const dedupedValues = [...new Set(answer.values)];
    const unknownValue = dedupedValues.find((value) => !allowedValues.has(value));
    if (unknownValue) {
      throw new QuestionSessionError(`Unknown option value: ${unknownValue}`);
    }

    return { kind: "option", values: dedupedValues };
  }
}
