import type { PlaceInput } from "@allora-global/shared/contracts";
import { findState, haversineKm, type PlaceRef } from "@allora-global/shared/social";
import { errors } from "../platform/errors";
import { findCity } from "./cities";

/** How far a chosen point may sit from the centre of its city (large metro areas are wide). */
const CITY_REACH_KM = 120;

/**
 * Check a submitted place against the bundled list and return it in canonical form: a real state,
 * a listed city in that state, and a point that actually lies in or around that city.
 */
export function resolvePlace(input: PlaceInput, field = "place"): PlaceRef {
  const state = findState(input.state);
  if (!state) throw errors.validation("Choose a state from the list", { field: `${field}.state` });
  const city = findCity(input.city, state.code);
  if (!city) throw errors.validation(`Choose a city in ${state.name} from the list`, { field: `${field}.city` });
  if (haversineKm(input.lat, input.lon, city.lat, city.lon) > CITY_REACH_KM) {
    throw errors.validation(`That spot is not in ${city.name}`, { field: `${field}.street` });
  }
  const street = input.street && input.street.length > 0 ? input.street : null;
  return { state: state.name, city: city.name, street, lat: input.lat, lon: input.lon };
}
