import type { City } from "./constants";

export type Location = { lat: number; lng: number };

/** Default address for users who only give a city: the average of its restaurants' locations. */
export const CITY_CENTRES: Record<City, Location> = {
  Bengaluru: { lat: 12.968, lng: 77.5871 },
  Chennai: { lat: 13.0689, lng: 80.2747 },
  Delhi: { lat: 28.6225, lng: 77.2146 },
  Hyderabad: { lat: 17.3892, lng: 78.4804 },
  Mumbai: { lat: 19.059, lng: 72.8782 },
  Pune: { lat: 18.5116, lng: 73.8745 },
};

const EARTH_RADIUS_KM = 6371;
/** Roads are longer than a straight line. */
const ROAD_FACTOR = 1.3;
const SPEED_KMH = 25;

export function distanceKm(a: Location, b: Location) {
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

export function travelMinutes(from: Location, to: Location) {
  return Math.ceil(((distanceKm(from, to) * ROAD_FACTOR) / SPEED_KMH) * 60);
}

/** Dishes are cooked side by side, so the slowest one sets the preparation time. */
export function etaMinutes(prepMinutes: readonly number[], restaurant: Location, user: Location) {
  if (prepMinutes.length === 0) throw new Error("Cannot work out an ETA without any dishes.");
  return Math.max(...prepMinutes) + travelMinutes(restaurant, user);
}
