"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { UserCheck, UserPlus } from "lucide-react";
import { useState } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { errorMessage } from "@/lib/api";

export function FollowButton({ handle, following, size = "sm", className }: { handle: string; following: boolean; size?: "sm" | "md"; className?: string }) {
  const me = useMe();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [state, setState] = useState(following);
  const toggle = useMutation({
    mutationFn: () => api<{ following: boolean }>(`/api/people/${encodeURIComponent(handle)}/follow`, { method: state ? "DELETE" : "POST" }),
    onMutate: () => setState((value) => !value),
    onError: (error) => {
      setState((value) => !value);
      toast.push({ tone: "error", title: "Could not update", description: errorMessage(error) });
    },
    onSuccess: async (result) => {
      setState(result.following);
      await queryClient.invalidateQueries({ queryKey: ["person", handle] });
    },
  });
  if (!me.data || me.data.profile?.handle === handle) return null;
  return (
    <Button
      size={size}
      variant={state ? "secondary" : "signal"}
      className={className}
      icon={state ? <UserCheck className="size-4" /> : <UserPlus className="size-4" />}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        toggle.mutate();
      }}
    >
      {state ? "Following" : "Follow"}
    </Button>
  );
}
