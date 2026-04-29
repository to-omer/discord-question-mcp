import { Events, ThreadAutoArchiveDuration } from "discord.js";
import { describe, expect, it, vi } from "vitest";
import type { DiscordQuestionConfig } from "../src/config.js";
import { DiscordQuestionService } from "../src/discord-question-service.js";
import type { AskHumanInput } from "../src/schema.js";

const config: DiscordQuestionConfig = {
  discordBotToken: "token",
  discordChannelId: "channel-1",
};

const input: AskHumanInput = {
  title: "Pick implementation details",
  questions: [
    {
      id: "runtime",
      prompt: "Which runtime?",
      type: "single_select",
      options: [
        { value: "node", label: "Node", description: "Use Node.js for the MCP server." },
        { value: "python", label: "Python", description: "Use Python for the MCP server." },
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
const runtimeQuestion = requireValue(input.questions[0], "runtime question");

describe("DiscordQuestionService", () => {
  it("creates a thread, posts questions first, and puts submit at the end", async () => {
    const { service, client, channel } = createService({
      ...config,
      discordNotifyMention: "<@1234567890>",
    });
    await service.start();

    const resultPromise = service.askHuman(input);
    await waitUntil(() => channel.messages[0]?.thread?.messages.length === 5);

    const starter = requireValue(channel.messages[0], "starter message");
    const thread = requireValue(starter.thread, "thread");
    expect(starter.payload.content).toBe("<@1234567890>\n\n**Pick implementation details**");
    expect(starter.payload.content).not.toContain("session");
    expect(thread?.options).toMatchObject({
      name: "Pick implementation details",
      autoArchiveDuration: ThreadAutoArchiveDuration.OneDay,
    });

    expect(thread?.messages[0]?.payload.content).toContain("Q1. Which runtime?");
    expect(thread?.messages[1]?.payload.content).toBe("\u200b\n\u200b");
    expect(thread?.messages[2]?.payload.content).toContain("Q2. Which scopes?");
    expect(thread?.messages[3]?.payload.content).toBe("\u200b\n\u200b");
    expect(thread?.messages[4]?.payload.content).toBeUndefined();
    expect(getComponentDisabled(thread?.messages[4]?.payload.components[0])).toBe(true);
    expect(thread?.messages[0]?.payload.content).not.toContain("Current answer:");

    const customIds = [
      getComponentCustomId(thread.messages[0]?.payload.components[0]),
      getComponentCustomId(thread.messages[0]?.payload.components[1]),
      getComponentCustomId(thread.messages[2]?.payload.components[0]),
      getComponentCustomId(thread.messages[2]?.payload.components[1]),
      getComponentCustomId(thread.messages[4]?.payload.components[0]),
    ] as const;
    expect(customIds.every((customId) => customId.length >= 1 && customId.length <= 100)).toBe(true);

    await client.emitInteraction(createSelectInteraction(customIds[0], ["node"], thread.messages[0]));
    await client.emitInteraction(createSelectInteraction(customIds[2], ["docs", "tests"], thread.messages[2]));
    expect(thread?.messages[4]?.edits.at(-1)?.content).toBeUndefined();
    expect(getComponentDisabled(thread?.messages[4]?.edits.at(-1)?.components[0])).toBe(false);
    expect(thread?.messages[0]?.edits.at(-1)?.content).not.toContain("Current answer:");

    await client.emitInteraction(createButtonInteraction(customIds[4], thread.messages[4]));
    await expect(resultPromise).resolves.toEqual({
      answers: {
        runtime: {
          kind: "option",
          values: ["node"],
        },
        scope: {
          kind: "option",
          values: ["docs", "tests"],
        },
      },
      submittedAt: expect.any(String),
    });
    expect(starter.payload.content).toBe("**Pick implementation details**");
    expect(starter.payload.content).not.toContain("<@1234567890>");
    expect(thread?.messages[4]?.payload.content).toBeUndefined();
    expect(getComponentDisabled(thread?.messages[0]?.payload.components[0])).toBe(true);
    expect(getComponentDisabled(thread?.messages[0]?.payload.components[1])).toBe(true);
    expect(getComponentDisabled(thread?.messages[4]?.payload.components[0])).toBe(true);
    expect(thread?.setArchived).toHaveBeenCalledWith(true, "discord-question-mcp request submitted");
    expect(thread?.archived).toBe(true);
  });

  it("accepts free-text modal answers", async () => {
    const { service, client, channel } = createService();
    await service.start();

    const resultPromise = service.askHuman({ title: "Text", questions: [runtimeQuestion] });
    await waitUntil(() => channel.messages[0]?.thread?.messages.length === 3);

    const textCustomId = getComponentCustomId(channel.messages[0]?.thread?.messages[0]?.payload.components[1]);
    const interaction = createButtonInteraction(textCustomId, channel.messages[0]?.thread?.messages[0]);

    await client.emitInteraction(interaction);

    expect(interaction.showModal).toHaveBeenCalledOnce();
    expect(interaction.reply).not.toHaveBeenCalled();

    const showModal = interaction.showModal as ReturnType<typeof vi.fn>;
    const modalCustomId = getModalCustomId(showModal.mock.calls[0]?.[0]);
    const modalInteraction = createModalInteraction(modalCustomId, "Use Node, but keep the API transport-agnostic.");
    await client.emitInteraction(modalInteraction);

    expect(modalInteraction.deferUpdate).toHaveBeenCalledOnce();
    expect(modalInteraction.reply).not.toHaveBeenCalled();
    expect(channel.messages[0]?.thread?.messages[0]?.payload.content).toContain("Free text:");
    expect(channel.messages[0]?.thread?.messages[0]?.payload.content).toContain(
      "Use Node, but keep the API transport-agnostic.",
    );

    const submitCustomId = getComponentCustomId(channel.messages[0]?.thread?.messages[2]?.payload.components[0]);
    await client.emitInteraction(createButtonInteraction(submitCustomId, channel.messages[0]?.thread?.messages[2]));
    await expect(resultPromise).resolves.toMatchObject({
      answers: {
        runtime: {
          kind: "text",
          text: "Use Node, but keep the API transport-agnostic.",
        },
      },
    });
  });

  it("resolves submitted answers even when completion cleanup edits fail", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { service, client, channel } = createService({
      ...config,
      discordNotifyMention: "<@1234567890>",
    });
    await service.start();

    try {
      const resultPromise = service.askHuman({ title: "Cleanup", questions: [runtimeQuestion] });
      await waitUntil(() => channel.messages[0]?.thread?.messages.length === 3);

      const thread = channel.messages[0]?.thread;
      const selectCustomId = getComponentCustomId(thread?.messages[0]?.payload.components[0]);
      const submitCustomId = getComponentCustomId(thread?.messages[2]?.payload.components[0]);

      await client.emitInteraction(createSelectInteraction(selectCustomId, ["node"], thread?.messages[0]));
      vi.spyOn(channel.messages[0] as FakeMessage, "edit").mockRejectedValueOnce(new Error("deleted"));

      const submitInteraction = createButtonInteraction(submitCustomId, thread?.messages[2]);
      await client.emitInteraction(submitInteraction);

      await expect(resultPromise).resolves.toMatchObject({
        answers: {
          runtime: {
            kind: "option",
            values: ["node"],
          },
        },
      });
      expect(submitInteraction.followUp).not.toHaveBeenCalled();
      expect(thread?.setArchived).toHaveBeenCalledWith(true, "discord-question-mcp request submitted");
      expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("deleted"));
    } finally {
      consoleError.mockRestore();
    }
  });

  it("does not expose internal session errors for stale components", async () => {
    const { service, client, channel } = createService();
    await service.start();

    service.askHuman({ title: "Stale", questions: [runtimeQuestion] });
    await waitUntil(() => channel.messages[0]?.thread?.messages.length === 3);

    const selectCustomId = getComponentCustomId(channel.messages[0]?.thread?.messages[0]?.payload.components[0]);
    const staleCustomId = selectCustomId.replace(
      /(:select:)([0-9a-f-]{36})(:)/,
      "$100000000-0000-4000-8000-000000000000$3",
    );
    const interaction = createSelectInteraction(staleCustomId, ["node"], channel.messages[0]?.thread?.messages[0]);

    await client.emitInteraction(interaction);

    expect(interaction.reply).toHaveBeenCalledWith({
      content: "This request is no longer active.",
      ephemeral: true,
    });
    expect(interaction.deferUpdate).not.toHaveBeenCalled();
  });

  it("ignores components owned by another local process instance", async () => {
    const { service, client, channel } = createService();
    await service.start();

    service.askHuman({ title: "Foreign instance", questions: [runtimeQuestion] });
    await waitUntil(() => channel.messages[0]?.thread?.messages.length === 3);

    const selectCustomId = getComponentCustomId(channel.messages[0]?.thread?.messages[0]?.payload.components[0]);
    const foreignCustomId = selectCustomId.replace(/^dqm:[^:]+:/, "dqm:foreign1:");
    const interaction = createSelectInteraction(foreignCustomId, ["node"], channel.messages[0]?.thread?.messages[0]);

    await client.emitInteraction(interaction);

    expect(interaction.reply).not.toHaveBeenCalled();
    expect(interaction.deferUpdate).not.toHaveBeenCalled();
  });

  it("rejects a bad question index without message-based recovery", async () => {
    const { service, client, channel } = createService();
    await service.start();

    service.askHuman({ title: "Invalid index", questions: [runtimeQuestion] });
    await waitUntil(() => channel.messages[0]?.thread?.messages.length === 3);

    const textCustomId = getComponentCustomId(channel.messages[0]?.thread?.messages[0]?.payload.components[1]);
    const invalidQuestionCustomId = textCustomId.replace(/:0$/, ":9");
    const interaction = createButtonInteraction(invalidQuestionCustomId, channel.messages[0]?.thread?.messages[0]);

    await client.emitInteraction(interaction);

    expect(interaction.showModal).not.toHaveBeenCalled();
    expect(interaction.reply).toHaveBeenCalledWith({
      content: "This request is no longer active.",
      ephemeral: true,
    });
  });
});

class FakeClient {
  readonly handlers = new Map<string, (interaction: unknown) => Promise<void> | void>();
  readonly login = vi.fn(async () => undefined);
  readonly isReady = vi.fn(() => true);
  readonly destroy = vi.fn();
  readonly channels: { fetch: ReturnType<typeof vi.fn> };

  constructor(channel: FakeChannel) {
    this.channels = {
      fetch: vi.fn(async () => channel),
    };
  }

  on(event: string, handler: (interaction: unknown) => Promise<void> | void): this {
    this.handlers.set(event, handler);
    return this;
  }

  once(event: string, handler: () => void): this {
    this.handlers.set(event, handler);
    return this;
  }

  async emitInteraction(interaction: unknown): Promise<void> {
    const handler = this.handlers.get(Events.InteractionCreate);
    if (!handler) {
      throw new Error("Interaction handler was not registered.");
    }
    await handler(interaction);
  }
}

class FakeChannel {
  readonly messages: FakeMessage[] = [];

  isTextBased(): boolean {
    return true;
  }

  async send(payload: unknown): Promise<FakeMessage> {
    const message = new FakeMessage(payload);
    this.messages.push(message);
    return message;
  }
}

class FakeThread {
  readonly messages: FakeMessage[] = [];
  archived = false;
  readonly setArchived = vi.fn(async (archived = true, _reason?: string): Promise<this> => {
    this.archived = archived;
    return this;
  });

  constructor(readonly options: unknown) {}

  async send(payload: unknown): Promise<FakeMessage> {
    const message = new FakeMessage(payload);
    this.messages.push(message);
    return message;
  }
}

type SentPayload = {
  content?: string;
  components: unknown[];
};

class FakeMessage {
  static nextId = 1;

  readonly edits: SentPayload[] = [];
  readonly id = `message-${FakeMessage.nextId++}`;
  thread?: FakeThread;

  payload: SentPayload;

  constructor(payload: unknown) {
    this.payload = normalizePayload(payload);
  }

  async edit(payload: unknown): Promise<this> {
    const normalized = normalizePayload(payload);
    this.payload = normalized;
    this.edits.push(normalized);
    return this;
  }

  async startThread(options: unknown): Promise<FakeThread> {
    this.thread = new FakeThread(options);
    return this.thread;
  }
}

function createService(serviceConfig: DiscordQuestionConfig = config): {
  service: DiscordQuestionService;
  client: FakeClient;
  channel: FakeChannel;
} {
  const channel = new FakeChannel();
  const client = new FakeClient(channel);
  const service = new DiscordQuestionService(serviceConfig, client as never);
  return { service, client, channel };
}

function normalizePayload(payload: unknown): SentPayload {
  const record = payload as { content?: string; components?: unknown[] };
  const normalized: SentPayload = {
    components: record.components ?? [],
  };
  if (record.content !== undefined) {
    normalized.content = record.content;
  }
  return normalized;
}

function createSelectInteraction(customId: string, values: string[], message?: FakeMessage): Record<string, unknown> {
  return {
    customId,
    message,
    values,
    deferred: false,
    replied: false,
    isMessageComponent: () => true,
    isModalSubmit: () => false,
    isStringSelectMenu: () => true,
    isButton: () => false,
    isRepliable: () => true,
    deferUpdate: vi.fn(async () => undefined),
    reply: vi.fn(async () => undefined),
    followUp: vi.fn(async () => undefined),
  };
}

function createButtonInteraction(customId: string, message?: FakeMessage): Record<string, unknown> {
  return {
    customId,
    message,
    deferred: false,
    replied: false,
    isMessageComponent: () => true,
    isModalSubmit: () => false,
    isStringSelectMenu: () => false,
    isButton: () => true,
    isRepliable: () => true,
    showModal: vi.fn(async () => undefined),
    deferUpdate: vi.fn(async () => undefined),
    reply: vi.fn(async () => undefined),
    followUp: vi.fn(async () => undefined),
  };
}

function createModalInteraction(customId: string, text: string): Record<string, unknown> {
  return {
    customId,
    deferred: false,
    replied: false,
    fields: {
      getTextInputValue: vi.fn(() => text),
    },
    isMessageComponent: () => false,
    isModalSubmit: () => true,
    isStringSelectMenu: () => false,
    isButton: () => false,
    isRepliable: () => true,
    deferUpdate: vi.fn(async () => undefined),
    reply: vi.fn(async () => undefined),
    followUp: vi.fn(async () => undefined),
  };
}

function getComponentCustomId(row: unknown): string {
  const json = toJson(row);
  const customId = json.components[0]?.custom_id;
  if (!customId) {
    throw new Error("Component custom_id was not found.");
  }
  return customId;
}

function getModalCustomId(modal: unknown): string {
  const json = toJson(modal);
  if (!json.custom_id) {
    throw new Error("Modal custom_id was not found.");
  }
  return json.custom_id;
}

function getComponentDisabled(row: unknown): boolean {
  const json = toJson(row);
  const disabled = json.components[0]?.disabled;
  if (disabled === undefined) {
    throw new Error("Component disabled state was not found.");
  }
  return disabled;
}

type ActionRowJson = {
  custom_id?: string;
  components: Array<{
    custom_id?: string;
    disabled?: boolean;
  }>;
};

function toJson(value: unknown): ActionRowJson {
  if (value && typeof value === "object" && "toJSON" in value && typeof value.toJSON === "function") {
    return value.toJSON() as ActionRowJson;
  }
  return value as ActionRowJson;
}

async function waitUntil(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    if (predicate()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  throw new Error("Condition was not met.");
}

function requireValue<T>(value: T | null | undefined, name: string): T {
  if (value == null) {
    throw new Error(`${name} was not found.`);
  }
  return value;
}
