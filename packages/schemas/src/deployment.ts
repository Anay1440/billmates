import { z } from "zod";

const projectId = z
  .string()
  .regex(/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/)
  .refine((id) => !id.startsWith("demo-"));
const field = z.string().trim().min(1);

const settings = z.object({
  PROJECT_ID: projectId,
  BILLMATES_RUNTIME_ACCOUNT: z.email(),
  web: z.strictObject({
    projectId,
    appId: field,
    apiKey: field,
    authDomain: field,
    storageBucket: field,
    messagingSenderId: field,
    measurementId: field.optional(),
    databaseURL: field.optional(),
  }),
});

export function validateDeployment(env: NodeJS.ProcessEnv) {
  const vapidKey = env.VITE_FIREBASE_VAPID_KEY?.trim();
  // Uncompressed P-256 public key, encoded as unpadded base64url.
  if (vapidKey && !/^B[A-P][A-Za-z0-9_-]{85}$/.test(vapidKey)) {
    throw new Error("Expected VITE_FIREBASE_VAPID_KEY to be a public Firebase Web Push certificate key.");
  }
  let web: unknown;
  try {
    web = JSON.parse(env.VITE_FIREBASE_CONFIG ?? "");
  } catch {
    throw new Error(
      "Expected VITE_FIREBASE_CONFIG to contain public Firebase web JSON.",
    );
  }
  const result = settings.safeParse({ ...env, web });
  if (!result.success)
    throw new Error(
      "Check project ID, runtime email and public Firebase web fields.",
    );
  const {
    PROJECT_ID: id,
    BILLMATES_RUNTIME_ACCOUNT: runtime,
    web: config,
  } = result.data;
  if (
    id !== config.projectId ||
    !runtime.endsWith("@" + id + ".iam.gserviceaccount.com") ||
    ![id + ".appspot.com", id + ".firebasestorage.app"].includes(
      config.storageBucket,
    ) ||
    !config.appId.startsWith("1:" + config.messagingSenderId + ":web:")
  ) {
    throw new Error(
      "The project, runtime identity, default bucket and web app must match.",
    );
  }
  return id;
}

export function primaryHostingOrigin(targets: unknown, project: string) {
  const site = z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])?$/);
  const mapping = z
    .object({
      [project]: z.object({ hosting: z.object({ primary: z.tuple([site]) }) }),
    })
    .safeParse(targets);
  const id = mapping.success && mapping.data[project]?.hosting.primary[0];
  if (!id)
    throw new Error("Map exactly one Hosting site to primary in .firebaserc.");
  return "https://" + id + ".web.app";
}
