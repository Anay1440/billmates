import { ArrowLeft, ChevronRight, HardDrive, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { ConfirmDialog } from "../common/ConfirmDialog";
import { Checkbox, Radio, RadioGroup } from "../common/Controls";
import { UserAvatar } from "../common/UserAvatar";
import { useBackDismiss } from "../common/useBackDismiss";
import { usePictures } from "../common/usePictures";
import { byteSize, choices, cutoff, formatSize, sumUsage } from "../common/storageUsage";
import { useAppShell } from "../components/AppShell";
import { useOffline } from "../offline/OfflineContext";
import { clearStorage, inspectStorage, type SavedLedger } from "../offline/manageStorage";

type Report = Awaited<ReturnType<typeof inspectStorage>>;
type Ledger = {
  id: string;
  name: string;
  avatarUrl?: string | null;
  pictureUid?: string | null;
  scopes: SavedLedger[];
};
const card = "rounded-2xl border border-[var(--bm-border)] bg-[var(--bm-surface)] p-4 sm:p-5";
const line = "flex items-center justify-between gap-3 py-2 text-sm";
const muted = "text-sm text-[var(--bm-text-muted)]";
const count = (n: number) => n.toLocaleString() + (n === 1 ? " entry" : " entries");
const label = (days: number) => days === 0 ? "All saved history" :
  days === 14 ? "Older than 2 weeks" : "Older than " + days + " days";

function groupLedgers(rows: SavedLedger[], shell: ReturnType<typeof useAppShell>) {
  const ledgers = new Map<string, Ledger>();
  const people = shell.friends.map(f => f.senderUid === shell.account.uid ? f.recipientProfile : f.senderProfile);
  for (const scope of rows) {
    const t = scope.target;
    let id: string, name: string, avatarUrl: string | null = null, pictureUid: string | null = null;
    if (t.kind === "friend") {
      const person = people.find(p => t.theirs.includes(p.uid));
      const guest = shell.guests.find(g => t.theirs.includes(g.guestId));
      const uid = person?.uid ?? guest?.claimedByUid ?? t.theirs[0]!;
      id = "friend:" + uid;
      name = person?.displayName ?? guest?.displayName ?? "Friend · " + uid.slice(-6);
      pictureUid = uid;
    } else {
      const group = t.kind === "group" ? shell.groups.find(g => g.groupId === t.gid) : undefined;
      id = t.kind + ":" + t.gid;
      name = t.kind === "personal" ? "Personal" :
        group?.name ?? "Group · " + t.gid.slice(-6);
      avatarUrl = t.kind === "personal" ? shell.account.personalGroupAvatarUrl ?? null :
        group?.avatarUrl ?? null;
    }
    const ledger = ledgers.get(id) ?? { id, name, avatarUrl, pictureUid, scopes: [] };
    ledger.scopes.push(scope);
    ledgers.set(id, ledger);
  }
  return [...ledgers.values()].map(l => {
    const usages = l.scopes.map(s => s.usage);
    return { ...l, usages, ...sumUsage(usages) };
  }).sort((a, b) => b.bytes - a.bytes);
}

export function ManageStorage() {
  const shell = useAppShell();
  const uid = shell.account.uid;
  const { pendingDrafts } = useOffline();
  const [report, setReport] = useState<Report>();
  const [version, refresh] = useState(0);
  const [mode, open] = useState("");
  const [days, setDays] = useState(14);
  const [excluded, exclude] = useState<string[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function overview() {
    setConfirm(false);
    open("");
    exclude([]);
    setDays(14);
  }
  useBackDismiss(!!mode, overview, !busy);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [mode, version]);
  useEffect(() => {
    let active = true;
    setError("");
    setReport(undefined);
    inspectStorage(uid).then(data => {
      if (active) setReport(data);
    }).catch(() => {
      if (active) setError("Couldn’t read device storage. Try refreshing.");
    });
    return () => { active = false; };
  }, [uid, version]);

  const ledgers = groupLedgers(report?.ledgers ?? [], shell);
  const pictures = usePictures(ledgers.map(l => l.pictureUid ?? null));
  const ledgerAvatar = (l: Ledger) => l.pictureUid ? pictures.get(l.pictureUid) ?? null : l.avatarUrl ?? null;
  const single = ledgers.find(l => l.id === mode);
  const bulk = mode === "bulk";
  const activity = mode === "activity";
  const picturesMode = mode === "pictures";
  const before = cutoff(days, report?.now ?? new Date());
  const selected = bulk ? ledgers.filter(l => !excluded.includes(l.id)) : single ? [single] : [];
  const scopes = selected.flatMap(l => l.scopes);
  const preview = sumUsage(scopes.map(s => s.usage), before);
  const pictureInfo = report?.pictures;
  const pictureSizeHidden =
    !!pictureInfo &&
    (!pictureInfo.available || (pictureInfo.hasOpaque && pictureInfo.bytes === pictureInfo.metadataBytes));
  const hasPictures = !!pictureInfo && (pictureInfo.count > 0 || pictureInfo.bytes > 0);
  const bytes = activity ? report?.activity ?? 0 : picturesMode ? pictureInfo?.bytes ?? 0 : preview.bytes;
  const canClear = picturesMode ? hasPictures : bytes > 0;
  const history = ledgers.reduce((n, l) => n + l.bytes, 0);
  const pending = pendingDrafts.reduce((n, d) => n + byteSize(d), 0);
  const parts = [
    ["Ledger history", history, "var(--bm-accent)"],
    ["Activity", report?.activity ?? 0, "var(--bm-positive)"],
    ["Pending changes and uploads", pending, "var(--bm-negative)"],
    ["Profile and group pictures", pictureInfo?.bytes ?? 0, "color-mix(in srgb, var(--bm-positive) 50%, var(--bm-negative))"],
    ["Other saved account data", report?.other ?? 0, "var(--bm-text-muted)"],
  ] as const;
  const total = parts.reduce((n, [, size]) => n + size, 0);
  const title = single?.name ?? (bulk ? "Clear older history" : activity ? "Activity" : picturesMode ? "Pictures" : "Manage storage");

  async function clear() {
    if (!canClear || busy) return;
    setBusy(true);
    try {
      await clearStorage(uid, activity ? { activity: bytes } : picturesMode ? { pictures: true } : { ledgers: scopes, before });
      setNotice(
        picturesMode && pictureSizeHidden
          ? "Cleared cached pictures from this device."
          : bytes
            ? "Cleared approximately " + formatSize(bytes) + " from this device."
            : "Cleared cached pictures from this device.",
      );
      overview();
      refresh(n => n + 1);
    } catch {
      setError(picturesMode ? "Couldn’t clear pictures. Try refreshing storage." : "Couldn’t clear history. Refresh storage and review your selection again.");
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  }

  return <div className="mx-auto max-w-2xl space-y-4 pb-6">
    <div className="space-y-4" inert={confirm}>
    {mode ? <button className="bm-back" onClick={overview}><ArrowLeft size={16} />Manage storage</button> :
      <Link className="bm-back" to="?section=device"><ArrowLeft size={16} />This device</Link>}
    <div className="flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-3">
        {single && <UserAvatar displayName={single.name} avatarUrl={ledgerAvatar(single)} />}
        <h1 className="text-2xl font-bold tracking-tight wrap-anywhere">{title}</h1>
      </div>
      <button className="bm-back px-3" aria-label="Refresh storage" disabled={busy}
        onClick={() => { overview(); setNotice(""); refresh(n => n + 1); }}><RefreshCw size={18} /></button>
    </div>
    {error && <p role="alert" className="text-[var(--bm-negative)]">{error}</p>}
    {notice && !mode && <p role="status" className="text-[var(--bm-positive)]">{notice}</p>}
    {!report && !error && <p role="status">Measuring saved data…</p>}
    {report && !mode && <>
      <section className={card}>
        <div className="flex items-center gap-2"><HardDrive size={20} />
          <strong className="text-2xl">{formatSize(total + (report.appFiles ?? 0))}</strong>
        </div>
        <p className={muted}>{report.appFiles === undefined ? "Your saved data only" : "Offline app files and your saved data"}</p>
        <div className={line + " mt-4 border-b border-[var(--bm-border)] pb-4"}>
          <div>
            <h2 className="font-semibold">Offline app files</h2>
            <p className={muted}>PWA code, styles and icons shared across accounts</p>
          </div>
          <span className="shrink-0 tabular-nums">{report.appFiles === undefined ? "Unavailable" : formatSize(report.appFiles)}</span>
        </div>
        <h2 className="mt-5 font-semibold">Your saved data · {formatSize(total)}</h2>
        <div aria-hidden className="my-3 flex h-2 overflow-hidden rounded-full bg-[var(--bm-border)]">
          {parts.map(([name, size, color]) => <span key={name} style={{ width: size / (total || 1) * 100 + "%", background: color }} />)}
        </div>
        {parts.map(([name, size, color]) => <div className={line} key={name}>
          <span className="flex items-center gap-2"><span className="size-2 shrink-0 rounded-full" style={{ background: color }} />{name}</span>
          <span className="shrink-0 tabular-nums">{name === "Profile and group pictures" && pictureSizeHidden ? (pictureInfo?.count ? "Size unavailable" : "Unavailable") : formatSize(size)}</span>
        </div>)}
        {pending > 0 && <Link className="bm-back underline" to="/app/home">View pending changes</Link>}
        <p className={muted + " mt-2"}>Sizes are rounded estimates. Cleanup keeps app files, drafts, uploads and balances.</p>
        {report.site !== undefined && <details className={muted + " mt-4 border-t border-[var(--bm-border)] pt-3"}>
          <summary className="cursor-pointer font-medium">Browser storage estimate</summary>
          <p className="mt-2">Your browser estimates {formatSize(report.site)} for the whole site. This can include database indexes, other accounts and browser overhead. It overlaps with the figures above.</p>
        </details>}
      </section>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">Ledgers</h2>
        {!!history && <button className="bm-back underline" onClick={() => open("bulk")}>Clear older history</button>}
      </div>
      {!history ? <p className={muted}>No ledger entries saved on this device.</p> :
        <div className="bm-directory divide-y divide-[var(--bm-border)]">
          {ledgers.map(l => <button key={l.id} onClick={() => open(l.id)}
            className="flex w-full items-center gap-3 p-4 text-left hover:bg-[var(--bm-surface-subtle)]">
            <UserAvatar displayName={l.name} avatarUrl={ledgerAvatar(l)} />
            <span className="min-w-0 flex-1"><strong className="block truncate">{l.name}</strong>
              <span className={muted}>{count(l.expenses + l.repayments)}</span></span>
            <span className="text-sm">{formatSize(l.bytes)}</span><ChevronRight size={16} />
          </button>)}
        </div>}
      {!!report.activity && <button className={card + " flex w-full items-center justify-between text-left"} onClick={() => open("activity")}>
        <span><strong>Manage Activity</strong><span className={"block " + muted}>Saved separately from ledgers</span></span><ChevronRight size={16} />
      </button>}
      {hasPictures && report.pictures && <button className={card + " flex w-full items-center justify-between text-left"} onClick={() => open("pictures")}>
        <span><strong>Manage pictures</strong><span className={"block " + muted}>
          {report.pictures.count > 0 ? report.pictures.count.toLocaleString() + (report.pictures.count === 1 ? " cached picture" : " cached pictures") : "Saved picture links"}
          {!pictureSizeHidden && report.pictures.bytes > 0 ? " · " + formatSize(report.pictures.bytes) : ""}
        </span></span><ChevronRight size={16} />
      </button>}
    </>}
    {report && mode && <>
      {single && <section className={card}>
        <strong className="text-2xl">{formatSize(single.bytes)}</strong>
        <p className={line}>Expenses <span>{single.expenses}</span></p>
        <p className={line}>Repayments <span>{single.repayments}</span></p>
        <p className={line}>Oldest saved entry <span>{new Date(single.usages.flatMap(u => Object.keys(u.days)).sort()[0]!).toLocaleDateString()}</span></p>
      </section>}
      {picturesMode && report.pictures && <section className={card}>
        <strong className="text-2xl">{!pictureSizeHidden && report.pictures.bytes > 0 ? formatSize(report.pictures.bytes) : "Size unavailable"}</strong>
        <p className={line}>Cached images <span>{report.pictures.count.toLocaleString()}</span></p>
        {report.pictures.hasOpaque && <p className={muted}>Your browser hides the byte size of cross-origin cached images, but clearing removes them too.</p>}
        <p className={muted + " mt-2"}>Clear all cached profile and group pictures on this device. Ledger history, Activity and balances are kept.</p>
      </section>}
      {activity ? <p className={card}>Clear all saved Activity on this device. Ledger history is kept.</p> :
        !picturesMode && <fieldset className={card}>
          <legend className="px-1 font-semibold">Remove local entries</legend>
          <RadioGroup aria-label="History to clear" value={String(days)} onValueChange={value => setDays(Number(value))}>
            {choices.map(d => <label key={d} className={line + " min-h-11 cursor-pointer"}>
              <Radio value={String(d)} />
              <span className="flex-1">{label(d)}</span>
              {formatSize(sumUsage(scopes.map(s => s.usage), cutoff(d, report.now)).bytes)}
            </label>)}
          </RadioGroup>
        </fieldset>}
      {bulk && <fieldset className={card}>
        <legend className="px-1 font-semibold">Choose ledgers</legend>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
          <Checkbox checked={!excluded.length} onCheckedChange={checked => exclude(checked ? [] : ledgers.map(l => l.id))} />
          Select all
        </label>
        {ledgers.map(l => <label className={line + " min-h-11 cursor-pointer"} key={l.id}>
          <Checkbox checked={!excluded.includes(l.id)}
            onCheckedChange={checked => exclude(checked ? excluded.filter(id => id !== l.id) : [...excluded, l.id])} />
          <UserAvatar displayName={l.name} avatarUrl={ledgerAvatar(l)} size="sm" />
          <span className="min-w-0 flex-1 truncate">{l.name}</span>{formatSize(sumUsage(l.usages, before).bytes)}
        </label>)}
      </fieldset>}
      <p className={muted}>{picturesMode ? "Cleared pictures won’t be available offline. Open the app online to reload them." : "Cleared entries won’t be available offline. Open " + (activity ? "Activity" : "the ledger") + " online to reload recent entries or load older ones on demand."}</p>
      <button disabled={!canClear || busy} className="bm-primary w-full justify-center disabled:opacity-50" onClick={() => setConfirm(true)}>
        {picturesMode && pictureSizeHidden && canClear ? "Clear cached pictures" : bytes ? "Clear approximately " + formatSize(bytes) : picturesMode && canClear ? "Clear cached pictures" : "Nothing to clear"}
      </button>
    </>}
    </div>
    <ConfirmDialog open={confirm} title={picturesMode && pictureSizeHidden ? "Clear cached pictures from this device?" : bytes ? "Clear " + formatSize(bytes) + " from this device?" : "Clear cached pictures from this device?"}
      description={(picturesMode ? "Remove all cached profile and group pictures from this device." : activity ? "Remove all saved Activity." :
        "Remove " + count(preview.expenses + preview.repayments) + (before ? " dated before " + new Date(before).toLocaleDateString() : "") +
        " from " + (single?.name ?? selected.length + (selected.length === 1 ? " selected ledger" : " selected ledgers")) + ".") +
        (picturesMode ? " Your online pictures, ledger records, balances, pending changes and other devices are unaffected." :
          " Your online records, balances, pending changes and other devices are unaffected.")}
      confirmLabel={picturesMode ? "Clear local pictures" : "Clear local history"} busy={busy} onCancel={() => setConfirm(false)} onConfirm={() => void clear()} />
  </div>;
}
