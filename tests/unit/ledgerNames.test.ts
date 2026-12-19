import { expect, it } from "vitest";
import {
  compactNames,
  createPersonLabeler,
} from "../../apps/web/src/common/ledgerNames";

it("uses first names unless another member shares one", () => {
  const label = compactNames([
    "Alex Singh",
    "alex Roy",
    "Dev Patel",
    "Dev Patel",
    "Priya",
  ]);
  expect(label("Alex Singh")).toBe("Alex S.");
  expect(label("alex Roy")).toBe("alex R.");
  expect(label("Dev Patel")).toBe("Dev");
  expect(label("Priya")).toBe("Priya");
});
it("retains distinguishable names when initials also collide", () => {
  const label = compactNames(["Sam Rivera", "Sam Reed", "Sam Lee", "Sam"]);
  expect(label("Sam Rivera")).toBe("Sam Rivera");
  expect(label("Sam Reed")).toBe("Sam Reed");
  expect(label("Sam Lee")).toBe("Sam L.");
  expect(label("Sam")).toBe("Sam");
});
it("labels self as you and disambiguates other people", () => {
  const label = createPersonLabeler(
    ["Alex Singh", "Alex Roy", "Dev Patel"],
    (id) => id === "u_me",
  );
  expect(label("u_me", "Alex Singh")).toBe("you");
  expect(label("u_other", "Alex Roy")).toBe("Alex R.");
  expect(label("u_dev", "Dev Patel")).toBe("Dev");

  const capLabel = createPersonLabeler(
    ["Alex Singh", "Alex Roy"],
    (id) => id === "u_me",
    "You",
  );
  expect(capLabel("u_me", "Alex Singh")).toBe("You");
});
