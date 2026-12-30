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
export function intent(q: string, r: number) {
  const pattern = Object.keys(categories).find((p) =>
    new RegExp(p, "i").test(q),
  );
  const km = Number(q.match(/(\d+(?:\.\d+)?)\s*km/i)?.[1]) || r;
  return {
    category: pattern
      ? categories[pattern]
      : "commercial,catering,service,healthcare,accommodation,leisure,education,entertainment",
    name: pattern ? "" : q.replace(/near me|nearby|within .*/gi, "").trim(),
    radius: Math.min(25000, Math.max(100, km * 1000)),
  };
}
export function distance(a: number, b: number, x: number, y: number) {
  const d = Math.PI / 180;
  return Math.round(
    12742000 *
      Math.asin(
        Math.sqrt(
          Math.sin(((x - a) * d) / 2) ** 2 +
            Math.cos(a * d) *
              Math.cos(x * d) *
              Math.sin(((y - b) * d) / 2) ** 2,
        ),
      ),
  );
}
