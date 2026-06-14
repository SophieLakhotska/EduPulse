export type GlobalRole = 'STUDENT' | 'TEACHER';

export interface User {
  id: string;
  email: string;
  fullName: string;
  globalRole: GlobalRole;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}
