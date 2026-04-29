import { QuestionSession, QuestionSessionError } from "./question-session.js";
import { type Answer, type AskHumanInput, type AskHumanResult, askHumanInputSchema } from "./schema.js";

type PendingRequest = {
  session: QuestionSession;
  promise: Promise<AskHumanResult>;
  resolve: (result: AskHumanResult) => void;
};

export class QuestionRequestManager {
  private readonly pendingRequests = new Map<string, PendingRequest>();

  create(input: AskHumanInput, sessionId?: string): { session: QuestionSession; promise: Promise<AskHumanResult> } {
    const parsedInput = askHumanInputSchema.parse(input);
    const session = new QuestionSession(parsedInput, sessionId);

    let resolve!: (result: AskHumanResult) => void;
    const promise = new Promise<AskHumanResult>((innerResolve) => {
      resolve = innerResolve;
    });

    this.pendingRequests.set(session.sessionId, {
      session,
      promise,
      resolve,
    });

    return { session, promise };
  }

  get(sessionId: string): QuestionSession | undefined {
    return this.pendingRequests.get(sessionId)?.session;
  }

  answer(sessionId: string, questionIndex: number, answer: Answer): Answer {
    const request = this.requireRequest(sessionId);
    return request.session.answerQuestion(questionIndex, answer);
  }

  submit(sessionId: string, submittedAt = new Date()): AskHumanResult {
    const request = this.requireRequest(sessionId);
    const result = request.session.toResult(submittedAt);
    this.pendingRequests.delete(sessionId);
    request.resolve(result);
    return result;
  }

  discard(sessionId: string): void {
    this.pendingRequests.delete(sessionId);
  }

  private requireRequest(sessionId: string): PendingRequest {
    const request = this.pendingRequests.get(sessionId);
    if (!request) {
      throw new QuestionSessionError("This request is no longer active.");
    }
    return request;
  }
}
