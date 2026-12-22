import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { expect, it } from "vitest";

const { runtimeEntry } = createRequire(import.meta.url)(
  "../../functions/runtimeEntry.mjs",
) as { runtimeEntry(source: string): string };

const source = `
  import "./options";
  export { createExpense, editExpense } from "./expenses";
  export { process as processRecurringExpenses } from "./scheduled";
`;

function load(target?: string) {
  const loaded: string[] = [];
  const module = { exports: {} };
  runInNewContext(runtimeEntry(source), {
    module,
    process: { env: { FUNCTION_TARGET: target } },
    require(path: string) {
      loaded.push(path);
      return { createExpense: "create", editExpense: "edit", process: "job" };
    },
  });
  return { loaded, handlers: module.exports };
}

it("sets options before loading only the named function's module", () => {
  expect(load("editExpense")).toEqual({
    loaded: ["./options", "./expenses"],
    handlers: { editExpense: "edit" },
  });
  expect(load("processRecurringExpenses")).toEqual({
    loaded: ["./options", "./scheduled"],
    handlers: { processRecurringExpenses: "job" },
  });
});

it("keeps CLI discovery intact and never resolves arbitrary module paths", () => {
  for (const target of [undefined, "unknown", "constructor", "../admin"]) {
    expect(load(target).loaded).toEqual(["./options", "./index"]);
  }
});

it("rejects wildcard exports that cannot be mapped to a single target", () => {
  expect(() => runtimeEntry('export * from "./expenses"')).toThrow(
    "Use named re-exports",
  );
});
