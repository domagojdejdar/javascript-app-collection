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

/** Trimmed and in lower case, or null if it cannot be an email address */
export function cleanEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 &&
    /^[^\s@<>"]+@[^\s@<>".]+(\.[^\s@<>".]+)+$/.test(email)
    ? email
    : null;
}
