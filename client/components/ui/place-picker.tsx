"use client";

import { useQuery } from "@tanstack/react-query";
import { Building2, LocateFixed, MapPin, Navigation } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import type { CityDto, StreetDto } from "@allora-global/shared/contracts";
import { findState, US_STATE_LIST, type UsState } from "@allora-global/shared/social";
import { api } from "@/lib/api";
import { Combobox, type ComboOption } from "./combobox";

/** A real place: a US state, a city in it, and optionally a street, address or named spot. */
export interface PlaceValue {
  state: string;
  city: string;
  street: string | null;
  lat: number;
  lon: number;
}

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

function stateOptions(query: string): ComboOption<UsState>[] {
  const q = query.trim().toLowerCase();
  const all = US_STATE_LIST.map((state) => ({ key: state.code, label: state.name, detail: state.code, value: state }));
  if (!q) return all;
  const starts = all.filter((option) => option.label.toLowerCase().startsWith(q) || option.value.code.toLowerCase() === q);
  const contains = all.filter((option) => !starts.includes(option) && option.label.toLowerCase().includes(q));
  return [...starts, ...contains];
}

const people = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/**
 * State, then city, then (optionally) a street or spot. Each field narrows as you type and can be
 * picked straight from its list. Typing a city first is fine: choosing it fills in the state.
 * "Use my location" fills all of them from the device.
 */
