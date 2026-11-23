import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

const name = "glova_admin";
const duration = 24 * 60 * 60;
const clock = () => Math.floor(Date.now() / 1000);
const hash = (value: string) => createHash("sha256").update(value).digest();
const password = () => {
  const value = process.env.ADMIN_PASSWORD;
  return value && value.length >= 16 ? value : null;
};

export function isAdminConfigured() {
  return password() !== null;
}

function signature(payload: string, secret: string) {
  return createHmac("sha256", process.env.ADMIN_SESSION_SECRET || secret)
    .update("glova-admin/v1:")
    .update(hash(secret))
    .update(payload)
    .digest("base64url");
}

const attributes = () => ({ httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/" });

export async function isAdmin() {
  const secret = password();
  if (!secret) return false;
  const value = (await cookies()).get(name)?.value ?? "";
  const parsed = /^(\d{10}\.[\w-]{22})\.([\w-]{43})$/.exec(value);
  if (!parsed) return false;
  const [, payload, supplied] = parsed;
  const expires = Number(payload.split(".", 1)[0]);
  if (expires <= clock() || expires > clock() + duration) return false;
  return timingSafeEqual(Buffer.from(supplied), Buffer.from(signature(payload, secret)));
}

export async function openAdminSession(candidate: FormDataEntryValue | null) {
  const secret = password();
  if (!secret || typeof candidate !== "string" || candidate.length > 1024 || !timingSafeEqual(hash(candidate), hash(secret))) return false;
  const payload = `${clock() + duration}.${randomBytes(16).toString("base64url")}`;
  (await cookies()).set(name, `${payload}.${signature(payload, secret)}`, { ...attributes(), maxAge: duration });
  return true;
}

export async function closeAdminSession() {
  (await cookies()).set(name, "", { ...attributes(), maxAge: 0 });
}
