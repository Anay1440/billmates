import type { ImportPreviewResult } from "@billmates/schemas";

export const FORMAT_LABELS: Record<ImportPreviewResult["format"], string> = {
  splitwise_csv: "Splitwise CSV",
  billmates_csv: "BillMates CSV",
  billmates_json: "BillMates JSON",
};

type Participants = ImportPreviewResult["unresolvedParticipants"];

// The server omits resolved names. Keep their controls in file order for edits.
export function mergeImportParticipants(previous: Participants, unresolved: Participants) {
  const people = new Map(previous.map((person) => [person.rawName, person]));
  for (const person of unresolved) people.set(person.rawName, person);
  return [...people.values()];
}
