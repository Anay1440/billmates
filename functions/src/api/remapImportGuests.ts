import type { ImportJobRow } from "@billmates/schemas";
import { importJobRowSchema } from "@billmates/schemas";

export function replacePendingGuestIdsInRow(
  row: ImportJobRow,
  guestIdMap: ReadonlyMap<string, string>,
): ImportJobRow {
  if (guestIdMap.size === 0) return row;
  const mapId = (id: string) => guestIdMap.get(id) ?? id;
  return importJobRowSchema.parse({
    ...row,
    participants: row.participants.map((p) => ({
      ...p,
      personId: mapId(p.personId),
    })),
    participantIds: row.participantIds.map(mapId),
    contributions: row.contributions.map((c) => ({
      ...c,
      personId: mapId(c.personId),
    })),
    exactShares: row.exactShares.map((s) => ({
      ...s,
      personId: mapId(s.personId),
    })),
    percentageShares: row.percentageShares.map((s) => ({
      ...s,
      personId: mapId(s.personId),
    })),
    weightedShares: row.weightedShares.map((s) => ({
      ...s,
      personId: mapId(s.personId),
    })),
    itemized: row.itemized
      ? {
          ...row.itemized,
          items: row.itemized.items.map((it) => ({
            ...it,
            participantIds: it.participantIds.map(mapId),
          })),
          adjustmentAllocations: row.itemized.adjustmentAllocations
            ? {
                discount: row.itemized.adjustmentAllocations.discount?.map((e) => ({
                  ...e,
                  personId: mapId(e.personId),
                })),
                tax: row.itemized.adjustmentAllocations.tax?.map((e) => ({
                  ...e,
                  personId: mapId(e.personId),
                })),
                tip: row.itemized.adjustmentAllocations.tip?.map((e) => ({
                  ...e,
                  personId: mapId(e.personId),
                })),
              }
            : undefined,
        }
      : undefined,
    importedNet: row.importedNet
      ? {
          ...row.importedNet,
          netAllocations: row.importedNet.netAllocations.map((a) => ({
            ...a,
            personId: mapId(a.personId),
          })),
        }
      : undefined,
    repayment: row.repayment
      ? {
          ...row.repayment,
          fromPersonId: mapId(row.repayment.fromPersonId),
          toPersonId: mapId(row.repayment.toPersonId),
        }
      : row.repayment,
  });
}
