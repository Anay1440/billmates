import { notifyLedgerCreate } from "../common/localLedgerWrites";
import {
  deleteSettlementResultSchema,
  expenseCommandResultSchema,
  groupMemberSchema,
  groupSummarySchema,
  recordSettlementResultSchema,
  undoOperationResultSchema,
  type AddGroupMemberInput,
  type AddGroupMembersInput,
  type CreateExpenseInput,
  type CreateGroupInput,
  type CreateGroupResult,
  type DeleteExpenseInput,
  type DeleteSettlementInput,
  type DeleteSettlementResult,
  type DiscoverProfileResult,
  type EditExpenseInput,
  type EditSettlementInput,
  type ExpenseCommandResult,
  type GroupActionInput,
  type GroupMember,
  type GroupSummary,
  type RecordSettlementInput,
  type RecordSettlementResult,
  type RemoveGroupMemberInput,
  type UndoOperationInput,
  type UndoOperationResult,
  type UpdateGroupInput,
} from "@billmates/schemas";
import { callBackend } from "../common/authHelpers";
export const discoverProfile = (query: string) =>
  callBackend<{ query: string }, DiscoverProfileResult>("discoverProfile", {
    query,
  });
export const createGroup = (input: CreateGroupInput) =>
  callBackend<CreateGroupInput, CreateGroupResult>("createGroup", input);
export const updateGroup = async (input: UpdateGroupInput) => {
  const data = await callBackend<UpdateGroupInput, GroupSummary>("updateGroup", input);
  return groupSummarySchema.parse(data);
};
export const addGroupMember = async (input: AddGroupMemberInput) => {
  const data = await callBackend<AddGroupMemberInput, { group: GroupSummary; member: GroupMember }>(
    "addGroupMember",
    input,
  );
  return {
    group: groupSummarySchema.parse(data.group),
    member: groupMemberSchema.parse(data.member),
  };
};
export const addGroupMembers = async (input: AddGroupMembersInput) => {
  const data = await callBackend<
    AddGroupMembersInput,
    { group: GroupSummary; members: GroupMember[] }
  >("addGroupMembers", input);
  return {
    group: groupSummarySchema.parse(data.group),
    members: data.members.map((member) => groupMemberSchema.parse(member)),
  };
};
export const removeGroupMember = async (input: RemoveGroupMemberInput) => {
  const data = await callBackend<RemoveGroupMemberInput, { group: GroupSummary; member: GroupMember }>(
    "removeGroupMember",
    input,
  );
  return {
    group: groupSummarySchema.parse(data.group),
    member: groupMemberSchema.parse(data.member),
  };
};
export const leaveGroup = async (input: GroupActionInput) => {
  const data = await callBackend<GroupActionInput, { group: GroupSummary; member: GroupMember }>(
    "leaveGroup",
    input,
  );
  return {
    group: groupSummarySchema.parse(data.group),
    member: groupMemberSchema.parse(data.member),
  };
};
export const deleteGroup = (input: GroupActionInput) =>
  callBackend<GroupActionInput, GroupActionInput>("deleteGroup", input);
export const dismissFormerGroup = (input: GroupActionInput) =>
  callBackend<GroupActionInput, { groupId: string; purgeScheduled: boolean }>(
    "dismissFormerGroup",
    input,
  );
export const archiveGroup = async (input: GroupActionInput) => {
  const data = await callBackend<GroupActionInput, GroupSummary>("archiveGroup", input);
  return groupSummarySchema.parse(data);
};
export const unarchiveGroup = async (input: GroupActionInput) => {
  const data = await callBackend<GroupActionInput, GroupSummary>("unarchiveGroup", input);
  return groupSummarySchema.parse(data);
};
export const createExpense = async (input: CreateExpenseInput) => {
  const data = await callBackend<CreateExpenseInput, ExpenseCommandResult>("createExpense", input);
  const result = expenseCommandResultSchema.parse(data);
  if (!result.replayed) notifyLedgerCreate(result.expense);
  return result;
};
export const editExpense = async (input: EditExpenseInput) => {
  const data = await callBackend<EditExpenseInput, ExpenseCommandResult>("editExpense", input);
  return expenseCommandResultSchema.parse(data);
};
export const deleteExpense = async (input: DeleteExpenseInput) => {
  const data = await callBackend<DeleteExpenseInput, ExpenseCommandResult>("deleteExpense", input);
  return expenseCommandResultSchema.parse(data);
};
export const recordSettlement = async (input: RecordSettlementInput) => {
  const data = await callBackend<RecordSettlementInput, RecordSettlementResult>("recordSettlement", input);
  const result = recordSettlementResultSchema.parse(data);
  if (!result.replayed) notifyLedgerCreate(result.settlement);
  return result;
};
export const editSettlement = async (input: EditSettlementInput) => {
  const data = await callBackend<EditSettlementInput, RecordSettlementResult>("editSettlement", input);
  return recordSettlementResultSchema.parse(data);
};
export const deleteSettlement = async (input: DeleteSettlementInput) => {
  const data = await callBackend<DeleteSettlementInput, DeleteSettlementResult>("deleteSettlement", input);
  return deleteSettlementResultSchema.parse(data);
};
export const undoOperation = async (input: UndoOperationInput) => {
  const data = await callBackend<UndoOperationInput, UndoOperationResult>("undoOperation", input);
  return undoOperationResultSchema.parse(data);
};
