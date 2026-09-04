"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Lock, Unlock } from "lucide-react";
import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { SimulatedTag } from "@/components/ui/badges";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/form";
import { Notice, Skeleton } from "@/components/ui/feedback";
import { PageHeader, Panel, PanelHeader } from "@/components/ui/panel";

interface IdentityViewModel {
  accessMode: "simulation" | "mainnet";
  address: string | null;
  identity: { did: string; displayName: string } | null;
  credentials: Array<{ slug: string; title: string; isSimulated: true; createdAt: string }>;
  spaces: Array<{ slug: string; title: string; detail: string; unlocked: boolean }>;
}

const OFFERED = [
  { slug: "cartographer", title: "Cartographer" },
  { slug: "coordinator", title: "Coordinator" },
  { slug: "signal", title: "Signal" },
] as const;

export default function IdentityPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const session = useQuery({
    queryKey: ["access", "session"],
    queryFn: () => api<{ authorized: boolean }>("/api/access/session"),
  });
  const desk = useQuery({
    queryKey: ["access", "identity"],
    queryFn: () => api<IdentityViewModel>("/api/access/identity"),
    enabled: session.data?.authorized === true,
  });
  const [name, setName] = useState("");

  useEffect(() => {
    if (session.data && !session.data.authorized) router.replace("/connect");
  }, [session.data, router]);

  const register = useMutation({
    mutationFn: () => api("/api/access/identity", { method: "POST", body: { displayName: name } }),
    onSuccess: async () => {
      setName("");
      await queryClient.invalidateQueries({ queryKey: ["access", "identity"] });
    },
  });
  const issue = useMutation({
    mutationFn: (slug: string) => api("/api/access/credentials", { method: "POST", body: { slug } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["access", "identity"] });
    },
  });

  if (session.isLoading || !session.data?.authorized) return <Skeleton className="mx-auto mt-16 h-40 max-w-3xl" />;
  const data = desk.data;
  const held = new Set(data?.credentials.map((item) => item.slug));

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-5 px-4 py-10 md:px-6">
      <PageHeader
        eyebrow="Identity"
        title="Soulbound credentials"
        description="Register a decentralized identifier and hold credentials that open rooms in this space. Credentials cannot be transferred."
      />
      {data?.accessMode === "simulation" && (
        <Notice tone="sim" title="Simulated verification">
          This session was not confirmed on Allora mainnet. The identifier and credentials below are registry records for local use.
        </Notice>
      )}
      {data?.accessMode === "mainnet" && (
        <Notice tone="info" title="Mainnet check">
          The address on this session was confirmed against Allora mainnet. The credentials themselves are Allora Labs registry records, not chain NFTs.
        </Notice>
      )}
      {desk.isLoading && <Skeleton className="h-40" />}
      {data && !data.identity && (
        <Panel>
          <PanelHeader title="Register an identity" description={data.address ? `Bound to ${data.address}` : "A local identifier, because this session is simulated."} />
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <Field label="Display name" className="flex-1">
              {(props) => <Input {...props} value={name} maxLength={60} onChange={(event) => setName(event.target.value)} />}
            </Field>
            <Button onClick={() => register.mutate()} loading={register.isPending} disabled={name.trim().length < 2}>
              Register
            </Button>
          </div>
          <FormError message={register.error ? errorMessage(register.error) : null} />
        </Panel>
      )}
      {data?.identity && (
        <Panel>
          <PanelHeader title={data.identity.displayName} description={data.identity.did} />
          <div className="flex flex-wrap gap-2">
            {OFFERED.map((item) => (
              <Button key={item.slug} size="sm" variant={held.has(item.slug) ? "secondary" : "pulse"} disabled={held.has(item.slug)} loading={issue.isPending && issue.variables === item.slug} onClick={() => issue.mutate(item.slug)}>
                {held.has(item.slug) ? item.title : `Receive ${item.title}`}
              </Button>
            ))}
          </div>
          {data.credentials.length > 0 && (
            <ul className="mt-4 flex flex-col gap-2">
              {data.credentials.map((item) => (
                <li key={item.slug} className="flex items-center justify-between rounded-[12px] border border-ink-750 px-3 py-2 text-sm">
                  <span className="text-fog-100">{item.title}</span>
                  <SimulatedTag label="Registry · non-transferable" />
                </li>
              ))}
            </ul>
          )}
          <FormError message={issue.error ? errorMessage(issue.error) : null} />
        </Panel>
      )}
      {data && (
        <div className="grid gap-3 md:grid-cols-3">
          {data.spaces.map((space) => (
            <Panel key={space.slug} className={space.unlocked ? "" : "opacity-70"}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold text-fog-50">{space.title}</h2>
                {space.unlocked ? <Unlock className="size-4 text-signal-300" aria-label="Unlocked" /> : <Lock className="size-4 text-fog-500" aria-label="Locked" />}
              </div>
              <p className="mt-2 text-sm text-fog-300">{space.detail}</p>
              <p className="mt-3 text-xs text-fog-500">{space.unlocked ? "Open" : "Held credentials do not open this room yet."}</p>
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}
