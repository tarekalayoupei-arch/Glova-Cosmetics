import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getStaffById, verifyStaff } from "@/lib/team";
import type { AdminRole } from "@/lib/team";

const name = "glova_admin";
const staffCookie = "glova_staff";
const duration = 24 * 60 * 60;
const clock = () => Math.floor(Date.now() / 1000);
const hash = (value: string) => createHash("sha256").update(value).digest();
const password = () => { const value = process.env.ADMIN_PASSWORD; return value && value.length >= 16 ? value : null; };
export type AdminActor = { id: string; name: string; email: string; role: AdminRole };

export function isAdminConfigured() { return password() !== null; }
function signature(payload: string, secret: string) { return createHmac("sha256", process.env.ADMIN_SESSION_SECRET || secret).update("glova-admin/v1:").update(hash(secret)).update(payload).digest("base64url"); }
const attributes = () => ({ httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/" });

function validPayload(value: string, secret: string) {
  const split = value.lastIndexOf(".");
  if (split < 1) return null;
  const payload = value.slice(0, split); const supplied = value.slice(split + 1);
  const expires = Number(payload.split(".", 1)[0]);
  if (!expires || expires <= clock() || expires > clock() + duration) return null;
  const expected = Buffer.from(signature(payload, secret)); const actual = Buffer.from(supplied);
  return actual.length === expected.length && timingSafeEqual(actual, expected) ? payload : null;
}

export async function getAdminActor(): Promise<AdminActor | null> {
  const secret = password(); if (!secret) return null;
  const jar = await cookies();
  const master = validPayload(jar.get(name)?.value ?? "", secret);
  if (master && /^\d{10}\.[\w-]{22}$/.test(master)) return { id: "master", name: "Super Admin", email: "", role: "super" };
  const staff = validPayload(jar.get(staffCookie)?.value ?? "", secret);
  if (!staff) return null;
  const id = staff.split(".").slice(2).join(".");
  const account = await getStaffById(id);
  return account?.active ? { id: account.id, name: account.name, email: account.email, role: account.role } : null;
}
export async function isAdmin() { return (await getAdminActor()) !== null; }

export async function openAdminSession(candidate: FormDataEntryValue | null) {
  const secret = password();
  if (!secret || typeof candidate !== "string" || candidate.length > 1024 || !timingSafeEqual(hash(candidate), hash(secret))) return false;
  const payload = `${clock() + duration}.${randomBytes(16).toString("base64url")}`;
  (await cookies()).set(name, `${payload}.${signature(payload, secret)}`, { ...attributes(), maxAge: duration });
  return true;
}
export async function openStaffSession(username: FormDataEntryValue | null, candidate: FormDataEntryValue | null) {
  const secret = password(); if (!secret || typeof username !== "string" || typeof candidate !== "string") return false;
  const account = await verifyStaff(username, candidate); if (!account) return false;
  const payload = `${clock() + duration}.${randomBytes(16).toString("base64url")}.${account.id}`;
  (await cookies()).set(staffCookie, `${payload}.${signature(payload, secret)}`, { ...attributes(), maxAge: duration });
  return true;
}
export async function closeAdminSession() {
  (await cookies()).set(name, "", { ...attributes(), maxAge: 0 });
  (await cookies()).set(staffCookie, "", { ...attributes(), maxAge: 0 });
}
