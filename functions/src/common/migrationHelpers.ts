import {
  computeProjectedImportBalances,
  formatIsoDateOnly,
  type ProjectedBalanceInputRow,
} from "@billmates/core";
import {
  expenseSchema,
  importPreviewResultSchema,
  settlementSchema,
  type ConcreteImportFormat,
  type GroupMember,
  type ImportIssue,
  type ImportJobRow,
  type ImportParticipantMapping,
  type ImportPreviewColumn,
  type ImportPreviewResult,
  type ImportPreviewRow,
  type ImportUnresolvedParticipant,
} from "@billmates/schemas";
import { db } from "../admin";

export { stripUndefinedDeep } from "@billmates/core";

export function normalizeName(value: string): string {
  return value.trim().replace(/^@+/, "").toLowerCase();
}

export interface ActiveGroupExistingMatch {
  readonly activeExpenseIds: Set<string>;
  readonly activeSettlementIds: Set<string>;
  readonly activeSourceIds: Set<string>;
  readonly activeSplitwiseKeys: Set<string>;
}

export async function loadExistingGroupImportKeys(
  groupId: string,
): Promise<ActiveGroupExistingMatch> {
  const [expSnap, setSnap] = await Promise.all([
    db
      .collection("expenses")
      .where("groupId", "==", groupId)
      .orderBy("createdAt", "desc")
      .limit(500)
      .get(),
    db
      .collection("settlements")
      .where("groupId", "==", groupId)
      .orderBy("createdAt", "desc")
      .limit(200)
      .get(),
  ]);

  const activeExpenseIds = new Set<string>();
  const activeSettlementIds = new Set<string>();
  const activeSourceIds = new Set<string>();
  const activeSplitwiseKeys = new Set<string>();

  for (const docSnap of expSnap.docs) {
    const parsed = expenseSchema.safeParse(docSnap.data());
    if (!parsed.success || parsed.data.status !== "active") continue;
    const e = parsed.data;
    activeExpenseIds.add(e.expenseId);
    if (e.importSource) {
      activeSourceIds.add(e.importSource.sourceId);
      if (
        e.importSource.format === "splitwise_csv" &&
        /^splitwise:\d+$/.test(e.importSource.sourceId)
      ) {
        const dateOnly = formatIsoDateOnly(e.expenseDate) ?? e.expenseDate;
        activeSplitwiseKeys.add(
          `${e.importSource.sourceRowId}|${dateOnly}|${e.description.trim().toLowerCase()}|${e.currency}|${e.totalMinor}`,
        );
      }
    }
  }

  for (const docSnap of setSnap.docs) {
    const parsed = settlementSchema.safeParse(docSnap.data());
    if (!parsed.success || parsed.data.status !== "active") continue;
    const s = parsed.data;
    activeSettlementIds.add(s.settlementId);
    if (s.importSource) {
      activeSourceIds.add(s.importSource.sourceId);
    }
  }

  return {
    activeExpenseIds,
    activeSettlementIds,
    activeSourceIds,
    activeSplitwiseKeys,
  };
}

export interface InternalImportPlan {
  readonly preview: ImportPreviewResult;
  readonly jobRows: ImportJobRow[];
  readonly pendingGuests: Array<{ normalizedKey: string; displayName: string }>;
}

export interface SourcePersonHint {
  readonly personId: string;
  readonly displayName: string;
  readonly username?: string | null;
}

