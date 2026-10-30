import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { DomainError } from "@lotus/domain";

export const sha256 = (value: string | Uint8Array) =>
  createHash("sha256").update(value).digest("hex");

export function hashPassword(password: unknown): string {
  if (typeof password !== "string" || password.length < 12 || password.length > 200)
    throw new DomainError("WEAK_PASSWORD", "Use a password with at least 12 characters.");
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

export function passwordMatches(password: unknown, stored: string): boolean {
  const [salt = "", key = ""] = stored.split(":");
  return (
    typeof password === "string" &&
    password.length <= 200 &&
    timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(key, "hex"))
  );
}

export function normalizeEmail(value: unknown): string {
  if (typeof value !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) || value.length > 180)
    throw new DomainError("INVALID_EMAIL", "Enter a valid email.");
  return value.trim().toLowerCase();
}

/** Free text from a request body: coerced to a string, defaulted when empty, and capped. */
export const boundedText = (value: unknown, max: number, fallback: string) =>
  String(value || fallback).slice(0, max);
