import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import type { AiOutcome } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db";

// The only file that calls the model (D48).
export const MODEL = "claude-haiku-5-5";
export const TIMEOUT_MS = 5_000;
export const MAX_CALLS_PER_MOCK = 20;
export const MAX_CALLS_PER_DAY = 200; // across all mocks, over the last 24 hours
// The last calls of a mock's 20 are kept for what is written about the draft itself (D62, D63): up to
// 2 round commentaries, the grade notes and the recap. Replies and CPU offers stop this many short of
// the cap, so a mock with many trades still gets all of them.
export const CALLS_RESERVED_FOR_END = 4;
const MAX_REPLY_TOKENS = 300;
const DAY_MS = 24 * 60 * 60 * 1000;

// `<T>` is a generic: a type the caller fills in. The schema says what a `T` looks like, and the
// compiler then knows that `fallback` and the return value have that same shape.
export type Ask<T> = {
  mockId: string;
  purpose: string; // which feature is asking, saved with the call
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  fallback: T;
  // Longest reply allowed. Leave it out for the usual short answer; a call that writes one line per
  // team asks for more, since a reply cut off at the limit is unusable JSON.
  maxTokens?: number;
  // True for what is written about the draft itself: round commentary, grade notes and the recap. Those
  // calls may use the calls kept back for them; everything else stops `CALLS_RESERVED_FOR_END` short of the per-mock cap.
  endOfDraft?: boolean;
};

type Answer<T> = { outcome: AiOutcome; value: T; inputTokens?: number; outputTokens?: number };

// Returns the model's answer, or `fallback` if there is no usable one. It never throws: callers
// use it after their data is saved, where an error would look like the save had failed.
export async function askClaude<T>(ask: Ask<T>): Promise<T> {
  // The SDK reads the key from this variable itself. Tests and CI run without one.
  if (!process.env.ANTHROPIC_API_KEY) return ask.fallback;

  const callId = await reserveCall(ask.mockId, ask.purpose, ask.endOfDraft === true);
  if (callId === null) return ask.fallback;

  const started = Date.now();
  const { value, ...log } = await callModel(ask);
  await finishCall(callId, { ...log, durationMs: Date.now() - started });
  return value;
}

// Checks both caps, then writes the row BEFORE the call, so that requests arriving while this one
// waits for the model already count it. Null means do not call.
async function reserveCall(mockId: string, purpose: string, endOfDraft: boolean): Promise<string | null> {
  try {
    const [forMock, forDay] = await Promise.all([
      prisma.aiCall.count({ where: { mockId } }),
      prisma.aiCall.count({ where: { createdAt: { gte: new Date(Date.now() - DAY_MS) } } }),
    ]);
    // Only the per-mock cap has a reserve. The daily cap protects the bill and has none.
    const mockLimit = endOfDraft ? MAX_CALLS_PER_MOCK : MAX_CALLS_PER_MOCK - CALLS_RESERVED_FOR_END;
    if (forMock >= mockLimit || forDay >= MAX_CALLS_PER_DAY) return null;

    const row = await prisma.aiCall.create({ data: { mockId, purpose, model: MODEL }, select: { id: true } });
    return row.id;
  } catch (error) {
    // A cap that cannot be checked is treated as reached.
    console.error("could not record an AI call, so it was skipped", error);
    return null;
  }
}

async function callModel<T>(ask: Ask<T>): Promise<Answer<T>> {
  try {
    // No retries: a second attempt would double how long the user waits.
    const client = new Anthropic({ timeout: TIMEOUT_MS, maxRetries: 0 });
    const response = await client.messages.create({
      model: MODEL,
      // `??` uses the right side only when the left is undefined (or null), like Python's `x if x is not None else y`.
      max_tokens: ask.maxTokens ?? MAX_REPLY_TOKENS,
      // Thinking would use up the reply limit and add delay, for a two-sentence answer.
      thinking: { type: "disabled" },
      // Asks the API for JSON in the schema's shape. It is still checked below.
      output_config: { format: zodOutputFormat(ask.schema) },
      system: ask.system,
      messages: [{ role: "user", content: ask.prompt }],
    });

    const tokens = { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens };
    const unusable = (outcome: AiOutcome): Answer<T> => ({ outcome, value: ask.fallback, ...tokens });

    if (response.stop_reason === "refusal") return unusable("REFUSAL");
    // Any other ending, such as hitting `max_tokens`, can leave the JSON cut off.
    if (response.stop_reason !== "end_turn") return unusable("INVALID");

    const text = response.content.find((block) => block.type === "text")?.text;
    const parsed = ask.schema.safeParse(parseJson(text));
    if (!parsed.success) return unusable("INVALID");

    return { outcome: "OK", value: parsed.data, ...tokens };
  } catch (error) {
    const timedOut = error instanceof Anthropic.APIConnectionTimeoutError;
    console.error("AI call failed", error instanceof Error ? error.message : error);
    return { outcome: timedOut ? "TIMEOUT" : "ERROR", value: ask.fallback };
  }
}

// `JSON.parse` throws on bad input; undefined then fails the schema check like any other bad reply.
function parseJson(text: string | undefined): unknown {
  try {
    return JSON.parse(text ?? "");
  } catch {
    return undefined;
  }
}

// A logging failure must not lose an answer that already arrived. The row stays PENDING.
async function finishCall(id: string, data: Omit<Answer<unknown>, "value"> & { durationMs: number }) {
  try {
    await prisma.aiCall.update({ where: { id }, data });
  } catch (error) {
    console.error("could not finish the AI call log", error);
  }
}
