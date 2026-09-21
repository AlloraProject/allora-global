/** Best-effort city and region for a device fix. Failure leaves the label for the member to type. */
export async function suggestPlaceLabel(lat: number, lon: number): Promise<string | null> {
  try {
    const url = new URL("https://nominatim.openstreetmap.org/reverse");
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("lat", String(lat));
    url.searchParams.set("lon", String(lon));
    url.searchParams.set("zoom", "10");
    const response = await fetch(url, {
      headers: { accept: "application/json", "user-agent": "AlloraGlobal/0.1 (place label)" },
      signal: AbortSignal.timeout(4_000),
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { address?: { city?: string; town?: string; village?: string; state?: string } };
    const address = body.address ?? {};
    const city = address.city || address.town || address.village;
    if (city && address.state) return `${city}, ${address.state}`;
    return address.state ?? city ?? null;
  } catch {
    return null;
  }
}

export function placeParts(label: string): { city: string; state: string } {
  const parts = label
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length >= 2) return { city: parts.slice(0, -1).join(", "), state: parts.at(-1)! };
  const only = parts[0] ?? label.trim();
  return { city: only, state: only };
}
