"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { Compass, Plus, Search, XCircle } from "lucide-react";
import { Suspense, useState } from "react";
import type { FormationRunDto } from "@allora-global/shared/contracts";
import { api, errorMessage, newIdempotencyKey } from "@/lib/api";
import { keys, useIntents, useMe } from "@/lib/queries";
import { COVERS, coverFor, SCENES } from "@allora-global/shared/social";
import { amount, miles, titleCase, when } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge, ModeBadge } from "@/components/ui/badges";
import { ErrorState, SkeletonList } from "@/components/ui/feedback";
import { EmptyArt } from "@/components/social/layout";
import { MatchingSetup } from "@/components/app/matching-setup";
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
    onError: (e) => toast.push({ tone: "error", title: "Could not look for matches", description: errorMessage(e) }),
  });
  const withdraw = useMutation({
    mutationFn: (intentId: string) => api(`/api/intents/${intentId}/withdraw`, { method: "POST" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.intents });
      toast.push({ tone: "success", title: "Ask withdrawn", description: "Any invites that came from it were withdrawn too." });
    },
    onError: (e) => toast.push({ tone: "error", title: "Could not withdraw", description: errorMessage(e) }),
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        image={SCENES.outdoors}
        eyebrow="AI matching"
        title={<>Ask for a <span className="text-gradient">match</span></>}
        description="Tell the network what you're up for and when. It looks for a small group that fits, forecasts whether it'll come together, and invites you. Your ask stays private and expires on its own."
        actions={
          !composing &&
          me.data?.matchingReady && (
            <Button size="lg" onClick={() => setComposing(true)} icon={<Plus className="size-5" />}>
              New ask
            </Button>
          )
        }
      />
      {me.data && !me.data.matchingReady && <MatchingSetup />}
      {composing && me.data?.matchingReady && (
        <Panel>
          <PanelHeader title="What are you up for?" description="Write it in a sentence and we'll fill in the form, or set it up yourself." />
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
          <PanelHeader title="Here's what we found" actions={<Button variant="ghost" size="sm" onClick={() => setLastRun(null)}>Dismiss</Button>} />
          <FormationResult run={lastRun.run} />
        </Panel>
      )}

      <section aria-labelledby="my-intents">
        <h2 id="my-intents" className="mb-4 font-display text-2xl font-semibold text-fog-50">
          Your asks
        </h2>
        {intents.isLoading && <SkeletonList rows={3} />}
        {intents.error && <ErrorState error={intents.error} onRetry={() => intents.refetch()} />}
        {intents.data && intents.data.length === 0 && (
          <EmptyArt
            art="globe"
            title="No asks yet"
            description="Post one and the network starts looking for a small group around you."
            action={me.data?.matchingReady ? <Button onClick={() => setComposing(true)} icon={<Compass className="size-4" />}>New ask</Button> : undefined}
          />
        )}
        <ul className="grid gap-4 lg:grid-cols-2">
          {intents.data?.map((intent) => (
            <li key={intent.id} className="card flex gap-4 p-4">
              <img src={COVERS[coverFor([], intent.mode)]} alt="" className="size-20 shrink-0 rounded-[16px] object-cover" />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <ModeBadge mode={intent.mode} />
                  <Badge tone={intent.status === "active" ? "ok" : "neutral"}>{intent.status === "active" ? "Looking" : titleCase(intent.status)}</Badge>
                </div>
                <p className="font-semibold text-fog-50">Up for: {intent.rolesOffered.map(titleCase).join(", ")}</p>
                <p className="text-sm text-fog-300">
                  {when(intent.windowStart)} to {when(intent.windowEnd)} · {intent.place.label}, within {miles(intent.radiusKm)}
                  {intent.budget ? ` · up to ${amount(intent.budget.amount, intent.budget.asset, 2)}` : ""}
                </p>
                <p className="text-xs text-fog-500">{intent.candidateCount === 0 ? "No groups found yet" : `${intent.candidateCount} possible ${intent.candidateCount === 1 ? "group" : "groups"} found`}</p>
                {intent.status === "active" && (
                  <div className="mt-1 flex flex-wrap gap-2">
                    <Button size="sm" variant="secondary" onClick={() => form.mutate(intent.id)} loading={form.isPending && form.variables === intent.id} icon={<Search className="size-3.5" />}>
                      Find matches now
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => withdraw.mutate(intent.id)} loading={withdraw.isPending && withdraw.variables === intent.id} icon={<XCircle className="size-3.5" />}>
                      Withdraw
                    </Button>
                  </div>
                )}
              </div>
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
