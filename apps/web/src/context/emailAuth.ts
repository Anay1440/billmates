import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
} from "firebase/auth";
import { getServices } from "../firebase";

export const signInWithEmail = async (email: string, password: string) => {
  const { auth } = getServices();
  await signInWithEmailAndPassword(auth, email.trim(), password);
};

export const registerWithEmail = async (email: string, password: string) => {
  const { auth } = getServices();
  const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (!credential.user.emailVerified) {
    await sendEmailVerification(credential.user);
  }
};

export const resendVerification = async () => {
  const { auth } = getServices();
  const current = auth.currentUser;
  if (!current) {
    throw new Error("Sign in to resend verification.");
  }
  await sendEmailVerification(current);
};
