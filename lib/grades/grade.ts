import type { Position } from "@/generated/prisma/enums";
import { futureInfo } from "@/lib/trades/future-picks";
import { pickValue, RANKED_PICKS } from "@/lib/trades/trades";

// How much each measure counts toward the 0-100 score (D47).
export const GRADE_WEIGHTS = { value: 0.6, needs: 0.3, trades: 0.1 };

// A letter goes to a team if the share of teams scoring above it is below the number.
const LETTER_CUTOFFS: [string, number][] = [
  ["A+", 0.05], ["A", 0.1], ["A-", 0.15],
  ["B+", 0.25], ["B", 0.35], ["B-", 0.45],
  ["C+", 0.57], ["C", 0.68], ["C-", 0.8],
  ["D", 1],
];

export type GradePick = { overall: number; teamId: string; prospectId: string | null };
export type GradeTeam = { id: string; needs: Position[] };
export type GradeProspect = { id: string; boardRank: number; position: Position };
export type GradeTrade = { userTeamId: string; cpuTeamId: string; cpuReceives: number; cpuGives: number };
// A pick that is not on the board (D54, D55). Only the 2028 and 2029 ones matter here (D58).
export type GradeOffBoard = { overall: number; teamId: string; originalTeamId: string | null };

export type TeamGrade = {
  teamId: string;
  score: number; // 0 to 100
  letter: string;
  value: number; // chart value of the players taken / chart value of the picks used
  needsFilled: number;
  needsCounted: number; // how many needs the team had enough picks to fill, at most 3
  tradeNet: number; // chart points received minus sent
  // Future picks held now minus future picks the team started with. Shown only: never part of the score (D58).
  futuresCount: number;
  futuresValue: number; // the same difference in chart points
};

// A player's board rank read off the pick chart. Ranks are read over the first 101 picks only, so lower ranks count as 101.
const playerValue = (boardRank: number) => pickValue(Math.min(boardRank, RANKED_PICKS));

// 1, 0.63, 0.5 for the first, second and third need (D25).
const needWeight = (index: number) => 1 / Math.log2(index + 2);

const sum = (numbers: number[]) => numbers.reduce((total, n) => total + n, 0);

// Where each number stands among the others, from 0 (lowest) to 1 (highest). Equal numbers share
// the average of the places they cover.
function percentiles(values: number[]): number[] {
  if (values.length === 1) return [0.5];
  return values.map((value) => {
    const below = values.filter((other) => other < value).length;
    const equal = values.filter((other) => other === value).length;
    return (below + (equal - 1) / 2) / (values.length - 1);
  });
}

// Pure: grades every team that made at least one pick, best first. `trades` holds accepted trades only.
// `offBoard = []` is a default value: a caller that leaves the argument out gets an empty list, so
// code written before futures were shown keeps working without changes.
export function gradeDraft(
  picks: GradePick[],
  teams: GradeTeam[],
  prospects: GradeProspect[],
  trades: GradeTrade[],
  offBoard: GradeOffBoard[] = [],
): TeamGrade[] {
  // 2027 off-board picks are left out: only a future year counts as a "future".
  const futures = offBoard.filter((row) => futureInfo(row.overall) !== null);
  const prospectById = new Map(prospects.map((prospect) => [prospect.id, prospect]));

  const measures = teams.flatMap((team) => {
    const made = picks.filter((pick) => pick.teamId === team.id);
    // `flatMap` returning [] drops the team: with no picks there is nothing to grade.
    if (made.length === 0) return [];

    const taken = made.map((pick) => {
      const prospect = pick.prospectId === null ? undefined : prospectById.get(pick.prospectId);
      if (!prospect) throw new Error(`pick ${pick.overall} has no known prospect`);
      return prospect;
    });

    const spent = sum(made.map((pick) => pickValue(pick.overall)));
    const value = sum(taken.map((prospect) => playerValue(prospect.boardRank))) / spent;

    const positions = new Set(taken.map((prospect) => prospect.position));
    const needsCounted = Math.min(3, made.length, team.needs.length);
    // Any of the three needs counts, measured against the most the team's picks could have covered.
    const filled = team.needs.slice(0, 3).flatMap((need, index) => (positions.has(need) ? [needWeight(index)] : []));
    const possible = sum(team.needs.slice(0, needsCounted).map((_, index) => needWeight(index)));
    const coverage = possible === 0 ? 1 : sum(filled) / possible;

    const tradeNet = sum(
      trades.map((trade) => {
        if (trade.userTeamId === team.id) return trade.cpuGives - trade.cpuReceives;
        if (trade.cpuTeamId === team.id) return trade.cpuReceives - trade.cpuGives;
        return 0;
      }),
    );

    // Held now (`teamId`) against started with (`originalTeamId`). Not used for the score (D58).
    const held = futures.filter((row) => row.teamId === team.id);
    const started = futures.filter((row) => row.originalTeamId === team.id);
    const futuresCount = held.length - started.length;
    const futuresValue = sum(held.map((row) => pickValue(row.overall))) - sum(started.map((row) => pickValue(row.overall)));

    return [
      {
        teamId: team.id,
        value,
        coverage,
        tradeShare: tradeNet / spent,
        needsFilled: filled.length,
        needsCounted,
        tradeNet,
        futuresCount,
        futuresValue,
      },
    ];
  });

  const valueRank = percentiles(measures.map((m) => m.value));
  const needsRank = percentiles(measures.map((m) => m.coverage));
  const tradeRank = percentiles(measures.map((m) => m.tradeShare));
  const scores = measures.map((_, i) =>
    Math.round(
      100 * (GRADE_WEIGHTS.value * valueRank[i] + GRADE_WEIGHTS.needs * needsRank[i] + GRADE_WEIGHTS.trades * tradeRank[i]),
    ),
  );

  return measures
    .map(({ teamId, value, needsFilled, needsCounted, tradeNet, futuresCount, futuresValue }, i) => {
      const above = scores.filter((score) => score > scores[i]).length / scores.length;
      const letter = LETTER_CUTOFFS.find(([, cutoff]) => above < cutoff)![0];
      return { teamId, score: scores[i], letter, value, needsFilled, needsCounted, tradeNet, futuresCount, futuresValue };
    })
    .sort((a, b) => b.score - a.score || a.teamId.localeCompare(b.teamId));
}
