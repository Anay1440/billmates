import type { ImportPreviewResult } from "@billmates/schemas";

export const FORMAT_LABELS: Record<ImportPreviewResult["format"], string> = {
  splitwise_csv: "Splitwise CSV",
  billmates_csv: "BillMates CSV",
  billmates_json: "BillMates JSON",
};
