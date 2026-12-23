import { z } from "zod";
import type { Persona } from "@/generated/prisma/enums";
import { askClaude } from "@/lib/llm/client";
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

  const system = [
    `You are the general manager of the ${cpuTeamId} team in a mock football draft game. ${STYLE[persona]}`,
    "Another team offered you a trade and you have already decided. Answer them in character,",
    "in one or two short sentences, under 150 characters. Do not change the decision or offer anything else.",
    "Mention no picks or numbers other than the ones given. Name no real people, players or brands.",
  ].join(" ");

  const prompt = [
    `Offer from ${userTeamId}.`,
    `You would receive: ${listPicks(userSends)}. Total ${cpuReceives.toFixed(1)}.`,
    `You would give up: ${listPicks(cpuSends)}. Total ${cpuGives.toFixed(1)}.`,
    `Your decision: ${accepted ? "ACCEPT" : "DECLINE"}.`,
  ].join("\n");

  const reply = await askClaude({
    mockId,
    purpose: "trade_reply",
    system,
    prompt,
    schema: replySchema,
    fallback: { message: accepted ? "We have a deal." : "Not enough for us. We'll pass." },
  });
  return reply.message;
}
