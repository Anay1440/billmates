import { onCall } from "firebase-functions/v2/https";
import { requireVerifiedUser } from "../common/auth";
import {
  executeCreateImportJob,
  executeGetImportJob,
  executePreviewImport,
  executeProcessImportJob,
} from "./migrationJobs";
import { executeExportAccountData } from "./migrationExport";
import { executeGetExchangeRates } from "./migrationRates";

export {
  executePreviewImport,
  executeCreateImportJob,
  executeProcessImportJob,
  executeGetImportJob,
  getLegacyImportActivity,
  undoImportJob,
} from "./migrationJobs";
export { executeExportAccountData } from "./migrationExport";
export { executeGetExchangeRates } from "./migrationRates";

export const previewImport = onCall({ invoker: "public" }, async (request) => {
  const actor = requireVerifiedUser(request);
  return executePreviewImport({
    actorUid: actor.uid,
    rawInput: request.data,
  });
});

export const createImportJob = onCall(
  { invoker: "public" },
  async (request) => {
    const actor = requireVerifiedUser(request);
    return executeCreateImportJob({
      actorUid: actor.uid,
      rawInput: request.data,
    });
  },
);

export const processImportJob = onCall(
  { invoker: "public" },
  async (request) => {
    const actor = requireVerifiedUser(request);
    return executeProcessImportJob({
      actorUid: actor.uid,
      rawInput: request.data,
    });
  },
);

export const getImportJob = onCall({ invoker: "public" }, async (request) => {
  const actor = requireVerifiedUser(request);
  return executeGetImportJob({
    actorUid: actor.uid,
    rawInput: request.data,
  });
});

export const exportAccountData = onCall(
  { invoker: "public" },
  async (request) => {
    const actor = requireVerifiedUser(request);
    return executeExportAccountData({
      actorUid: actor.uid,
      rawInput: request.data,
    });
  },
);

export const getExchangeRates = onCall(
  { invoker: "public" },
  async (request) => {
    const actor = requireVerifiedUser(request);
    return executeGetExchangeRates({
      actorUid: actor.uid,
      rawInput: request.data,
    });
  },
);
