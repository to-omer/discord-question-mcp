import {
  ActionRowBuilder,
  type APIModalInteractionResponseCallbackData,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  TextInputStyle,
} from "discord.js";
import type { QuestionSession } from "../question-session.js";
import type { QuestionInput } from "../schema.js";
import { buildCustomId } from "./custom-id.js";

export const TEXT_INPUT_CUSTOM_ID = "answer";

const QUESTION_SPACER_CONTENT = "\u200b\n\u200b";

export class DiscordQuestionUi {
  constructor(
    private readonly instanceId: string,
    private readonly notifyMention?: string,
  ) {}

  formatStarter(session: QuestionSession): string {
    const lines: string[] = [];

    if (this.notifyMention) {
      lines.push(this.notifyMention);
    }

    lines.push(formatTitle(session));

    return lines.join("\n\n");
  }

  formatStarterWithoutMention(session: QuestionSession): string {
    return formatTitle(session);
  }

  formatThreadName(session: QuestionSession): string {
    return truncate(session.input.title ?? "Human input requested", 100);
  }

  formatQuestionSpacer(): string {
    return QUESTION_SPACER_CONTENT;
  }

  formatQuestion(session: QuestionSession, questionIndex: number): string {
    const question = requireQuestion(session, questionIndex);
    const answer = session.getAnswer(question.id);
    const optionDetails = question.options
      .filter((option) => option.description)
      .map((option) => `- ${option.label}: ${option.description}`)
      .join("\n");
    const lines = [`**Q${questionIndex + 1}. ${question.prompt}**`];

    if (optionDetails) {
      lines.push("", optionDetails);
    }

    if (answer?.kind === "text") {
      lines.push("", "Free text:", truncate(answer.text, 800));
    }

    return truncate(lines.join("\n"), 1_900);
  }

  buildSubmitRow(session: QuestionSession, disabled: boolean): ActionRowBuilder<ButtonBuilder> {
    return new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(
          buildCustomId({
            action: "submit",
            instanceId: this.instanceId,
            sessionId: session.sessionId,
          }),
        )
        .setLabel("Submit")
        .setStyle(ButtonStyle.Success)
        .setDisabled(disabled || !session.canSubmit()),
    );
  }

  buildQuestionRows(
    session: QuestionSession,
    questionIndex: number,
    disabled: boolean,
  ): [ActionRowBuilder<StringSelectMenuBuilder>, ActionRowBuilder<ButtonBuilder>] {
    const question = requireQuestion(session, questionIndex);
    const currentAnswer = session.getAnswer(question.id);
    const currentValues = currentAnswer?.kind === "option" ? new Set(currentAnswer.values) : new Set<string>();
    const select = new StringSelectMenuBuilder()
      .setCustomId(
        buildCustomId({
          action: "select",
          instanceId: this.instanceId,
          sessionId: session.sessionId,
          questionIndex,
        }),
      )
      .setPlaceholder(question.type === "single_select" ? "Choose one option" : "Choose one or more options")
      .setMinValues(1)
      .setMaxValues(question.type === "single_select" ? 1 : question.options.length)
      .setDisabled(disabled)
      .setOptions(
        question.options.map((option) => {
          const builder = new StringSelectMenuOptionBuilder()
            .setLabel(option.label)
            .setValue(option.value)
            .setDefault(currentValues.has(option.value));

          if (option.description) {
            builder.setDescription(truncate(option.description, 100));
          }

          return builder;
        }),
      );

    return [
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select),
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(
            buildCustomId({
              action: "text",
              instanceId: this.instanceId,
              sessionId: session.sessionId,
              questionIndex,
            }),
          )
          .setLabel("Free text")
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(disabled),
      ),
    ];
  }

  buildTextModal(
    sessionId: string,
    questionIndex: number,
    question: QuestionInput,
  ): APIModalInteractionResponseCallbackData {
    return {
      custom_id: buildCustomId({
        action: "modal",
        instanceId: this.instanceId,
        sessionId,
        questionIndex,
      }),
      title: `Answer Q${questionIndex + 1}`,
      components: [
        {
          type: ComponentType.Label,
          label: truncate(question.prompt, 45),
          component: {
            type: ComponentType.TextInput,
            custom_id: TEXT_INPUT_CUSTOM_ID,
            style: TextInputStyle.Paragraph,
            min_length: 1,
            max_length: 4_000,
            required: true,
          },
        },
      ],
    };
  }
}

function formatTitle(session: QuestionSession): string {
  return `**${session.input.title ?? "Human input requested"}**`;
}

function requireQuestion(session: QuestionSession, questionIndex: number): QuestionInput {
  const question = session.questions[questionIndex];
  if (!question) {
    throw new Error(`Unknown question index: ${questionIndex}`);
  }
  return question;
}

function truncate(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }

  const suffix = "...";
  if (maxLength <= suffix.length) {
    return value.slice(0, maxLength);
  }

  return `${value.slice(0, maxLength - suffix.length)}${suffix}`;
}
