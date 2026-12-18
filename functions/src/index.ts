import { setGlobalOptions } from "firebase-functions/v2";
setGlobalOptions({ minInstances: 0, maxInstances: 3, region: "us-central1" });
export { health } from "./api/health";
