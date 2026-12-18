import { setGlobalOptions } from "firebase-functions/v2";

// Evaluate before importing handlers, which capture options at registration.
setGlobalOptions({
  minInstances: 0,
  maxInstances: 3,
  region: "asia-south1",
  serviceAccount: process.env.BILLMATES_RUNTIME_ACCOUNT,
});
