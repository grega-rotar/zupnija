"use server";
/** The server actions behind the signup forms on event and group pages (US-016). */
import type { FormResult } from "./public";
import { submitSignup } from "./signup";

export async function signUpForEvent(eventId: number, _prev: FormResult | null, fd: FormData): Promise<FormResult> {
  return submitSignup({ kind: "event", eventId }, fd);
}

export async function signUpForGroup(slug: string, _prev: FormResult | null, fd: FormData): Promise<FormResult> {
  return submitSignup({ kind: "group", slug }, fd);
}
