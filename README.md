# discord-question-mcp

Local stdio MCP server that posts questions to Discord for humans to answer. `ask_human` creates a question thread in a fixed channel with select controls, free-text modals, and a Submit button.

## Requirements

- Node.js 22+
- Discord bot token
- Target Discord channel ID
- Bot permissions: View Channel, Send Messages, Create Public Threads, Send Messages in Threads

```bash
export DISCORD_BOT_TOKEN="your bot token"
export DISCORD_CHANNEL_ID="target channel id"
export DISCORD_NOTIFY_MENTION="<@1234567890>" # optional
```

## MCP Config

```json
{
  "mcpServers": {
    "discord-question": {
      "command": "npx",
      "args": ["github:to-omer/discord-question-mcp"],
      "env": {
        "DISCORD_BOT_TOKEN": "your bot token",
        "DISCORD_CHANNEL_ID": "target channel id",
        "DISCORD_NOTIFY_MENTION": "<@1234567890>"
      }
    }
  }
}
```

## Tool

`ask_human` input:

```json
{
  "title": "Implementation decision",
  "questions": [
    {
      "id": "storage",
      "prompt": "Where should answers be stored?",
      "type": "single_select",
      "options": [
        { "value": "memory", "label": "Memory only" },
        { "value": "sqlite", "label": "SQLite" }
      ]
    }
  ]
}
```

All questions are required. Question type is `single_select` or `multi_select`; free-text answers are always available in Discord.

## Grill Me Skill

`skills/grill-me/SKILL.md` adapts [Matt Pocock's grill-me skill](https://github.com/mattpocock/skills/blob/62f43a18177be6ec82da242e59ffbc490a4c22ea/skills/productivity/grill-me/SKILL.md) to use this MCP.
