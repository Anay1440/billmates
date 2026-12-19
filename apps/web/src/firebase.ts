/// <reference types="vite/client" />
import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator } from "firebase/firestore";
import { getFunctions, connectFunctionsEmulator } from "firebase/functions";
import { getStorage, connectStorageEmulator } from "firebase/storage";
import { emulatorHost } from "./common/emulatorHost";

// Load lazily on routes that need Firebase. Local builds never use live credentials.
function initializeServices() {
  const local =
    import.meta.env.MODE !== "production" ||
    !import.meta.env.VITE_FIREBASE_CONFIG;
  const projectId = "demo-billmates";
  const app = initializeApp(
    local
      ? {
          apiKey: "demo-key",
          projectId,
          authDomain: projectId + ".firebaseapp.com",
          storageBucket: projectId + ".appspot.com",
          appId: "demo-app",
        }
      : JSON.parse(import.meta.env.VITE_FIREBASE_CONFIG),
  );
  const auth = getAuth(app);
  const db = getFirestore(app);
  const storage = getStorage(app);
  const functions = getFunctions(app, "asia-south1");
  if (local) {
    const host = emulatorHost(window.location.hostname);
    connectAuthEmulator(auth, `http://${host}:9099`, {
      disableWarnings: true,
    });
    connectFirestoreEmulator(db, host, 8080);
    connectStorageEmulator(storage, host, 9199);
    connectFunctionsEmulator(functions, host, 5001);
  }
  return { auth, db, storage, functions };
}
let services: ReturnType<typeof initializeServices> | undefined;
export const getServices = () => (services ??= initializeServices());
