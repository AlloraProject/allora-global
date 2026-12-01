"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import type { GroupDetailDto } from "@allora-global/shared/contracts";
import { api, errorMessage } from "@/lib/api";
import { useMe } from "@/lib/queries";
import { SkeletonList } from "@/components/ui/feedback";
import { emptyGroup, GroupForm, toGroupInput, type GroupFormValues } from "@/components/social/group-form";

export default function NewGroupPage() {
  const me = useMe();
  const router = useRouter();
  const queryClient = useQueryClient();
  const create = useMutation({
    mutationFn: (values: GroupFormValues) => api<GroupDetailDto>("/api/groups", { method: "POST", body: toGroupInput(values) }),
    onSuccess: async (group) => {
      await queryClient.invalidateQueries({ queryKey: ["groups"] });
      router.push(`/app/groups/${group.slug}`);
    },
  });
  if (me.isLoading) return <SkeletonList rows={4} />;
  const home = me.data?.profile?.place;
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="font-display text-3xl font-bold text-fog-50 md:text-4xl">Start a group</h1>
      <p className="mb-8 mt-1 text-fog-400">A home for the people you keep making plans with. You&apos;ll be the owner and can add admins later.</p>
      <GroupForm initial={emptyGroup(home ? { city: home.city, state: home.state, lat: home.lat, lon: home.lon } : {})} submitLabel="Create group" pending={create.isPending} error={create.error ? errorMessage(create.error) : null} onSubmit={(values) => create.mutate(values)} />
    </div>
  );
}
