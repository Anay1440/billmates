/** A notification selects a dialog within the current page. Consuming it must
 * keep the same outlet mounted, including any unrelated search parameters. */
export function notificationDestination(pathname: string, search: string) {
  const params = new URLSearchParams(search);
  const expense = params.get("expense");
  const settlement = params.get("settlement");
  const schedule = params.get("schedule");
  params.delete("expense");
  params.delete("settlement");
  params.delete("schedule");
  const target = expense || settlement || schedule;
  return {
    view: params.size ? `${pathname}?${params}` : pathname,
    kind: expense ? "expense" : settlement ? "settlement" : "schedule",
    // Never interpret user-supplied path segments as nested Firestore paths.
    id:
      target && !target.includes("/") && target !== "." && target !== ".."
        ? target
        : null,
    hasLink: expense !== null || settlement !== null || schedule !== null,
  };
}
