/**
 * Agent loop: conversational UI + LLM function calling + programmatic
 * editing engine.
 *
 * Sends the conversation to /api/llm/tool-plan, executes any returned tool
 * calls against the live editor, feeds the results back as `tool` messages,
 * and repeats until the LLM produces a final answer (or the round cap hits).
 */

import { aiClient, AIClientError } from "@/lib/ai-client";
import { executeToolCall } from "@/lib/ai/editor-tools";
import type {
	AgentChatMessage,
	AgentRunResult,
	ToolCallOutcome,
} from "@/types/ai";

const MAX_ROUNDS = 6;
const MAX_HISTORY_MESSAGES = 12;

/** True when the backend predates the tool-plan endpoint — caller should fall back. */
export function isToolPlanUnavailable(error: unknown): boolean {
	return error instanceof AIClientError && error.statusCode === 404;
}

export async function runEditingAgent({
	userMessage,
	history,
}: {
	userMessage: string;
	history: AgentChatMessage[];
}): Promise<AgentRunResult> {
	const messages: AgentChatMessage[] = [
		...history.slice(-MAX_HISTORY_MESSAGES),
		{ role: "user", content: userMessage },
	];

	const toolOutcomes: ToolCallOutcome[] = [];
	const interimNotes: string[] = [];
	let truncated = false;

	for (let round = 0; round < MAX_ROUNDS; round++) {
		const plan = await aiClient.planToolCalls({ messages });

		if (plan.tool_calls.length === 0) {
			return {
				message: plan.message || interimNotes.at(-1) || "Done.",
				toolOutcomes,
				truncated,
			};
		}

		if (plan.message) interimNotes.push(plan.message);

		// Echo the assistant turn, then append one tool result per call.
		messages.push({
			role: "assistant",
			content: plan.message || `Calling ${plan.tool_calls.length} tool(s).`,
		});

		for (const call of plan.tool_calls) {
			const outcome = await executeToolCall(call);
			toolOutcomes.push(outcome);
			messages.push({
				role: "tool",
				content: JSON.stringify({
					tool: outcome.name,
					ok: outcome.ok,
					result: outcome.result.slice(0, 4000),
				}),
			});
		}
	}

	truncated = true;
	return {
		message:
			interimNotes.at(-1) ||
			`Ran ${toolOutcomes.length} tool call(s); stopped at the iteration limit.`,
		toolOutcomes,
		truncated,
	};
}
