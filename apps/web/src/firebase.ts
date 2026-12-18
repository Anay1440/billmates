/// <reference types="vite/client" />
import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator } from "firebase/firestore";
import { getFunctions, connectFunctionsEmulator } from "firebase/functions";
import { getStorage, connectStorageEmulator } from "firebase/storage";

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
  const functions = getFunctions(app, "us-central1");
  if (local) {
    connectAuthEmulator(auth, "http://127.0.0.1:9099", {
      disableWarnings: true,
    });
    connectFirestoreEmulator(db, "127.0.0.1", 8080);
    connectStorageEmulator(storage, "127.0.0.1", 9199);
    connectFunctionsEmulator(functions, "127.0.0.1", 5001);
  }
  return { auth, db, storage, functions };
}
let services: ReturnType<typeof initializeServices> | undefined;
export const getServices = () => (services ??= initializeServices());
