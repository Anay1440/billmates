/** A notification selects a dialog within the current page. Consuming it must
 * keep the same outlet mounted, including any unrelated search parameters. */
export function notificationDestination(pathname: string, search: string) {
  const params = new URLSearchParams(search);
  const expense = params.get("expense");
  const settlement = params.get("settlement");
  params.delete("expense");
  params.delete("settlement");
  const target = expense || settlement;
  return {
    view: params.size ? `${pathname}?${params}` : pathname,
    kind: expense ? "expense" : "settlement",
    // Never interpret user-supplied path segments as nested Firestore paths.
    id:
      target && !target.includes("/") && target !== "." && target !== ".."
        ? target
        : null,
    hasLink: expense !== null || settlement !== null,
  };
}
