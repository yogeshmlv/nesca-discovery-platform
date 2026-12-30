import { expect, test } from "vitest";
import { distance, intent } from "./search";
test("plain language pharmacy", () =>
  expect(intent("pharmacies near me", 5).category).toBe("healthcare.pharmacy"));
test("radius override", () =>
  expect(intent("coffee within 2 km", 5).radius).toBe(2000));
test("distance in meters", () => expect(distance(0, 0, 0, 1)).toBe(111195));
