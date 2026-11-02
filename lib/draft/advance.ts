import { createRng } from "./rng";
import { Candidate, PickTeam, choosePick } from "./pick";

export type Pick = { overall: number, prospectId: string, team: string };

export function advance(
  draft: Pick[],
  prospects: Candidate[],
  teams: Record<string, PickTeam>,
  owner: string[],
  userTeams: string[],
  seed: number
): Pick[] {
    let overall = draft.length + 1;
    const draftCopy = [...draft];
    while(!userTeams.includes(owner[overall - 1]) && draftCopy.length != owner.length) {
        const prospectIds = draftCopy.map((p) => p.prospectId)
        const pool = prospects.filter((p) => !prospectIds.includes(p.id));
        const rng = createRng(seed, overall);
        const pick = choosePick(pool, teams[owner[overall - 1]], overall, rng);
        const player = { overall: overall, prospectId: pick.id, team: owner[overall - 1] };
        draftCopy.push(player);
        overall += 1;
    }
    return draftCopy;
}
