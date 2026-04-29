import { describe, expect, it } from "vitest";
import { buildCustomId, DISCORD_CUSTOM_ID_MAX_LENGTH, parseCustomId } from "../../src/discord/custom-id.js";

const instanceId = "abcdefgh";
const sessionId = "00000000-0000-4000-8000-000000000000";

describe("Discord custom IDs", () => {
  it("round-trips submit IDs", () => {
    const customId = buildCustomId({
      action: "submit",
      instanceId,
      sessionId,
    });

    expect(customId.length).toBeLessThanOrEqual(DISCORD_CUSTOM_ID_MAX_LENGTH);
    expect(parseCustomId(customId)).toEqual({
      action: "submit",
      instanceId,
      sessionId,
    });
  });

  it("round-trips question component IDs", () => {
    const customId = buildCustomId({
      action: "select",
      instanceId,
      sessionId,
      questionIndex: 12,
    });

    expect(customId.length).toBeLessThanOrEqual(DISCORD_CUSTOM_ID_MAX_LENGTH);
    expect(parseCustomId(customId)).toEqual({
      action: "select",
      instanceId,
      questionIndex: 12,
      sessionId,
    });
  });

  it("rejects malformed IDs instead of inferring state", () => {
    expect(parseCustomId("other:select:0")).toBeUndefined();
    expect(parseCustomId(`dqm:${instanceId}:select:${sessionId}:bad`)).toBeUndefined();
    expect(parseCustomId(`dqm:${instanceId}:select:${sessionId}:1bad`)).toBeUndefined();
    expect(parseCustomId(`dqm:${instanceId}:select:${sessionId}:-1`)).toBeUndefined();
    expect(parseCustomId(`dqm:${instanceId}:submit:${sessionId}:0`)).toBeUndefined();
  });

  it("enforces Discord's custom_id length limit", () => {
    expect(() =>
      buildCustomId({
        action: "submit",
        instanceId: "x".repeat(80),
        sessionId,
      }),
    ).toThrow(`Discord custom_id exceeds ${DISCORD_CUSTOM_ID_MAX_LENGTH} characters.`);
    expect(parseCustomId("x".repeat(DISCORD_CUSTOM_ID_MAX_LENGTH + 1))).toBeUndefined();
  });
});
