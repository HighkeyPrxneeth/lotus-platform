// The class name helper every component uses to combine Tailwind classes.
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Joins class names and lets later Tailwind utilities override earlier ones. clsx drops false,
 * null and undefined entries (so `cond && "class"` works); tailwind-merge then removes earlier
 * classes that a later one conflicts with, so cn("px-2", "px-4") gives "px-4".
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
