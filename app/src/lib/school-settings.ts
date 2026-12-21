import type { Prisma } from "@prisma/client";

export const languages = [
  ["en", "English"], ["en-GB", "English (United Kingdom)"], ["es", "Spanish"],
  ["fr", "French"], ["de", "German"], ["zh-CN", "Chinese (Simplified)"],
] as const;
export const maxLogoBytes = 200 * 1024;

export function jsonObject(value: Prisma.JsonValue | undefined): Prisma.JsonObject {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

export function profileOf(settings: Prisma.JsonValue): Prisma.JsonObject {
  return jsonObject(jsonObject(settings).schoolProfile);
}

export function themeOf(settings: Prisma.JsonValue): "classic" | "purple" {
  return jsonObject(settings).theme === "purple" ? "purple" : "classic";
}

export function profileString(profile: Prisma.JsonObject, key: string, fallback = ""): string {
  return typeof profile[key] === "string" ? profile[key] : fallback;
}

export function logoDataUrl(bytes: Uint8Array): string {
  if (bytes.length > maxLogoBytes) throw new Error("Each logo must be 200 KB or smaller.");
  const b = Buffer.from(bytes);
  let mime = "";
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) mime = "image/png";
  else if (b.length >= 3 && b[0] === 255 && b[1] === 216 && b[2] === 255) mime = "image/jpeg";
  else if (b.length >= 6 && ["GIF87a", "GIF89a"].includes(b.subarray(0, 6).toString("ascii"))) mime = "image/gif";
  else throw new Error("Logos must be PNG, JPEG or GIF images.");
  return `data:${mime};base64,${b.toString("base64")}`;
}
