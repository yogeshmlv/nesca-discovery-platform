/** Maps plain-language keywords (regex patterns) to Geoapify place categories. */
export const categories: Record<string, string> = {
  "pharmac|chemist|medicine": "healthcare.pharmacy",
  hospital: "healthcare.hospital",
  "doctor|clinic": "healthcare.clinic",
  health: "healthcare",
  "grocer|supermarket": "commercial.supermarket",
  "coffee|caf": "catering.cafe",
  pizza: "catering.restaurant.pizza",
  "restaurant|food": "catering.restaurant",
  atm: "service.financial.atm",
  "fuel|petrol|gas station": "service.vehicle.fuel",
  hotel: "accommodation.hotel",
  "park\\b": "leisure.park",
  bank: "service.financial.bank",
  bakery: "commercial.food_and_drink.bakery",
};

const FALLBACK_CATEGORIES =
  "commercial,catering,service,healthcare,accommodation,leisure,education,entertainment";

/**
 * Parses a plain-language search query into a Geoapify category, optional name filter,
 * and clamped search radius in meters (100 m to 25 km).
 */
export function intent(query: string, defaultRadiusKm: number) {
  const matchedPattern = Object.keys(categories).find((pattern) =>
    new RegExp(pattern, "i").test(query),
  );
  const inlineKm = Number(query.match(/(\d+(?:\.\d+)?)\s*km/i)?.[1]);
  const radiusKm = inlineKm || defaultRadiusKm;

  return {
    category: matchedPattern ? categories[matchedPattern] : FALLBACK_CATEGORIES,
    name: matchedPattern
      ? ""
      : query.replace(/near me|nearby|within .*/gi, "").trim(),
    radius: Math.min(25_000, Math.max(100, radiusKm * 1000)),
  };
}

/**
 * Calculates straight-line distance in meters between two lat/lon points
 * using the Haversine formula (Earth diameter = 12,742,000 m).
 */
export function distance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
) {
  const toRad = Math.PI / 180;
  const dLat = ((lat2 - lat1) * toRad) / 2;
  const dLon = ((lon2 - lon1) * toRad) / 2;

  const haversine =
    Math.sin(dLat) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon) ** 2;

  return Math.round(12_742_000 * Math.asin(Math.sqrt(haversine)));
}