export function buildPersonResolver(args: {
  members: readonly GroupMember[];
  participantMappings: Readonly<Record<string, ImportParticipantMapping>>;
  sourcePeople?: ReadonlyMap<string, SourcePersonHint>;
}) {
  const activeMembers = args.members.filter((m) => m.status === "active");
  const allMembersById = new Map(args.members.map((m) => [m.personId, m]));
  const activeById = new Map(activeMembers.map((m) => [m.personId, m]));
  const unresolvedMap = new Map<string, ImportUnresolvedParticipant>();
  const pendingGuestNames = new Map<string, string>();

  function resolve(
    rawKey: string,
    hintName?: string | null,
  ):
    | { ok: true; personId: string; displayName: string }
    | { ok: false; ignored?: boolean; reason: string } {
    const hint = args.sourcePeople?.get(rawKey);
    const label = hintName?.trim() || hint?.displayName || rawKey;
    const explicit =
      args.participantMappings[rawKey] ??
      args.participantMappings[label] ??
      (hint?.displayName
        ? args.participantMappings[hint.displayName]
        : undefined);

    if (explicit) {
      if (explicit.kind === "ignore") {
        return {
          ok: false,
          ignored: true,
          reason: `Participant "${label}" is ignored.`,
        };
      }
      if (explicit.kind === "existing") {
        const target = activeById.get(explicit.personId);
        if (!target) {
          return {
            ok: false,
            reason: `Mapped participant "${label}" is not an active member of this group.`,
          };
        }
        return {
          ok: true,
          personId: target.personId,
          displayName: target.displayName,
        };
      }
      const cleanName = explicit.displayName.trim();
      const norm = normalizeName(cleanName);
      pendingGuestNames.set(norm, cleanName);
      return {
        ok: true,
        personId: `pending_guest:${norm}`,
        displayName: cleanName,
      };
    }

    const directActive = activeById.get(rawKey);
    if (directActive) {
      return {
        ok: true,
        personId: directActive.personId,
        displayName: directActive.displayName,
      };
    }

    const directMember = allMembersById.get(rawKey);
    if (directMember && directMember.status === "former") {
      return {
        ok: false,
        reason: `${directMember.displayName} is a former member of this group. Remap or exclude this row.`,
      };
    }

    const normLabel = normalizeName(label);
    const normUsername = hint?.username ? normalizeName(hint.username) : null;
    const matches = activeMembers.filter(
      (m) =>
        normalizeName(m.displayName) === normLabel ||
        (m.username && normalizeName(m.username) === normLabel) ||
        (normUsername &&
          (normalizeName(m.displayName) === normUsername ||
            (m.username && normalizeName(m.username) === normUsername))),
    );

    if (matches.length === 1) {
      return {
        ok: true,
        personId: matches[0]!.personId,
        displayName: matches[0]!.displayName,
      };
    }
    if (matches.length > 1) {
      const reason = `Multiple active group members match "${label}". Choose one explicitly.`;
      unresolvedMap.set(label, {
        rawName: label,
        reason,
        matchingPersonIds: matches.map((m) => m.personId),
      });
      return { ok: false, reason };
    }

    const reason = `No active group member matches "${label}". Map to a member or create a guest.`;
    unresolvedMap.set(label, {
      rawName: label,
      reason,
      matchingPersonIds: [],
    });
    return { ok: false, reason };
  }

  return {
    resolve,
    getUnresolved: () => Array.from(unresolvedMap.values()),
    getPendingGuests: () =>
      Array.from(pendingGuestNames.entries()).map(
        ([normalizedKey, displayName]) => ({
          normalizedKey,
          displayName,
        }),
      ),
  };
}

export function summarizePreview(args: {
  format: ConcreteImportFormat;
  groupId: string;
  importId: string;
  columns: ImportPreviewColumn[];
  detectedMapping: ImportPreviewResult["detectedMapping"];
  unresolvedParticipants: ImportUnresolvedParticipant[];
  previewRows: ImportPreviewRow[];
  projectionInputs: ProjectedBalanceInputRow[];
  people: readonly { personId: string; displayName: string }[];
  issues: ImportIssue[];
}): ImportPreviewResult {
  const { projectedBalances, totalsByCurrency } =
    computeProjectedImportBalances(args.projectionInputs, args.people);

  const counts = {
    total: args.previewRows.length,
    ready: args.previewRows.filter((r) => r.status === "ready").length,
    held: args.previewRows.filter((r) => r.status === "held").length,
    invalid: args.previewRows.filter((r) => r.status === "invalid").length,
    skipped: args.previewRows.filter((r) => r.status === "skipped").length,
    duplicates: args.previewRows.filter((r) => r.duplicateCandidate).length,
    expenses: args.previewRows.filter(
      (r) => r.status === "ready" && r.kind === "expense",
    ).length,
    repayments: args.previewRows.filter(
      (r) => r.status === "ready" && r.kind === "repayment",
    ).length,
    importedNet: args.previewRows.filter(
      (r) => r.status === "ready" && r.kind === "imported_net",
    ).length,
  };

  return importPreviewResultSchema.parse({
    format: args.format,
    groupId: args.groupId,
    importId: args.importId,
    columns: args.columns,
    detectedMapping: args.detectedMapping,
    unresolvedParticipants: args.unresolvedParticipants,
    rows: args.previewRows,
    counts,
    projectedBalances,
    totalsByCurrency,
    issues: args.issues,
  });
}
