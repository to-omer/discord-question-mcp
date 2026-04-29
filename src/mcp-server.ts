import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { type AskHumanInput, type AskHumanResult, askHumanInputSchema, askHumanResultSchema } from "./schema.js";

export type AskHuman = (input: AskHumanInput) => Promise<AskHumanResult>;

export function createMcpServer(askHuman: AskHuman): McpServer {
  const server = new McpServer({
    name: "discord-question-mcp",
    version: "0.1.0",
  });

  server.registerTool(
    "ask_human",
    {
      title: "Post questions to Discord",
      description: "Post questions to the configured Discord channel for humans to answer.",
      inputSchema: askHumanInputSchema,
      outputSchema: askHumanResultSchema,
    },
    async (input) => {
      const result = await askHuman(input);
      return {
        structuredContent: result,
        content: [
          {
            type: "text",
            text: "Human answers submitted.",
          },
        ],
      };
    },
  );

  return server;
}
