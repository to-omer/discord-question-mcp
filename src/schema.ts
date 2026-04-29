import { z } from "zod";

export const QUESTION_TYPES = ["single_select", "multi_select"] as const;

export const optionSchema = z
  .object({
    value: z.string().min(1).max(100),
    label: z.string().min(1).max(100),
    description: z.string().min(1).max(1_000).optional(),
  })
  .strict();

export const questionSchema = z
  .object({
    id: z.string().min(1).max(100),
    prompt: z.string().min(1).max(1_500),
    type: z.enum(QUESTION_TYPES),
    options: z.array(optionSchema).min(1).max(25),
  })
  .strict();

export const askHumanInputSchema = z
  .object({
    title: z.string().min(1).max(200).optional(),
    questions: z.array(questionSchema).min(1).max(25),
  })
  .strict()
  .superRefine((input, ctx) => {
    const questionIds = new Set<string>();

    input.questions.forEach((question, questionIndex) => {
      if (questionIds.has(question.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["questions", questionIndex, "id"],
          message: `Duplicate question id: ${question.id}`,
        });
      }
      questionIds.add(question.id);

      const optionValues = new Set<string>();
      question.options.forEach((option, optionIndex) => {
        if (optionValues.has(option.value)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["questions", questionIndex, "options", optionIndex, "value"],
            message: `Duplicate option value: ${option.value}`,
          });
        }
        optionValues.add(option.value);
      });
    });
  });

export type OptionInput = z.infer<typeof optionSchema>;
export type QuestionInput = z.infer<typeof questionSchema>;
export type AskHumanInput = z.infer<typeof askHumanInputSchema>;

export const answerSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("option"),
    values: z.array(z.string()).min(1),
  }),
  z.object({
    kind: z.literal("text"),
    text: z.string().min(1),
  }),
]);

export const askHumanResultSchema = z.object({
  answers: z.record(z.string(), answerSchema),
  submittedAt: z.string().min(1),
});

export type Answer = z.infer<typeof answerSchema>;
export type AskHumanResult = z.infer<typeof askHumanResultSchema>;
