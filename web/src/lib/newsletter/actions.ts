"use server";
/** The subscribe form's server action (components/newsletter/SubscribeForm.tsx). */
import type { FormResult } from "@/lib/forms/public";
import { listsLabel } from "./content";
import { submitSubscribe } from "./form";
import { setLists } from "./service";

export async function subscribeAction(_: FormResult | null, fd: FormData): Promise<FormResult> {
  return submitSubscribe(fd);
}

/** The settings page's form (/obvestila/nastavitve): keep or turn off each list; none = unsubscribed. */
export async function saveListsAction(_: FormResult | null, fd: FormData): Promise<FormResult> {
  const token = String(fd.get("token") ?? "");
  const lists = { monthly: fd.get("monthly") === "on", weekly: fd.get("weekly") === "on" };
  const r = await setLists(token, lists);
  if (r === "invalid") return { ok: false, message: "Povezava ni veljavna.", fieldErrors: {} };
  if (r === "unsubscribed") return { ok: true, message: "Odjavljeni ste. Ničesar vam ne bomo več pošiljali." };
  return { ok: true, message: `Shranjeno. Prejemali boste: ${listsLabel(lists)}.` };
}
