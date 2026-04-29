import { randomUUID } from "node:crypto";
import {
  type ButtonInteraction,
  Client,
  Events,
  GatewayIntentBits,
  type Interaction,
  type Message,
  type MessageCreateOptions,
  type ModalSubmitInteraction,
  type PublicThreadChannel,
  type StringSelectMenuInteraction,
  type TextBasedChannel,
  ThreadAutoArchiveDuration,
} from "discord.js";
import type { DiscordQuestionConfig } from "./config.js";
import { type ParsedCustomId, parseCustomId } from "./discord/custom-id.js";
import { DiscordQuestionUi, TEXT_INPUT_CUSTOM_ID } from "./discord/question-ui.js";
import { type QuestionSession, QuestionSessionError } from "./question-session.js";
import { QuestionRequestManager } from "./request-manager.js";
import type { AskHumanInput, AskHumanResult, QuestionInput } from "./schema.js";

const INACTIVE_REQUEST_MESSAGE = "This request is no longer active.";
const SUPPRESS_MENTIONS = { parse: [] } as const;

type PostedRequest = {
  questions: Message[];
  starter: Message;
  submit: Message;
  thread: PublicThreadChannel<false>;
};

type SendableTextChannel = TextBasedChannel & {
  send(options: string | MessageCreateOptions): Promise<Message>;
};

type QuestionContext = {
  question: QuestionInput;
  session: QuestionSession;
};

export class DiscordQuestionService {
  private readonly client: Client;
  private readonly manager = new QuestionRequestManager();
  private readonly postedRequests = new Map<string, PostedRequest>();
  private readonly instanceId = randomUUID();
  private readonly ui: DiscordQuestionUi;
  private channel?: SendableTextChannel;

  constructor(
    private readonly config: DiscordQuestionConfig,
    client?: Client,
  ) {
    this.client =
      client ??
      new Client({
        intents: [GatewayIntentBits.Guilds],
      });
    this.ui = new DiscordQuestionUi(this.instanceId, this.config.discordNotifyMention);

    this.client.on(Events.InteractionCreate, (interaction) => {
      void this.handleInteraction(interaction);
    });
  }

  async start(): Promise<void> {
    await this.client.login(this.config.discordBotToken);
    await this.waitUntilReady();

    const channel = await this.client.channels.fetch(this.config.discordChannelId);
    if (!channel?.isTextBased() || !("send" in channel)) {
      throw new Error(`Discord channel is not text-based or was not found: ${this.config.discordChannelId}`);
    }

    this.channel = channel as SendableTextChannel;
  }

  destroy(): void {
    this.client.destroy();
  }

  async askHuman(input: AskHumanInput): Promise<AskHumanResult> {
    const { session, promise } = this.manager.create(input);
    try {
      await this.postRequest(session);
    } catch (error) {
      this.manager.discard(session.sessionId);
      this.postedRequests.delete(session.sessionId);
      throw error;
    }
    return promise;
  }

  private async waitUntilReady(): Promise<void> {
    if (this.client.isReady()) {
      return;
    }

    await new Promise<void>((resolve) => {
      this.client.once(Events.ClientReady, () => resolve());
    });
  }

  private async postRequest(session: QuestionSession): Promise<void> {
    const channel = this.requireChannel();
    const starter = await channel.send({
      content: this.ui.formatStarter(session),
    });
    const thread = await starter.startThread({
      name: this.ui.formatThreadName(session),
      autoArchiveDuration: ThreadAutoArchiveDuration.OneDay,
      reason: "discord-question-mcp human question request",
    });

    const questionMessages: Message[] = [];
    for (let index = 0; index < session.questions.length; index += 1) {
      const message = await thread.send({
        allowedMentions: SUPPRESS_MENTIONS,
        content: this.ui.formatQuestion(session, index),
        components: this.ui.buildQuestionRows(session, index, false),
      });
      questionMessages.push(message);

      await thread.send({
        content: this.ui.formatQuestionSpacer(),
      });
    }

    const submit = await thread.send({
      components: [this.ui.buildSubmitRow(session, false)],
    });

    this.postedRequests.set(session.sessionId, {
      questions: questionMessages,
      starter,
      submit,
      thread,
    });
  }

  private requireChannel(): SendableTextChannel {
    if (!this.channel) {
      throw new Error("Discord service has not been started.");
    }
    return this.channel;
  }

  private async handleInteraction(interaction: Interaction): Promise<void> {
    const parsed = parseCustomId(
      interaction.isMessageComponent() || interaction.isModalSubmit() ? interaction.customId : "",
    );
    if (!parsed || parsed.instanceId !== this.instanceId) {
      return;
    }

    try {
      await this.handleParsedInteraction(interaction, parsed);
    } catch (error) {
      await this.reportInteractionError(interaction, error);
    }
  }

  private async handleParsedInteraction(interaction: Interaction, parsed: ParsedCustomId): Promise<void> {
    if (parsed.action === "select" && interaction.isStringSelectMenu()) {
      await this.handleSelect(interaction, parsed);
      return;
    }

    if (parsed.action === "text" && interaction.isButton()) {
      await this.handleTextButton(interaction, parsed);
      return;
    }

    if (parsed.action === "modal" && interaction.isModalSubmit()) {
      await this.handleTextModal(interaction, parsed);
      return;
    }

    if (parsed.action === "submit" && interaction.isButton()) {
      await this.handleSubmit(interaction, parsed);
    }
  }

