import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { createMcpServer } from "../src/mcp-server.js";
import type { AskHumanInput, AskHumanResult } from "../src/schema.js";

const input: AskHumanInput = {
  questions: [
    {
      id: "decision",
      prompt: "Pick one",
      type: "single_select",
      options: [{ value: "yes", label: "Yes" }],
    },
  ],
};

describe("createMcpServer", () => {
  it("keeps ask_human pending until the underlying answer promise resolves", async () => {
    let releaseAnswer: (() => void) | undefined;
    const expectedResult: AskHumanResult = {
      answers: {
        decision: {
          kind: "option",
          values: ["yes"],
        },
      },
      submittedAt: "2026-04-29T00:00:00.000Z",
    };

    const server = createMcpServer(async () => {
      await new Promise<void>((resolve) => {
        releaseAnswer = resolve;
      });
      return expectedResult;
    });

    const client = new Client({
      name: "test-client",
      version: "0.1.0",
    });

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    try {
      let settled = false;
      const call = client
        .callTool({
          name: "ask_human",
          arguments: input,
        })
        .then((result) => {
          settled = true;
          return result;
        });

      await waitUntil(() => releaseAnswer !== undefined);
      expect(settled).toBe(false);

      releaseAnswer?.();

      const result = await call;
      const content = result.content as Array<{ type: string; text?: string }>;
      expect(content[0]).toMatchObject({
        type: "text",
        text: "Human answers submitted.",
      });
      expect(result.structuredContent).toEqual(expectedResult);
      expect(settled).toBe(true);
    } finally {
      await Promise.allSettled([client.close(), server.close()]);
    }
  });
});

async function waitUntil(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    if (predicate()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  throw new Error("Condition was not met.");
}
