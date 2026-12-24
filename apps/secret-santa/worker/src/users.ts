export interface User {
  id: string;
  email: string;
  isAdmin: boolean;
}

export interface UserRow {
  id: string;
  email: string;
  is_admin: number;
}

export const toUser = (row: UserRow): User => ({
  id: row.id,
  email: row.email,
  isAdmin: row.is_admin === 1,
});

/** What the browser may know about the signed-in user */
export const publicUser = ({ email, isAdmin }: User) => ({ email, isAdmin });
