import {
  createAttachmentUploadResultSchema,
  createScheduleResultSchema,
  expenseCommentSchema,
  recurringExpenseSchema,
  type AddCommentInput,
  type CreateAttachmentUploadInput,
  type CreateAttachmentUploadResult,
  type CreateScheduleInput,
  type CreateScheduleResult,
  type DeleteAttachmentInput,
  type ExpenseCommentRecord,
  type RecurringExpenseRecord,
  type RegisterPushDeviceInput,
  type ScheduleActionInput,
  type UnregisterPushDeviceInput,
  type UpdateScheduleInput,
} from "@billmates/schemas";
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
} from "firebase/auth";
import { getServices } from "../firebase";
import { callBackend } from "../common/authHelpers";
export const createSchedule = async (input: CreateScheduleInput) => {
  const data = await callBackend<CreateScheduleInput, CreateScheduleResult>("createSchedule", input);
  return createScheduleResultSchema.parse(data);
};
export const updateSchedule = async (input: UpdateScheduleInput) => {
  const data = await callBackend<UpdateScheduleInput, RecurringExpenseRecord>("updateSchedule", input);
  return recurringExpenseSchema.parse(data);
};
export const pauseSchedule = async (input: ScheduleActionInput) => {
  const data = await callBackend<ScheduleActionInput, RecurringExpenseRecord>("pauseSchedule", input);
  return recurringExpenseSchema.parse(data);
};
export const resumeSchedule = async (input: ScheduleActionInput) => {
  const data = await callBackend<ScheduleActionInput, RecurringExpenseRecord>("resumeSchedule", input);
  return recurringExpenseSchema.parse(data);
};
export const endSchedule = async (input: ScheduleActionInput) => {
  const data = await callBackend<ScheduleActionInput, RecurringExpenseRecord>("endSchedule", input);
  return recurringExpenseSchema.parse(data);
};
export const deleteSchedule = (input: ScheduleActionInput) =>
  callBackend<ScheduleActionInput, { deleted: true; scheduleId: string }>("deleteSchedule", input);
export const addComment = async (input: AddCommentInput) => {
  const data = await callBackend<AddCommentInput, ExpenseCommentRecord>("addComment", input);
  return expenseCommentSchema.parse(data);
};
export const createAttachmentUpload = async (input: CreateAttachmentUploadInput) => {
  const data = await callBackend<CreateAttachmentUploadInput, CreateAttachmentUploadResult>(
    "createAttachmentUpload",
    input,
  );
  return createAttachmentUploadResultSchema.parse(data);
};
export const deleteAttachment = (input: DeleteAttachmentInput) =>
  callBackend<DeleteAttachmentInput, { deleted: true; attachmentId: string }>("deleteAttachment", input);
export const registerPushDevice = (input: RegisterPushDeviceInput) =>
  callBackend<RegisterPushDeviceInput, { registered: boolean; pushOptIn: boolean }>(
    "registerPushDevice",
    input,
  );
export const unregisterPushDevice = (input: UnregisterPushDeviceInput) =>
  callBackend<UnregisterPushDeviceInput, { unregistered: boolean }>("unregisterPushDevice", input);
export const reauthenticateForDeletion = async (password?: string) => {
  const { auth } = getServices();
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in to continue.");
  if (password && user.email) {
    const cred = EmailAuthProvider.credential(user.email, password);
    await reauthenticateWithCredential(user, cred);
  } else {
    const provider = new GoogleAuthProvider();
    await reauthenticateWithPopup(user, provider);
  }
  await user.getIdToken(true);
};
