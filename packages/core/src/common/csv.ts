export type CsvDelimiter = "," | ";" | "\t";

export interface ParsedCsvRow {
  readonly rowNumber: number;
  readonly cells: readonly string[];
}

export interface ParsedCsv {
  readonly delimiter: CsvDelimiter;
  readonly headers: readonly string[];
  readonly rows: readonly ParsedCsvRow[];
  readonly errors: readonly string[];
}

function detectDelimiter(firstLine: string): CsvDelimiter {
  let comma = 0;
  let semicolon = 0;
  let tab = 0;
  let inQuotes = false;
  for (let i = 0; i < firstLine.length; i += 1) {
    const ch = firstLine[i];
    if (ch === '"') {
      if (inQuotes && firstLine[i + 1] === '"') {
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes) {
      if (ch === "\r" || ch === "\n") break;
      if (ch === ",") comma += 1;
      else if (ch === ";") semicolon += 1;
      else if (ch === "\t") tab += 1;
    }
  }
  if (semicolon > comma && semicolon >= tab) return ";";
  if (tab > comma && tab > semicolon) return "\t";
  return ",";
}

/**
 * RFC-4180 style CSV parser supporting quoted fields, escaped quotes, embedded
 * commas/newlines, CRLF/LF line endings and automatic comma/semicolon/tab detection.
 */
export function parseCsv(input: string): ParsedCsv {
  const text = input.replace(/^\uFEFF/, "");
  const delimiter = detectDelimiter(text.replace(/^(?:[ ]*(?:\r\n?|\n))+/, ""));

  const records: string[][] = [];
  const errors: string[] = [];
  let currentRow: string[] = [];
  let field = "";
  let inQuotes = false;
  let fieldStarted = false;
  let quoteClosed = false;
  let i = 0;

  const pushField = () => {
    currentRow.push(field);
    field = "";
    fieldStarted = false;
    quoteClosed = false;
  };
  const pushRow = () => {
    pushField();
    const isEmpty = currentRow.every((cell) => cell.trim() === "");
    if (!isEmpty) records.push(currentRow);
    currentRow = [];
  };

  while (i < text.length) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        quoteClosed = true;
        inQuotes = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }

    if (ch === '"' && !fieldStarted) {
      inQuotes = true;
      fieldStarted = true;
      i += 1;
      continue;
    }
    if (ch === delimiter) {
      pushField();
      i += 1;
      continue;
    }
    if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      i += 1;
      pushRow();
      continue;
    }
    if (quoteClosed || ch === '"') {
      errors.push(
        "Unexpected quote or text after closing quote in CSV record " +
          (records.length + 1) +
          ".",
      );
      break;
    }
    field += ch;
    fieldStarted = true;
    i += 1;
  }

  if (inQuotes) {
    errors.push("Unterminated quoted field in CSV.");
  }
  if (field.length > 0 || currentRow.length > 0) {
    pushRow();
  }

  const headerRow = records.shift();
  const headers = (headerRow ?? []).map((cell) => cell.trim());
  const rows: ParsedCsvRow[] = records.map((cells, index) => ({
    rowNumber: index + 2,
    cells,
  }));

  if (!headers.length || headers.some((header) => !header)) {
    errors.push("CSV requires a nonempty name for each column.");
  } else if (new Set(headers.map((header) => header.toLowerCase())).size !== headers.length) {
    errors.push(
      "Duplicate CSV column names. Give each column a distinct name.",
    );
  }
  const mismatch = rows.find((row) => row.cells.length !== headers.length);
  if (mismatch) {
    errors.push(
      "Row " +
        mismatch.rowNumber +
        ": expected " +
        headers.length +
        " columns, found " +
        mismatch.cells.length +
        ".",
    );
  }
  return { delimiter, headers, rows: errors.length ? [] : rows, errors };
}

function escapeCsvField(value: string, delimiter: CsvDelimiter): string {
  if (
    value.includes('"') ||
    value.includes("\n") ||
    value.includes("\r") ||
    value.includes(delimiter)
  ) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function serializeCsv(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<string | number | null | undefined>>,
  delimiter: CsvDelimiter = ",",
): string {
  const lines: string[] = [
    headers.map((h) => escapeCsvField(String(h), delimiter)).join(delimiter),
  ];
  for (const row of rows) {
    lines.push(
      row
        .map((cell) =>
          escapeCsvField(
            cell === null || cell === undefined ? "" : String(cell),
            delimiter,
          ),
        )
        .join(delimiter),
    );
  }
  return `${lines.join("\r\n")}\r\n`;
}

// --- Decimal / date helpers --------------------------------------------------------
