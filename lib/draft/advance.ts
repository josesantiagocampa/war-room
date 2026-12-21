import { createRng } from "./rng";
import { Candidate, DEFAULT_PICK_SETTINGS, PickSettings, PickTeam, choosePick } from "./pick";

export type Pick = { overall: number, prospectId: string, team: string };

// A team's original needs minus the positions it has already drafted. `draftedIds` are that team's
// own picks. Returns a new list, so `needs` is untouched. Also used by CPU trade offers (D49).
export function remainingNeeds(
  needs: PickTeam["needs"],
  draftedIds: (string | null)[],
  prospects: Candidate[],
): PickTeam["needs"] {
  const drafted = draftedIds.map((id) => prospects.find((x) => x.id === id)?.position);
  return needs.filter((need) => !drafted.includes(need));
}

export function advance(
  draft: Pick[],
  prospects: Candidate[],
  teams: Record<string, PickTeam>,
  owner: string[],
  userTeams: string[],
  seed: number,
  settings: PickSettings = DEFAULT_PICK_SETTINGS
): Pick[] {
    // More saved picks than slots: the draft is already over, or the input is wrong.
    if (draft.length > owner.length) {
        throw new Error(`advance got ${draft.length} picks for ${owner.length} slots`);
    }
    // Each saved pick must belong to the team that owns that slot.
    for (const p of draft) {
        if (p.team !== owner[p.overall - 1]) {
            throw new Error(`pick ${p.overall} is by ${p.team}, but ${owner[p.overall - 1]} owns it`);
        }
    }
    // The next pick to make. The draft so far holds picks 1..draft.length.
    let overall = draft.length + 1;
    // Work on a copy so the caller's array is never changed (same input, same output).
    const draftCopy = [...draft];
    // Keep picking for CPU teams; stop at a user's pick or when every slot is filled.
    while(!userTeams.includes(owner[overall - 1]) && draftCopy.length != owner.length) {
        // The pool is every active prospect not yet taken, including picks made earlier in this call.
        const prospectIds = draftCopy.map((p) => p.prospectId)
        const pool = prospects.filter((p) => p.active && !prospectIds.includes(p.id));
        // A fresh generator per pick, built from the seed and the pick number (D35).
        const rng = createRng(seed, overall);
        const teamId = owner[overall - 1];
        const team = teams[teamId];
        const draftedIds = draftCopy.filter((p) => p.team === teamId).map((p) => p.prospectId);
        const needs = remainingNeeds(team.needs, draftedIds, prospects);
        const pick = choosePick(pool, { ...team, needs }, overall, rng, settings);
        draftCopy.push({ overall: overall, prospectId: pick.id, team: teamId });
        overall += 1;
    }
    return draftCopy;
}
