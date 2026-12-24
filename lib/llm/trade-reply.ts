import { z } from "zod";
import type { Persona } from "@/generated/prisma/enums";
import { askClaude } from "@/lib/llm/client";
import { gmMemory, type PastOffer } from "@/lib/llm/gm-memory";
import { pickName } from "@/lib/trades/future-picks";
import { pickValue, type TradeOffer } from "@/lib/trades/trades";

// Everything the reply is written from. All of it was checked or computed by the server; the user
// only ticks boxes, so none of it is free text.
export type TradeFacts = TradeOffer & {
  mockId: string;
  persona: Persona;
  accepted: boolean;
  cpuReceives: number;
  cpuGives: number;
  // The pick the CPU team would also want to make a declined offer work (D56). Code chose it; the
  // model only says it. Ignored when the offer was accepted.
  counterPick?: number;
  // Your earlier offers to this team in this mock, oldest first (D61). Only changes the words: the
  // verdict above was decided before this is read.
  history?: PastOffer[];
};

const replySchema = z.object({ message: z.string().min(1).max(200) });

export const STYLE: Record<Persona, string> = {
  BEST_AVAILABLE: "You trust your draft board and are unmoved by sales talk.",
  NEEDS_DRIVEN: "You are focused on filling the holes in your roster.",
  TRADE_HAPPY: "You love making deals and enjoy the haggling.",
};

// The picks as the model reads them: "pick 12 (value 241.0)" or "2028 round 3 pick (value 39.0)" (D55).
// Shared with the CPU offer messages. A future pick has no number worth showing, so only its year and round.
export const listPicks = (overalls: number[]) =>
  overalls.map((overall) => `${pickName(overall)} (value ${pickValue(overall).toFixed(1)})`).join(", ");

// The CPU GM's answer to your offer, in words. The decision was made before this is called (D45);
// if the model can't be used, a fixed line stands in.
export async function tradeReply(facts: TradeFacts): Promise<string> {
  const { mockId, persona, accepted, userTeamId, cpuTeamId, userSends, cpuSends, cpuReceives, cpuGives } = facts;
  // A counter only exists for a declined offer, so an accepted one never mentions it.
  const counterPick = accepted ? undefined : facts.counterPick;
  // Null when there is nothing to remember, which leaves the system text and the prompt as they were.
  const memory = gmMemory(facts.history ?? []);

  const system = [
    `You are the general manager of the ${cpuTeamId} team in a mock football draft game. ${STYLE[persona]}`,
    "Another team offered you a trade and you have already decided. Answer them in character,",
    "in one or two short sentences, under 150 characters.",
    counterPick === undefined
      ? "Do not change the decision or offer anything else."
      : "Do not change the decision. Tell them you would accept if they also add the pick named under 'Your counter', and offer nothing else.",
    ...(memory === null
      ? []
      : ["You may refer to the earlier offers once, using only what is listed under 'Earlier offers'. They never change the decision."]),
    "Mention no picks or numbers other than the ones given. Name no real people, players or brands.",
  ].join(" ");

  const prompt = [
    `Offer from ${userTeamId}.`,
    `You would receive: ${listPicks(userSends)}. Total ${cpuReceives.toFixed(1)}.`,
    `You would give up: ${listPicks(cpuSends)}. Total ${cpuGives.toFixed(1)}.`,
    ...(memory === null ? [] : [memory]),
    `Your decision: ${accepted ? "ACCEPT" : "DECLINE"}.`,
    ...(counterPick === undefined ? [] : [`Your counter: you would accept if they also add ${listPicks([counterPick])}.`]),
  ].join("\n");

  const reply = await askClaude({
    mockId,
    purpose: "trade_reply",
    system,
    prompt,
    schema: replySchema,
    fallback: {
      message: accepted
        ? "We have a deal."
        : counterPick === undefined
          ? "Not enough for us. We'll pass."
          : `We could do it if you add ${pickName(counterPick)}.`,
    },
  });
  return reply.message;
}