export function PlacePicker({
  value,
  onChange,
  street = true,
  streetLabel = "Street or spot",
  streetHint,
  device = true,
  error,
}: {
  value: PlaceValue | null;
  onChange: (place: PlaceValue | null) => void;
  /** Offer the third step. Without it the place is a city. */
  street?: boolean;
  streetLabel?: string;
  streetHint?: ReactNode;
  /** Offer "Use my location". */
  device?: boolean;
  error?: string | null;
}) {
  const id = useId();
  const cityInput = useRef<HTMLInputElement>(null);
  const streetInput = useRef<HTMLInputElement>(null);

  // A state can be chosen before any city. It is held here only until a city completes the place.
  const [pendingState, setPendingState] = useState("");
  const stateName = value?.state ?? pendingState;

  const [stateQuery, setStateQuery] = useState("");
  const [cityQuery, setCityQuery] = useState("");
  const [streetQuery, setStreetQuery] = useState("");
  const citySearch = useDebounced(cityQuery.trim(), 140);
  const streetSearch = useDebounced(streetQuery.trim(), 280);

  const cities = useQuery({
    queryKey: ["places", "cities", stateName, citySearch],
    queryFn: ({ signal }) => api<{ items: CityDto[] }>(`/api/places/cities?limit=10${stateName ? `&state=${encodeURIComponent(stateName)}` : ""}${citySearch ? `&q=${encodeURIComponent(citySearch)}` : ""}`, { signal }),
    staleTime: 10 * 60_000,
    placeholderData: (previous) => previous,
  });

  const streets = useQuery({
    queryKey: ["places", "streets", value?.city, value?.state, streetSearch],
    queryFn: ({ signal }) =>
      api<{ items: StreetDto[]; available: boolean }>(
        `/api/places/streets?q=${encodeURIComponent(streetSearch)}&city=${encodeURIComponent(value!.city)}&state=${encodeURIComponent(value!.state)}&lat=${value!.lat}&lon=${value!.lon}`,
        { signal },
      ),
    enabled: street && Boolean(value) && streetSearch.length >= 3,
    staleTime: 10 * 60_000,
    retry: false,
  });

  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);

  function locate() {
    setLocateError(null);
    if (!navigator.geolocation) {
      setLocateError("This browser has no location service. Choose your state and city below.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const found = await api<{ place: PlaceValue | null }>(`/api/places/locate?lat=${position.coords.latitude}&lon=${position.coords.longitude}`);
          if (found.place) onChange(street ? found.place : { ...found.place, street: null });
          else setLocateError("That spot is not near a US city we list. Choose your state and city below.");
        } catch {
          setLocateError("We couldn't look that up just now. Choose your state and city below.");
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocating(false);
        setLocateError("Location is blocked for this site. Allow it in your browser, or choose your state and city below.");
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
    );
  }

  const cityOptions = useMemo<ComboOption<CityDto>[]>(
    () =>
      (cities.data?.items ?? []).map((city) => ({
        key: `${city.stateCode}:${city.name}:${city.lat}`,
        label: city.name,
        detail: stateName ? `${people.format(city.population)} people` : `${city.state} · ${people.format(city.population)} people`,
        value: city,
      })),
    [cities.data, stateName],
  );

  const typedStreet = streetQuery.trim();
  const streetOptions = useMemo<ComboOption<StreetDto>[]>(
    () => (typedStreet.length >= 3 && streets.data ? streets.data.items.map((item) => ({ key: `${item.label}:${item.lat}:${item.lon}`, label: item.label, detail: item.detail, value: item })) : []),
    [streets.data, typedStreet],
  );
  const streetNote =
    typedStreet.length < 3
      ? "Type at least 3 letters of a street, address or place name"
      : streets.data && !streets.data.available
        ? "Street search is not answering right now. Your city is enough to continue."
        : streets.isError
          ? "Street search is not answering right now. Your city is enough to continue."
          : `Nothing in ${value?.city ?? "this city"} matches that. Try a street name or a nearby landmark.`;

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-state`} className="text-[13px] font-medium text-fog-200">
            State
          </label>
          <Combobox<UsState>
            id={`${id}-state`}
            value={stateName}
            placeholder="Type or choose a state"
            icon={<Navigation className="size-4" />}
            options={stateOptions(stateQuery)}
            onQuery={setStateQuery}
            note="No state matches that"
            invalid={Boolean(error) && !stateName}
            onSelect={(option) => {
              if (option.value.name !== stateName) {
                setPendingState(option.value.name);
                if (value) onChange(null);
              }
              setCityQuery("");
              requestAnimationFrame(() => cityInput.current?.focus());
            }}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-city`} className="text-[13px] font-medium text-fog-200">
            City
          </label>
          <Combobox<CityDto>
            id={`${id}-city`}
            ref={cityInput}
            value={value?.city ?? ""}
            placeholder={stateName ? `Type or choose a city in ${findState(stateName)?.name ?? stateName}` : "Type a city"}
            icon={<Building2 className="size-4" />}
            options={cityOptions}
            loading={cities.isFetching && cityOptions.length === 0}
            onQuery={setCityQuery}
            note={cities.isError ? "Cities could not be loaded. Check your connection." : stateName ? `No city in ${stateName} matches that` : "No city matches that"}
            invalid={Boolean(error) && !value}
            onSelect={(option) => {
              const city = option.value;
              setPendingState(city.state);
              setStreetQuery("");
              onChange({ state: city.state, city: city.name, street: null, lat: city.lat, lon: city.lon });
              if (street) requestAnimationFrame(() => streetInput.current?.focus());
            }}
          />
        </div>

        {street && (
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label htmlFor={`${id}-street`} className="flex items-baseline gap-2 text-[13px] font-medium text-fog-200">
              {streetLabel} <span className="text-xs font-normal text-fog-500">optional</span>
            </label>
            <Combobox<StreetDto>
              id={`${id}-street`}
              ref={streetInput}
              value={value?.street ?? ""}
              placeholder={value ? `Search streets and places in ${value.city}` : "Choose a city first"}
              icon={<MapPin className="size-4" />}
              disabled={!value}
              options={streetOptions}
              loading={typedStreet.length >= 3 && (streets.isFetching || typedStreet !== streetSearch)}
              onQuery={setStreetQuery}
              note={streetNote}
              onSelect={(option) => value && onChange({ ...value, street: option.value.label, lat: option.value.lat, lon: option.value.lon })}
              onClear={() => {
                if (!value) return;
                const centre = cities.data?.items.find((city) => city.name === value.city && city.state === value.state);
                // Back to the city itself. Its centre is looked up again if the list has moved on.
                if (centre) onChange({ ...value, street: null, lat: centre.lat, lon: centre.lon });
                else
                  void api<{ items: CityDto[] }>(`/api/places/cities?limit=5&state=${encodeURIComponent(value.state)}&q=${encodeURIComponent(value.city)}`).then((found) => {
                    const city = found.items.find((item) => item.name === value.city);
                    onChange({ ...value, street: null, lat: city?.lat ?? value.lat, lon: city?.lon ?? value.lon });
                  });
              }}
            />
            {streetHint && <p className="text-xs leading-relaxed text-fog-400">{streetHint}</p>}
          </div>
        )}
      </div>

      {device && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <button
            type="button"
            onClick={locate}
            disabled={locating}
            className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-[13px] text-fog-200 transition-colors hover:border-line-strong hover:text-fog-50 disabled:opacity-50"
          >
            {locating ? <span className="combo-spinner" aria-hidden="true" /> : <LocateFixed className="size-3.5 text-accent" />}
            {locating ? "Finding you…" : "Use my location"}
          </button>
          <span className="text-xs text-fog-500">Fills these in from this device. Nothing is saved until you save.</span>
        </div>
      )}

      {(error || locateError) && (
        <p role="alert" className="text-xs text-bad">
          {error ?? locateError}
        </p>
      )}
    </div>
  );
}
