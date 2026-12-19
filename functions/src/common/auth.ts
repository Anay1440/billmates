import { HttpsError, type CallableRequest } from "firebase-functions/v2/https";

interface ParseableSchema<T> {
  safeParse(raw: unknown):
    | { success: true; data: T }
    | {
        success: false;
        error: { issues: ReadonlyArray<{ readonly message?: string }> };
      };
}

export interface VerifiedActor {
  readonly uid: string;
  readonly email: string | null;
  readonly avatarUrl: string | null;
  readonly authTimeSeconds: number | null;
}

export function requireVerifiedUser(request: CallableRequest): VerifiedActor {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "Sign in to continue.");
  }
  if (request.auth.token.email_verified !== true) {
    throw new HttpsError(
      "permission-denied",
      "Verify your email address before continuing.",
    );
  }
  return {
    uid: request.auth.uid,
    email:
      typeof request.auth.token.email === "string"
        ? request.auth.token.email
        : null,
    avatarUrl:
      typeof request.auth.token.picture === "string"
        ? request.auth.token.picture
        : null,
    authTimeSeconds:
      typeof request.auth.token.auth_time === "number"
        ? request.auth.token.auth_time
        : null,
  };
}

export function assertAccountNotClosing(
  userData: Record<string, unknown> | undefined,
): void {
  if (userData?.accountStatus === "closing") {
    throw new HttpsError(
      "permission-denied",
      "This account is closing and can no longer modify data.",
    );
  }
}

export function parseInput<T>(schema: ParseableSchema<T>, raw: unknown): T {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const firstIssue = result.error.issues[0];
    throw new HttpsError(
      "invalid-argument",
      firstIssue?.message ?? "Invalid request input.",
    );
  }
  return result.data;
}
