import { z } from "zod";
import type { PickTeam } from "@/lib/draft/pick";
import { askClaude } from "@/lib/llm/client";
import { STYLE } from "@/lib/llm/trade-reply";
import type { CpuOffer } from "@/lib/trades/offers";
import { pickValue } from "@/lib/trades/trades";

// `A & B` is an intersection type: every field of an offer, plus the GM's words.
export type OfferWithMessage = CpuOffer & { message: string };

const messagesSchema = z.object({
  messages: z.array(z.object({ teamId: z.string(), message: z.string().min(1).max(200) })),
});

const listPicks = (overalls: number[]) =>
  overalls.map((overall) => `pick ${overall} (value ${pickValue(overall)})`).join(", ");

// Adds each calling GM's message, with one model call for all of them (D49). The offers were chosen
// by code before this; a team the model gives no message for gets a fixed line.
export async function offerMessages(
  mockId: string,
  offers: CpuOffer[],
  teams: Record<string, PickTeam>,
): Promise<OfferWithMessage[]> {
  // Nobody is calling, so there is nothing to pay for.
  if (offers.length === 0) return [];

  const system = [
    "You write short phone messages from general managers in a mock football draft game.",
    "Each one is offering to move up to another team's pick. Write one message for each team listed,",
    "in that GM's character, in one or two short sentences, under 150 characters.",
    "Mention no picks or numbers other than the ones given for that team.",
    "Name no real people, players, positions or brands.",
  ].join(" ");

  const prompt = offers
    .map(
      ({ cpuTeamId, userSends, cpuSends }) =>
        `Team ${cpuTeamId}. Character: ${STYLE[teams[cpuTeamId].persona]} ` +
        `Offers ${listPicks(cpuSends)} for ${listPicks(userSends)}.`,
    )
    .join("\n");

  const reply = await askClaude({
    mockId,
    purpose: "offer_messages",
    system,
    prompt,
    schema: messagesSchema,
    fallback: { messages: [] },
  });

  const byTeam = new Map(reply.messages.map(({ teamId, message }) => [teamId, message]));
  return offers.map((offer) => ({
    ...offer,
    message: byTeam.get(offer.cpuTeamId) ?? `We want to move up to pick ${offer.userSends[0]}.`,
  }));
}
