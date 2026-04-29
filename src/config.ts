export type DiscordQuestionConfig = {
  discordBotToken: string;
  discordChannelId: string;
  discordNotifyMention?: string;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): DiscordQuestionConfig {
  const discordBotToken = env.DISCORD_BOT_TOKEN;
  const discordChannelId = env.DISCORD_CHANNEL_ID;

  const missing: string[] = [];
  if (!discordBotToken) {
    missing.push("DISCORD_BOT_TOKEN");
  }
  if (!discordChannelId) {
    missing.push("DISCORD_CHANNEL_ID");
  }

  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
  }

  const config: DiscordQuestionConfig = {
    discordBotToken: discordBotToken as string,
    discordChannelId: discordChannelId as string,
  };
  const discordNotifyMention = env.DISCORD_NOTIFY_MENTION;
  if (discordNotifyMention) {
    config.discordNotifyMention = discordNotifyMention;
  }

  return config;
}
