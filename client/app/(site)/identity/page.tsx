"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { when } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { Globe } from "@/components/three/Globe";
import { SimulatedTag } from "@/components/ui/badges";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/form";
import { Notice, Skeleton } from "@/components/ui/feedback";
import { PageHeader, Panel, PanelHeader } from "@/components/ui/panel";
import type { NetworkStatusDto } from "@allora-global/shared/contracts";

interface TokenRow {
  id: string;
  label: string;
  kind: "simulated_sbt";
  isSimulated: true;
  createdAt: string;
}

function IdentityView() {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const supplied = [...params.keys()].length > 0;
  const me = useMe();
  const queryClient = useQueryClient();
  const mainnet = useQuery({
    queryKey: ["network", "status", "mainnet"],
    queryFn: () => api<NetworkStatusDto>("/api/network/status?network=mainnet"),
    refetchInterval: 20_000,
  });
  const tokens = useQuery({
    queryKey: ["identity", "tokens"],
    queryFn: () => api<TokenRow[]>("/api/identity/tokens"),
    enabled: Boolean(me.data),
  });
  const [label, setLabel] = useState("");
  const create = useMutation({
    mutationFn: () => api<TokenRow>("/api/identity/tokens", { method: "POST", body: { label } }),
    onSuccess: async () => {
      setLabel("");
      await queryClient.invalidateQueries({ queryKey: ["identity", "tokens"] });
    },
  });

  useEffect(() => {
    if (supplied) router.replace(pathname);
  }, [supplied, pathname, router]);

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-5 px-4 py-10 md:px-6">
      <PageHeader
        eyebrow="Identity"
        title="A simulated soulbound token desk"
        description="Allora mainnet does not issue these tokens. Registration here stores a simulated record on your account. It is not a chain credential and it does not unlock a hidden part of the app."
      />
      {supplied && (
        <Notice tone="warn" title="That link is not a credential">
          The address included extra parameters. They were discarded and were not sent anywhere. A value in the URL is not proof of identity and does not grant access.
        </Notice>
      )}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="panel relative min-h-[28rem] overflow-hidden p-0">
          <Globe className="absolute inset-0" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink-950 via-ink-950/80 to-transparent p-5">
            <p className="text-sm text-fog-100">The animation keeps running on its own.</p>
            <p className="mt-1 max-w-lg text-xs text-fog-400">It is not waiting on a secret, and it is not a connection attempt. Mainnet reachability is the separate status on the right.</p>
          </div>
        </div>
        <div className="flex flex-col gap-4">
          <Panel>
            <PanelHeader title="Allora mainnet" description="A real read of the public REST API. Unreachable means unreachable." />
            {mainnet.isLoading && <Skeleton className="h-16" />}
            {mainnet.data?.reachable && (
              <p className="text-sm text-fog-100">
                Reachable. Latest block <span className="num">{mainnet.data.latestBlockHeight?.toLocaleString()}</span> on <span className="num">{mainnet.data.chainId}</span>.
              </p>
            )}
            {mainnet.data && !mainnet.data.reachable && <p className="text-sm text-warn">Unreachable. {mainnet.data.error}</p>}
            {mainnet.error && <p className="text-sm text-warn">{errorMessage(mainnet.error)}</p>}
          </Panel>
          <Panel>
            <PanelHeader title="Simulated token" actions={<SimulatedTag label="Not on-chain" />} />
            {me.data ? (
              <div className="flex flex-col gap-3">
                <Field label="What should this sample token say?">
                  {(props) => <Input {...props} value={label} maxLength={80} onChange={(event) => setLabel(event.target.value)} placeholder="Weekend player" />}
                </Field>
                <Button onClick={() => create.mutate()} loading={create.isPending} disabled={label.trim().length < 2}>
                  Save simulated token
                </Button>
                <FormError message={create.error ? errorMessage(create.error) : null} />
                <ul className="flex flex-col gap-2">
                  {tokens.data?.map((token) => (
                    <li key={token.id} className="rounded-[12px] border border-ink-750 px-3 py-2 text-sm">
                      <span className="text-fog-50">{token.label}</span> <SimulatedTag label="Simulated" />
                      <p className="text-[11px] text-fog-500">{when(token.createdAt)} · not an Allora transaction</p>
                    </li>
                  ))}
                  {tokens.data?.length === 0 && <li className="text-xs text-fog-500">No simulated tokens saved on this account.</li>}
                </ul>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <p className="text-sm text-fog-300">Sign in to save a simulated token on your account.</p>
                <ButtonLink href="/login?next=/identity" size="sm">
                  Sign in
                </ButtonLink>
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

export default function IdentityPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-7xl px-4 py-10 text-sm text-fog-400">Opening the identity desk…</div>}>
      <IdentityView />
    </Suspense>
  );
}
