const CUSTOM_ID_PREFIX = "dqm";

export const DISCORD_CUSTOM_ID_MAX_LENGTH = 100;

export type ParsedCustomId =
  | QuestionComponentCustomId<"select">
  | QuestionComponentCustomId<"text">
  | QuestionComponentCustomId<"modal">
  | SubmitCustomId;

type QuestionComponentAction = "select" | "text" | "modal";

type QuestionComponentCustomId<Action extends QuestionComponentAction> = {
  action: Action;
  instanceId: string;
  sessionId: string;
  questionIndex: number;
};

type SubmitCustomId = {
  action: "submit";
  instanceId: string;
  sessionId: string;
};

type BuildCustomIdArgs =
  | {
      action: "select" | "text" | "modal";
      instanceId: string;
      sessionId: string;
      questionIndex: number;
    }
  | {
      action: "submit";
      instanceId: string;
      sessionId: string;
    };

export function buildCustomId(args: BuildCustomIdArgs): string {
  const customId =
    args.action === "submit"
      ? `${CUSTOM_ID_PREFIX}:${args.instanceId}:${args.action}:${args.sessionId}`
      : `${CUSTOM_ID_PREFIX}:${args.instanceId}:${args.action}:${args.sessionId}:${args.questionIndex}`;

  if (customId.length > DISCORD_CUSTOM_ID_MAX_LENGTH) {
    throw new Error(`Discord custom_id exceeds ${DISCORD_CUSTOM_ID_MAX_LENGTH} characters.`);
  }

  return customId;
}

export function parseCustomId(customId: string): ParsedCustomId | undefined {
  if (customId.length === 0 || customId.length > DISCORD_CUSTOM_ID_MAX_LENGTH) {
    return undefined;
  }

  const parts = customId.split(":");
  if (parts[0] !== CUSTOM_ID_PREFIX) {
    return undefined;
  }

  const instanceId = parts[1] ?? "";
  const action = parts[2];
  const sessionId = parts[3] ?? "";
  if (!instanceId || !sessionId) {
    return undefined;
  }

  if (action === "submit" && parts.length === 4) {
    return {
      action,
      instanceId,
      sessionId,
    };
  }

  if ((action === "select" || action === "text" || action === "modal") && parts.length === 5) {
    const questionIndexText = parts[4] ?? "";
    if (!/^\d+$/.test(questionIndexText)) {
      return undefined;
    }

    const questionIndex = Number.parseInt(questionIndexText, 10);
    if (!Number.isSafeInteger(questionIndex)) {
      return undefined;
    }

    return {
      action,
      instanceId,
      sessionId,
      questionIndex,
    };
  }

  return undefined;
}
