export type GroupRole = 'STUDENT' | 'ADMIN' | 'OWNER';

// Content language of the group. Chosen at creation, immutable afterwards;
// drives the language of all group-bound AI content.
export type GroupLanguage = 'EN' | 'UK';

export interface GroupSummary {
  id: string;
  name: string;
  description: string | null;
  language: GroupLanguage;
  myRole: GroupRole;
  memberCount: number;
  createdAt: string;
}

export interface GroupDetails {
  id: string;
  name: string;
  description: string | null;
  language: GroupLanguage;
  isArchived: boolean;
  owner: { id: string; fullName: string; email: string };
  myRole: GroupRole;
  studentCode: string | null;
  teacherCode: string | null;
  createdAt: string;
}

export interface GroupMember {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  roleInGroup: GroupRole;
  joinedAt: string;
}
