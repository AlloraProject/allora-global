import { desc, eq } from "drizzle-orm";
import type { TemplateDto } from "@allora-global/shared/contracts";
import type { DbExecutor } from "../platform/db/client";
import { roles, templates } from "../platform/db/schema";
import { isMaterialTerms } from "../execution/vaults";

export async function listTemplates(db: DbExecutor): Promise<TemplateDto[]> {
  const [rows, roleRows] = await Promise.all([
    db.select().from(templates).where(eq(templates.status, "active")).orderBy(templates.mode, desc(templates.version)),
    db.select({ slug: roles.slug, name: roles.name }).from(roles),
  ]);
  const name = new Map(roleRows.map((r) => [r.slug, r.name]));
  const latest = new Map<string, (typeof rows)[number]>();
  for (const row of rows) if (!latest.has(row.slug)) latest.set(row.slug, row);
  return [...latest.values()].map((t) => ({
    id: t.id,
    slug: t.slug,
    version: t.version,
    mode: t.mode,
    title: t.title,
    summary: t.summary,
    roles: t.roles.map((r) => ({ ...r, name: name.get(r.slug) ?? r.slug })),
    minSize: t.minSize,
    maxSize: t.maxSize,
    durationMinutes: t.durationMinutes,
    riskTier: t.riskTier,
    venueKinds: t.venueKinds,
    assetTerms: t.assetTerms,
    policy: t.policy,
    evidenceRule: t.evidenceRule,
    outcomeSpec: t.outcomeSpec,
    disputeWindowMinutes: t.disputeWindowMinutes,
    contentHash: t.contentHash,
    isMaterial: isMaterialTerms(t.assetTerms),
  }));
}
