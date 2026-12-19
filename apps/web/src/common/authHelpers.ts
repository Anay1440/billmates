import { stripUndefinedDeep } from "@billmates/core";
import { httpsCallable } from "firebase/functions";
import { getServices } from "../firebase";

export async function callBackend<TInput, TResult>(
  name: string,
  input: TInput,
): Promise<TResult> {
  const { functions } = getServices();
  const call = httpsCallable<unknown, TResult>(functions, name);
  const response = await call(stripUndefinedDeep(input));
  return response.data;
}

export function formatFirebaseError(error: unknown): string {
  if (typeof error === "object" && error !== null) {
    const code =
      "code" in error && typeof error.code === "string" ? error.code : "";
    const message =
      "message" in error && typeof error.message === "string"
        ? error.message
        : "";
    switch (code) {
      case "auth/invalid-credential":
      case "auth/wrong-password":
      case "auth/user-not-found":
        return "Incorrect email or password.";
      case "auth/email-already-in-use":
        return "An account with that email already exists.";
      case "auth/weak-password":
        return "Use a password of at least 6 characters.";
      case "auth/invalid-email":
        return "Enter a valid email address.";
      case "auth/popup-closed-by-user":
        return "Google sign-in was cancelled.";
      case "auth/too-many-requests":
        return "Too many attempts. Wait a moment before trying again.";
      default:
        if (message) {
          return message.replace(/^Firebase:\s*/i, "");
        }
    }
  }
  return "Something went wrong. Please try again.";
}
