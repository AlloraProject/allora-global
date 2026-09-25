"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { MapPin } from "lucide-react";
import { useState } from "react";
import { api, errorMessage } from "@/lib/api";
import type { ProfileDto } from "@allora-global/shared/contracts";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";

export function PlaceForm({ place }: { place: ProfileDto["place"] }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [label, setLabel] = useState(place?.label ?? "");
  const [fix, setFix] = useState<{ lat: number; lon: number } | null>(place ? { lat: place.lat, lon: place.lon } : null);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () => api<ProfileDto>("/api/me/place", { method: "PUT", body: { lat: fix!.lat, lon: fix!.lon, label: label.trim() } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      await queryClient.invalidateQueries({ queryKey: ["field", "earth"] });
      toast.push({ tone: "success", title: "Location saved", description: "You now stand on Earth at this fix." });
    },
  });
  const clear = useMutation({
    mutationFn: () => api<ProfileDto>("/api/me/place", { method: "DELETE" }),
    onSuccess: async () => {
      setFix(null);
      setLabel("");
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      await queryClient.invalidateQueries({ queryKey: ["field", "earth"] });
    },
  });

  function locate() {
    setLocateError(null);
    if (!navigator.geolocation) {
      setLocateError("This browser has no location service.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const next = { lat: position.coords.latitude, lon: position.coords.longitude };
        setFix(next);
        try {
          const suggested = await api<{ label: string | null }>(`/api/me/place/suggest?lat=${next.lat}&lon=${next.lon}`);
          if (suggested.label) setLabel(suggested.label);
        } catch {
          // The member can type the place name.
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocating(false);
        setLocateError("Location was blocked. Allow it for this site, then try again.");
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" onClick={locate} loading={locating} icon={<MapPin className="size-4" />}>
          Use this device
        </Button>
        {fix && (
          <span className="num text-xs text-fog-400">
            {fix.lat.toFixed(4)}, {fix.lon.toFixed(4)}
          </span>
        )}
      </div>
      <Field label="Place" hint="City and state, as you want them shown. This is not a virtual zone." error={locateError}>
        {(attrs) => <Input {...attrs} value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Brooklyn, New York" />}
      </Field>
      <div className="flex gap-2">
        <Button type="button" onClick={() => save.mutate()} loading={save.isPending} disabled={!fix || label.trim().length < 2}>
          Save location
        </Button>
        {place && (
          <Button type="button" variant="ghost" onClick={() => clear.mutate()} loading={clear.isPending}>
            Remove
          </Button>
        )}
      </div>
      <FormError message={save.error ? errorMessage(save.error) : clear.error ? errorMessage(clear.error) : null} />
    </div>
  );
}
