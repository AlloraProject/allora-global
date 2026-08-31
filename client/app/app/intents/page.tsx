"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { Compass, Plus, Search, XCircle } from "lucide-react";
import { Suspense, useState } from "react";
import type { FormationRunDto } from "@allora-global/shared/contracts";
import { api, errorMessage, newIdempotencyKey } from "@/lib/api";
import { keys, useIntents, useMe } from "@/lib/queries";
import { amount, when } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge, ModeBadge } from "@/components/ui/badges";
import { EmptyState, ErrorState, SkeletonList } from "@/components/ui/feedback";
import { PageHeader, Panel, PanelHeader } from "@/components/ui/panel";
import { useToast } from "@/components/ui/toast";
import { IntentComposer } from "@/components/app/intent-composer";
import { FormationResult } from "@/components/app/formation-result";

function IntentsView() {
  const params = useSearchParams();
  const router = useRouter();
  const me = useMe();
  const intents = useIntents();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [composing, setComposing] = useState(params.get("new") === "1");
  const [lastRun, setLastRun] = useState<{ intentId: string; run: FormationRunDto } | null>(null);

  const form = useMutation({
    mutationFn: (intentId: string) => api<FormationRunDto>(`/api/intents/${intentId}/form`, { method: "POST", idempotencyKey: newIdempotencyKey() }),
    onSuccess: async (run, intentId) => {
      setLastRun({ intentId, run });
      await queryClient.invalidateQueries({ queryKey: keys.intents });
    },
    onError: (e) => toast.push({ tone: "error", title: "Could not search for guilds", description: errorMessage(e) }),
  });
  const withdraw = useMutation({
    mutationFn: (intentId: string) => api(`/api/intents/${intentId}/withdraw`, { method: "POST" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.intents });
      toast.push({ tone: "success", title: "Intent withdrawn", description: "Pending invitations generated from it were withdrawn too." });
    },
    onError: (e) => toast.push({ tone: "error", title: "Could not withdraw", description: errorMessage(e) }),
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Participant plane"
        title="Intents"
        description="An intent is a private, expiring signal of what you can offer and when. Only structured features reach the formation engine."
        actions={
          !composing && (
            <Button onClick={() => setComposing(true)} icon={<Plus className="size-4" />}>
              New intent
            </Button>
          )
        }
      />
      {composing && me.data && (
        <Panel>
          <PanelHeader title="New intent" description="Draft it from a sentence, or fill the form directly." />
          <IntentComposer
            me={me.data}
            onDone={() => {
              setComposing(false);
              router.replace("/app/intents");
            }}
          />
        </Panel>
      )}

      {lastRun && (
        <Panel>
          <PanelHeader title="Formation run" actions={<Button variant="ghost" size="sm" onClick={() => setLastRun(null)}>Dismiss</Button>} />
          <FormationResult run={lastRun.run} />
        </Panel>
      )}

      <section aria-labelledby="my-intents">
        <h2 id="my-intents" className="mb-3 text-lg font-semibold text-fog-50">
          Your intents
        </h2>
        {intents.isLoading && <SkeletonList rows={3} />}
        {intents.error && <ErrorState error={intents.error} onRetry={() => intents.refetch()} />}
        {intents.data && intents.data.length === 0 && (
          <EmptyState icon={<Compass className="size-6" />} title="No intents yet" description="Post one to let the formation engine look for viable guilds around you." />
        )}
        <ul className="flex flex-col gap-3">
          {intents.data?.map((intent) => (
            <li key={intent.id} className="panel flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
              <div className="min-w-0">
                <div className="mb-1 flex flex-wrap items-center gap-2">
                  <ModeBadge mode={intent.mode} />
                  <Badge tone={intent.status === "active" ? "ok" : "neutral"}>{intent.status}</Badge>
                  <span className="text-xs text-fog-400">offering {intent.rolesOffered.join(", ")}</span>
                </div>
                <p className="text-sm text-fog-200">
                  {when(intent.windowStart)} → {when(intent.windowEnd)} · {intent.zoneName} · {intent.radiusKm} km
                  {intent.budget ? ` · budget ${amount(intent.budget.amount, intent.budget.asset, 2)}` : ""}
                </p>
                <p className="mt-0.5 text-xs text-fog-500">
                  {intent.candidateCount} candidate(s) generated · parsed: {intent.parsedBy.replace("_", " ")}
                </p>
              </div>
              {intent.status === "active" && (
                <div className="flex shrink-0 gap-2">
                  <Button size="sm" variant="secondary" onClick={() => form.mutate(intent.id)} loading={form.isPending && form.variables === intent.id} icon={<Search className="size-3.5" />}>
                    Find guilds
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => withdraw.mutate(intent.id)} loading={withdraw.isPending && withdraw.variables === intent.id} icon={<XCircle className="size-3.5" />}>
                    Withdraw
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export default function IntentsPage() {
  return (
    <Suspense fallback={<SkeletonList rows={3} />}>
      <IntentsView />
    </Suspense>
  );
}
