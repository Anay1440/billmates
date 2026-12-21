import { currencyCodeSchema } from "@billmates/schemas";
import { auditGroup, auditStandalone } from "./common/auditGroup";

const [, , mode, first, second, third] = process.argv;
const currency = mode === "pair" ? third : second;
if (!process.env.GCLOUD_PROJECT || !first || first.includes("/") ||
    (mode !== "group" && mode !== "pair") || (mode === "pair" && (!second || second === first)) ||
    (currency && !currencyCodeSchema.safeParse(currency).success)) {
  throw new Error("Set GCLOUD_PROJECT and supply group ID [currency] or pair ID1 ID2 [currency]");
}
const audit = mode === "group" ? auditGroup(first, true, currency) : auditStandalone(first, second!, currency);
audit.then(report => {
  console.log(JSON.stringify(report));
  if (report.status !== "ok") process.exitCode = 1;
}).catch(() => {
  console.error("Audit incomplete. Check project, group, access and snapshot limits.");
  process.exitCode = 2;
});
