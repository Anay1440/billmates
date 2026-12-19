import { getApp, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { getStorage } from "firebase-admin/storage";

const app = getApps().length > 0 ? getApp() : initializeApp();

export const db = getFirestore(app);
export const adminAuth = getAuth(app);
export const adminMessaging = getMessaging(app);
export const adminStorage = getStorage(app);

export function getReceiptBucket() {
  let configuredBucket: string | undefined;
  try {
    if (process.env.FIREBASE_CONFIG) {
      const parsed = JSON.parse(process.env.FIREBASE_CONFIG) as {
        storageBucket?: string;
      };
      configuredBucket = parsed.storageBucket;
    }
  } catch {
    configuredBucket = undefined;
  }
  const projectId =
    process.env.GCLOUD_PROJECT ||
    process.env.GOOGLE_CLOUD_PROJECT ||
    "demo-billmates";
  return adminStorage.bucket(configuredBucket || `${projectId}.appspot.com`);
}
