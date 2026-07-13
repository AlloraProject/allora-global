/** Print recent formation activity (generation logs, candidates, decisions) for local debugging. */
import { desc, eq } from "drizzle-orm";
import { config } from "../src/platform/config";
import { createDatabase } from "../src/platform/db/client";
import { candidates, decisions, generationLogs } from "../src/platform/db/schema";

const { db, close } = createDatabase(config().DATABASE_URL, 1);
try {
  const logs = await db.select().from(generationLogs).orderBy(desc(generationLogs.createdAt)).limit(8);
  console.log("Recent generation runs:");
  for (const l of logs) console.log(`  ${l.origin} considered=${l.considered} feasible=${l.feasible} generated=${l.generated} rejections=${JSON.stringify(l.rejections)}`);
  const rows = await db
    .select({ title: candidates.title, status: candidates.status, action: decisions.action, p: decisions.probability, reasons: decisions.reasons })
    .from(candidates)
    .leftJoin(decisions, eq(decisions.candidateId, candidates.id))
    .orderBy(desc(candidates.createdAt))
    .limit(8);
  console.log("Recent candidates:");
  for (const r of rows) console.log(`  [${r.status}] ${r.title} action=${r.action} p=${r.p?.toFixed(3)} ${JSON.stringify(r.reasons)}`);
} finally {
  await close();
}
