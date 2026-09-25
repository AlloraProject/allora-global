"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldBan } from "lucide-react";
import { useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { fixed } from "@/lib/format";
import { useMe, useReputation } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/form";
import { EmptyState, SkeletonList } from "@/components/ui/feedback";
import { PageHeader, Panel, PanelHeader } from "@/components/ui/panel";
import { useToast } from "@/components/ui/toast";
import { PlaceForm } from "@/components/app/place-form";
import { ProfileForm } from "@/components/app/profile-form";

interface BlockRow {
  userId: string;
  handle: string;
  displayName: string;
  createdAt: string;
}

export default function SettingsPage() {
  const me = useMe();
  const reputation = useReputation();
  const queryClient = useQueryClient();
  const toast = useToast();
  const blocks = useQuery({ queryKey: ["blocks"], queryFn: () => api<BlockRow[]>("/api/me/blocks") });
  const [handle, setHandle] = useState("");

  const block = useMutation({
    mutationFn: () => api("/api/me/blocks", { method: "POST", body: { handle: handle.trim().replace(/^@/, "") } }),
    onSuccess: async () => {
      setHandle("");
      await queryClient.invalidateQueries({ queryKey: ["blocks"] });
      toast.push({ tone: "success", title: "Blocked", description: "You will never be grouped with this person." });
    },
  });
  const unblock = useMutation({
    mutationFn: (userId: string) => api(`/api/me/blocks/${userId}`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["blocks"] }),
  });

  if (!me.data) return <SkeletonList rows={3} />;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow="Participant plane" title="Settings" description={`Signed in as ${me.data.user.email}.`} />
      <ProfileForm me={me.data} submitLabel="Save changes" />
      <Panel>
        <PanelHeader
          title="Where you are"
          description="Taken from this device. People on Earth uses it to stand you on the map. It is not a virtual home zone."
        />
        <PlaceForm place={me.data.profile?.place ?? null} />
      </Panel>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel>
          <PanelHeader title="Blocked participants" description="Blocks apply in both directions and are a hard constraint for the formation engine." />
          <div className="flex items-end gap-2">
            <Field label="Handle" className="flex-1" error={block.error ? errorMessage(block.error) : null}>
              {(a) => <Input {...a} value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="@handle" />}
            </Field>
            <Button variant="danger" onClick={() => block.mutate()} loading={block.isPending} disabled={handle.trim().length < 3} icon={<ShieldBan className="size-4" />}>
              Block
            </Button>
          </div>
          <ul className="mt-4 flex flex-col divide-y divide-ink-800">
            {blocks.data?.length === 0 && <EmptyState title="Nobody blocked" />}
            {blocks.data?.map((b) => (
              <li key={b.userId} className="flex items-center justify-between py-2 text-sm">
                <span className="text-fog-200">
                  @{b.handle} <span className="text-fog-500">· {b.displayName}</span>
                </span>
                <Button size="sm" variant="ghost" onClick={() => unblock.mutate(b.userId)}>
                  Unblock
                </Button>
              </li>
            ))}
          </ul>
          <FormError message={unblock.error ? errorMessage(unblock.error) : null} />
        </Panel>

        <Panel>
          <PanelHeader title="Role reputation" description="Beta-posterior estimate per role, (s + 1) / (s + f + 2), with its uncertainty. Never one global score." />
          {reputation.data?.length === 0 && <EmptyState title="No roles yet" />}
          <table className="w-full text-xs">
            <thead className="text-fog-500">
              <tr>
                <th className="py-1 text-left font-normal">Role</th>
                <th className="text-right font-normal">Attended</th>
                <th className="text-right font-normal">No-show</th>
                <th className="text-right font-normal">Estimate ± sd</th>
              </tr>
            </thead>
            <tbody>
              {reputation.data?.map((r) => (
                <tr key={r.roleSlug} className="border-t border-ink-800">
                  <td className="py-1.5 text-fog-200">{r.roleName}</td>
                  <td className="num text-right">{r.successes}</td>
                  <td className="num text-right">{r.failures}</td>
                  <td className="num text-right text-signal-300">
                    {fixed(r.mean, 2)} ± {fixed(r.sd, 2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-[11px] text-fog-500">New roles start at 0.50 ± 0.29 and move only with recorded attendance in completed guilds.</p>
        </Panel>
      </div>
    </div>
  );
}
