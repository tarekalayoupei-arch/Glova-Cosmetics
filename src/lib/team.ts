import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { settings } from "@/db/schema";

/**
 * Staff roles. `guest` is a clean interactive preview: every screen opens and behaves normally, while all
 * database writes are sandboxed server-side (see actions.ts) and internal cost/margin/customer figures are
 * presented with neutral sample values.
 */
export type AdminRole = "super" | "warehouse" | "b2b" | "guest";

export const ROLE_LABELS: Record<AdminRole, string> = {
  super: "Super Admin",
  warehouse: "Warehouse / Fulfillment",
  b2b: "B2B Sales",
  guest: "Guest",
};

export const isGuestRole = (role: AdminRole | null | undefined): boolean => role === "guest";
export type StaffAccount = { id: string; name: string; email: string; role: AdminRole; active: boolean; createdAt: string; salt: string; passwordHash: string };
export type StaffView = Omit<StaffAccount, "salt" | "passwordHash">;
const TEAM_ROW = 32;
const hash = (password: string, salt: string) => scryptSync(password, salt, 32).toString("hex");

async function readTeam(): Promise<StaffAccount[]> {
  try { const [row] = await db.select({ data: settings.data }).from(settings).where(eq(settings.id, TEAM_ROW)); const value = row ? JSON.parse(row.data) : []; return Array.isArray(value) ? value : []; } catch { return []; }
}
async function writeTeam(accounts: StaffAccount[]) { const data = JSON.stringify(accounts); await db.insert(settings).values({ id: TEAM_ROW, data }).onConflictDoUpdate({ target: settings.id, set: { data } }); }
const safe = ({ salt: _salt, passwordHash: _hash, ...account }: StaffAccount): StaffView => account;

export async function listStaff(): Promise<StaffView[]> { return (await readTeam()).map(safe); }
export async function getStaffById(id: string) { return (await readTeam()).find((account) => account.id === id); }
export async function saveStaffAccount(input: { name: string; email: string; password: string; role: AdminRole }) {
  const accounts = await readTeam();
  if (accounts.some((account) => account.email.toLowerCase() === input.email.toLowerCase())) throw new Error("A staff account with this email already exists.");
  const salt = randomBytes(16).toString("hex");
  accounts.push({ id: randomUUID(), name: input.name, email: input.email.toLowerCase(), role: input.role, active: true, createdAt: new Date().toISOString(), salt, passwordHash: hash(input.password, salt) });
  await writeTeam(accounts);
}
export async function setStaffActive(id: string, active: boolean) { const accounts = await readTeam(); const account = accounts.find((item) => item.id === id); if (account) { account.active = active; await writeTeam(accounts); } }
export async function removeStaffAccount(id: string) { await writeTeam((await readTeam()).filter((account) => account.id !== id)); }
export async function verifyStaff(email: string, password: string) {
  const account = (await readTeam()).find((item) => item.email === email.trim().toLowerCase() && item.active);
  if (!account || !password) return null;
  const candidate = Buffer.from(hash(password, account.salt), "hex");
  const expected = Buffer.from(account.passwordHash, "hex");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected) ? account : null;
}
export function canAccess(role: AdminRole, tab: string) {
  if (role === "super" || role === "guest") return true;
  if (role === "warehouse") return tab === "orders" || tab === "products";
  return tab === "crm" || tab === "subscribers" || tab === "products" || tab === "reviews";
}
