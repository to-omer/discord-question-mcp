---
name: grill-me
description: Interview the user relentlessly about a plan or design until reaching shared understanding, resolving each branch of the decision tree. Use when user wants to stress-test a plan, get grilled on their design, or mentions "grill me".
---

Interview me relentlessly about every aspect of this plan until we reach a shared understanding. Walk down each branch of the design tree, resolving dependencies between decisions one-by-one. For each question, provide your recommended answer.

Use the `ask_human` tool from `discord-question-mcp` to ask the questions. Batch related questions in one call when useful; each question must include concrete options, and free text is always available. Write each option `description` with enough context to choose: include the practical impact, tradeoff, or when to pick it instead of restating the label.

If a question can be answered by exploring the codebase, explore the codebase instead.
