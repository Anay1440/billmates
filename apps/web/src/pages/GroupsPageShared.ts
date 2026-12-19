import { type GroupMemberInput } from "@billmates/schemas";

export interface PendingMember {
  readonly key: string;
  readonly label: string;
  readonly sublabel: string;
  readonly payload: GroupMemberInput;
}
