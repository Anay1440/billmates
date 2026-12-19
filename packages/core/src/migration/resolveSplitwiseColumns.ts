import { parseCsv } from "../common/csv";
import {
  normalizeName,
  suggestSplitwiseColumnMapping,
  type ImportIssueLike,
  type ResolvedSplitwiseColumn,
} from "../common/splitwiseTypes";

export function resolveSplitwiseColumns({
  args,
}: {
  args: Parameters<typeof import("./splitwisePreview").buildSplitwisePreview>[0];
}) {
  const parsed = parseCsv(args.content);
  const mapping = suggestSplitwiseColumnMapping(parsed.headers);
  if (args.columnMapping) {
    const cm = args.columnMapping;
    if (cm.dateColumn !== undefined) mapping.dateColumn = cm.dateColumn;
    if (cm.descriptionColumn !== undefined) mapping.descriptionColumn = cm.descriptionColumn;
    if (cm.categoryColumn !== undefined) mapping.categoryColumn = cm.categoryColumn;
    if (cm.costColumn !== undefined) mapping.costColumn = cm.costColumn;
    if (cm.currencyColumn !== undefined) mapping.currencyColumn = cm.currencyColumn;
    if (cm.netColumns && cm.netColumns.length > 0) {
      mapping.netColumns = [...cm.netColumns];
    }
    if (cm.ignoredColumns) {
      mapping.ignoredColumns = Array.from(new Set([...mapping.ignoredColumns, ...cm.ignoredColumns]));
    }
  }
  const ignoredSet = new Set(mapping.ignoredColumns);
  const personHeaderSet = new Set(mapping.netColumns);
  for (const header of Array.from(personHeaderSet)) {
    if (header === mapping.dateColumn || header === mapping.descriptionColumn) {
      personHeaderSet.delete(header);
    }
  }
  for (const header of mapping.ignoredColumns) personHeaderSet.delete(header);

  const issues: ImportIssueLike[] = [];
  for (const error of parsed.errors) {
    issues.push({ code: "csv_parse_error", message: error, severity: "error" });
  }
  for (const requiredHeader of [
    mapping.dateColumn,
    mapping.descriptionColumn,
    mapping.costColumn,
    mapping.currencyColumn,
  ]) {
    if (requiredHeader && !parsed.headers.includes(requiredHeader)) {
      issues.push({
        code: "mapped_column_missing",
        message: `Mapped column "${requiredHeader}" was not found in the CSV header.`,
        severity: "warning",
      });
    }
  }
  if (!mapping.descriptionColumn) {
    issues.push({
      code: "missing_description_column",
      message: "No description column was detected.",
      severity: "warning",
    });
  }

  const headerIndex = new Map<string, number>();
  parsed.headers.forEach((header, index) => {
    if (!headerIndex.has(header)) headerIndex.set(header, index);
  });

  const personMappings = args.participantMappings ?? {};
  const resolvedByHeader = new Map<string, ResolvedSplitwiseColumn>();
  const activePeople = args.people.filter((p) => p.status !== "former");

  for (const rawHeader of parsed.headers) {
    const header = rawHeader.trim();
    if (!header) continue;
    if (header === mapping.dateColumn) {
      resolvedByHeader.set(header, {
        rawHeader: header,
        suggestedRole: "date",
        resolution: "not_person",
        resolvedPersonId: null,
        resolvedDisplayName: null,
        matchingPersonIds: [],
      });
      continue;
    }
    if (header === mapping.descriptionColumn) {
      resolvedByHeader.set(header, {
        rawHeader: header,
        suggestedRole: "description",
        resolution: "not_person",
        resolvedPersonId: null,
        resolvedDisplayName: null,
        matchingPersonIds: [],
      });
      continue;
    }
    if (header === mapping.categoryColumn) {
      resolvedByHeader.set(header, {
        rawHeader: header,
        suggestedRole: "category",
        resolution: "not_person",
        resolvedPersonId: null,
        resolvedDisplayName: null,
        matchingPersonIds: [],
      });
      continue;
    }
    if (header === mapping.costColumn) {
      resolvedByHeader.set(header, {
        rawHeader: header,
        suggestedRole: "cost",
        resolution: "not_person",
        resolvedPersonId: null,
        resolvedDisplayName: null,
        matchingPersonIds: [],
      });
      continue;
    }
    if (header === mapping.currencyColumn) {
      resolvedByHeader.set(header, {
        rawHeader: header,
        suggestedRole: "currency",
        resolution: "not_person",
        resolvedPersonId: null,
        resolvedDisplayName: null,
        matchingPersonIds: [],
      });
      continue;
    }
    if (ignoredSet.has(header) || !personHeaderSet.has(header)) {
      resolvedByHeader.set(header, {
        rawHeader: header,
        suggestedRole: "ignore",
        resolution: "ignored",
        resolvedPersonId: null,
        resolvedDisplayName: null,
        matchingPersonIds: [],
      });
      continue;
    }

    const explicit = personMappings[header] ?? personMappings[header.trim()];
    if (explicit) {
      if (explicit.kind === "ignore") {
        resolvedByHeader.set(header, {
          rawHeader: header,
          suggestedRole: "ignore",
          resolution: "ignored",
          resolvedPersonId: null,
          resolvedDisplayName: null,
          matchingPersonIds: [],
        });
        continue;
      }
      if (explicit.kind === "existing") {
        const person = args.people.find((p) => p.personId === explicit.personId);
        if (person && person.status !== "former") {
          resolvedByHeader.set(header, {
            rawHeader: header,
            suggestedRole: "net",
            resolution: "resolved",
            resolvedPersonId: person.personId,
            resolvedDisplayName: person.displayName,
            matchingPersonIds: [person.personId],
          });
          continue;
        }
        resolvedByHeader.set(header, {
          rawHeader: header,
          suggestedRole: "net",
          resolution: "unmapped",
          resolvedPersonId: null,
          resolvedDisplayName: null,
          matchingPersonIds: [],
          reason: "Mapped member is not an active member of this group.",
        });
        continue;
      }
      const guestName = explicit.displayName.trim();
      resolvedByHeader.set(header, {
        rawHeader: header,
        suggestedRole: "net",
        resolution: "resolved",
        resolvedPersonId: `pending_guest:${normalizeName(guestName)}`,
        resolvedDisplayName: guestName,
        matchingPersonIds: [],
      });
      continue;
    }

    const rawName = normalizeName(header);
    const matches = activePeople.filter(
      (p) =>
        normalizeName(p.displayName) === rawName ||
        (p.username ? normalizeName(p.username) === rawName : false),
    );
    if (matches.length === 1) {
      resolvedByHeader.set(header, {
        rawHeader: header,
        suggestedRole: "net",
        resolution: "resolved",
        resolvedPersonId: matches[0]!.personId,
        resolvedDisplayName: matches[0]!.displayName,
        matchingPersonIds: [matches[0]!.personId],
      });
    } else if (matches.length > 1) {
      resolvedByHeader.set(header, {
        rawHeader: header,
        suggestedRole: "net",
        resolution: "ambiguous",
        resolvedPersonId: null,
        resolvedDisplayName: null,
        matchingPersonIds: matches.map((m) => m.personId),
        reason: `Multiple group members match "${header}". Choose one explicitly.`,
      });
    } else {
      resolvedByHeader.set(header, {
        rawHeader: header,
        suggestedRole: "net",
        resolution: "unmapped",
        resolvedPersonId: null,
        resolvedDisplayName: null,
        matchingPersonIds: [],
        reason: `No active group member matches "${header}". Map this column to a member or create a guest.`,
      });
    }
  }

  const activeNetHeaders = mapping.netColumns.filter(
    (header) => personHeaderSet.has(header) && resolvedByHeader.get(header)?.suggestedRole === "net",
  );
  return { parsed, mapping, issues, headerIndex, resolvedByHeader, activeNetHeaders };
}