  private async handleSelect(
    interaction: StringSelectMenuInteraction,
    parsed: Extract<ParsedCustomId, { action: "select" }>,
  ): Promise<void> {
    const context = this.getQuestionContext(parsed.sessionId, parsed.questionIndex);
    if (!context) {
      await replyEphemeral(interaction, INACTIVE_REQUEST_MESSAGE);
      return;
    }

    this.manager.answer(parsed.sessionId, parsed.questionIndex, {
      kind: "option",
      values: interaction.values,
    });
    await interaction.deferUpdate();
    await this.refreshRequestUi(context.session, parsed.questionIndex);
  }

  private async handleTextButton(
    interaction: ButtonInteraction,
    parsed: Extract<ParsedCustomId, { action: "text" }>,
  ): Promise<void> {
    const context = this.getQuestionContext(parsed.sessionId, parsed.questionIndex);
    if (!context) {
      await replyEphemeral(interaction, INACTIVE_REQUEST_MESSAGE);
      return;
    }

    await interaction.showModal(this.ui.buildTextModal(parsed.sessionId, parsed.questionIndex, context.question));
  }

  private async handleTextModal(
    interaction: ModalSubmitInteraction,
    parsed: Extract<ParsedCustomId, { action: "modal" }>,
  ): Promise<void> {
    const context = this.getQuestionContext(parsed.sessionId, parsed.questionIndex);
    if (!context) {
      await replyEphemeral(interaction, INACTIVE_REQUEST_MESSAGE);
      return;
    }

    this.manager.answer(parsed.sessionId, parsed.questionIndex, {
      kind: "text",
      text: interaction.fields.getTextInputValue(TEXT_INPUT_CUSTOM_ID),
    });
    await interaction.deferUpdate();
    await this.refreshRequestUi(context.session, parsed.questionIndex);
  }

  private async handleSubmit(
    interaction: ButtonInteraction,
    parsed: Extract<ParsedCustomId, { action: "submit" }>,
  ): Promise<void> {
    const session = this.manager.get(parsed.sessionId);
    if (!session) {
      await replyEphemeral(interaction, INACTIVE_REQUEST_MESSAGE);
      return;
    }

    if (!session.canSubmit()) {
      await replyEphemeral(interaction, `Missing answers: ${session.missingQuestionIds().join(", ")}`);
      return;
    }

    await interaction.deferUpdate();
    const posted = this.requirePostedRequest(parsed.sessionId);
    this.manager.submit(parsed.sessionId);
    this.postedRequests.delete(parsed.sessionId);
    await this.cleanupSubmittedRequest(session, posted);
  }

  private getQuestionContext(sessionId: string, questionIndex: number): QuestionContext | undefined {
    const session = this.manager.get(sessionId);
    const question = session?.questions[questionIndex];
    if (!session || !question) {
      return undefined;
    }
    return { question, session };
  }

  private async refreshRequestUi(session: QuestionSession, questionIndex: number): Promise<void> {
    const posted = this.requirePostedRequest(session.sessionId);
    const questionMessage = posted.questions[questionIndex];
    if (!questionMessage) {
      throw new QuestionSessionError(INACTIVE_REQUEST_MESSAGE);
    }

    await Promise.all([
      posted.submit.edit({
        components: [this.ui.buildSubmitRow(session, false)],
      }),
      questionMessage.edit({
        allowedMentions: SUPPRESS_MENTIONS,
        content: this.ui.formatQuestion(session, questionIndex),
        components: this.ui.buildQuestionRows(session, questionIndex, false),
      }),
    ]);
  }

  private async cleanupSubmittedRequest(session: QuestionSession, posted: PostedRequest): Promise<void> {
    await this.disableRequestUi(session, posted);
    await this.archiveThread(posted);
  }

  private async disableRequestUi(session: QuestionSession, posted: PostedRequest): Promise<void> {
    const results = await Promise.allSettled([
      posted.starter.edit({
        content: this.ui.formatStarterWithoutMention(session),
      }),
      posted.submit.edit({
        components: [this.ui.buildSubmitRow(session, true)],
      }),
      ...posted.questions.map((message, index) =>
        message.edit({
          allowedMentions: SUPPRESS_MENTIONS,
          content: this.ui.formatQuestion(session, index),
          components: this.ui.buildQuestionRows(session, index, true),
        }),
      ),
    ]);

    for (const result of results) {
      if (result.status === "rejected") {
        this.reportCleanupError(result.reason);
      }
    }
  }

  private async archiveThread(posted: PostedRequest): Promise<void> {
    try {
      await posted.thread.setArchived(true, "discord-question-mcp request submitted");
    } catch (error) {
      this.reportCleanupError(error);
    }
  }

  private reportCleanupError(error: unknown): void {
    if (error instanceof Error) {
      console.error(error.stack ?? error.message);
      return;
    }

    console.error(String(error));
  }

  private requirePostedRequest(sessionId: string): PostedRequest {
    const posted = this.postedRequests.get(sessionId);
    if (!posted) {
      throw new QuestionSessionError(INACTIVE_REQUEST_MESSAGE);
    }
    return posted;
  }

  private async reportInteractionError(interaction: Interaction, error: unknown): Promise<void> {
    const message = error instanceof QuestionSessionError || error instanceof Error ? error.message : "Unknown error";

    if (interaction.isRepliable()) {
      if (interaction.replied || interaction.deferred) {
        await interaction.followUp({
          content: message,
          ephemeral: true,
        });
      } else {
        await interaction.reply({
          content: message,
          ephemeral: true,
        });
      }
      return;
    }

    console.error(message);
  }
}

async function replyEphemeral(interaction: Interaction, content: string): Promise<void> {
  if (!interaction.isRepliable()) {
    return;
  }

  if (interaction.replied || interaction.deferred) {
    await interaction.followUp({
      content,
      ephemeral: true,
    });
    return;
  }

  await interaction.reply({
    content,
    ephemeral: true,
  });
}
