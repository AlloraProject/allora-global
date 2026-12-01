"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { ProfileDto } from "@allora-global/shared/contracts";
import { api, errorMessage } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form";
import { PlacePicker, type PlaceValue } from "@/components/ui/place-picker";
import { useToast } from "@/components/ui/toast";

function fromProfile(place: ProfileDto["place"]): PlaceValue | null {
  return place && place.city && place.state ? { state: place.state, city: place.city, street: place.street, lat: place.lat, lon: place.lon } : null;
}

const same = (a: PlaceValue | null, b: PlaceValue | null) => a?.state === b?.state && a?.city === b?.city && a?.street === b?.street && a?.lat === b?.lat && a?.lon === b?.lon;

/** The member's one real location: state, city and, if they like, a street. */
export function PlaceForm({ place, onSaved }: { place: ProfileDto["place"]; onSaved?: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const saved = fromProfile(place);
  const [value, setValue] = useState<PlaceValue | null>(saved);

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["me"] });
    await queryClient.invalidateQueries({ queryKey: ["field", "earth"] });
  };
  const save = useMutation({
    mutationFn: () => api<ProfileDto>("/api/me/place", { method: "PUT", body: value }),
    onSuccess: async (profile) => {
      await refresh();
      toast.push({ tone: "success", title: "Location saved", description: profile.place?.label ?? undefined });
      onSaved?.();
    },
  });
  const clear = useMutation({
    mutationFn: () => api<ProfileDto>("/api/me/place", { method: "DELETE" }),
    onSuccess: async () => {
      setValue(null);
      await refresh();
    },
  });

  return (
    <div className="flex flex-col gap-4">
      <PlacePicker value={value} onChange={setValue} streetHint="Only you see the street. Everyone else sees your city, or less if you choose so in Privacy." />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" onClick={() => save.mutate()} loading={save.isPending} disabled={!value || same(value, saved)}>
          {saved ? "Update location" : "Save location"}
        </Button>
        {place && (
          <Button type="button" variant="ghost" onClick={() => clear.mutate()} loading={clear.isPending}>
            Remove
          </Button>
        )}
        {saved && same(value, saved) && <span className="text-xs text-fog-400">Saved: {[saved.street, saved.city, saved.state].filter(Boolean).join(", ")}</span>}
      </div>
      <FormError message={save.error ? errorMessage(save.error) : clear.error ? errorMessage(clear.error) : null} />
    </div>
  );
}
