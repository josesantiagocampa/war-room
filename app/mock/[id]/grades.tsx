import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { TeamGrade } from "@/lib/grades/grade";

// A server component: it only shows what it is given, so none of this code is sent to the browser.
export default function Grades({ grades, userTeams }: { grades: TeamGrade[]; userTeams: string[] }) {
  return (
    <section className="mb-6">
      <h2 className="mb-1 font-semibold">Draft grades</h2>
      <p className="mb-2 text-sm text-muted-foreground">
        Teams are graded against each other: 60% value, 30% needs filled, 10% trades. Value over 100% means better
        players than the picks used would suggest. Trade points count 2028 and 2029 picks at their chart value, but
        a future pick a team still holds is not part of its value. A team with no picks left is not graded. Your
        teams are highlighted.
      </p>
      <div className="max-h-[50vh] overflow-y-auto rounded border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Team</TableHead>
              <TableHead>Grade</TableHead>
              <TableHead>Score</TableHead>
              <TableHead>Value</TableHead>
              <TableHead>Needs filled</TableHead>
              <TableHead>Trade points</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {grades.map((grade) => (
              <TableRow key={grade.teamId} className={userTeams.includes(grade.teamId) ? "bg-muted font-semibold" : ""}>
                <TableCell>{grade.teamId}</TableCell>
                <TableCell>{grade.letter}</TableCell>
                <TableCell>{grade.score}</TableCell>
                <TableCell>{Math.round(grade.value * 100)}%</TableCell>
                <TableCell>
                  {grade.needsFilled} of {grade.needsCounted}
                </TableCell>
                <TableCell>
                  {grade.tradeNet > 0 ? "+" : ""}
                  {grade.tradeNet === 0 ? "-" : grade.tradeNet.toFixed(1)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
