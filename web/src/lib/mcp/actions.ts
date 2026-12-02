/**
 * The engine's actions as an AI connector sees them (list_actions) and runs
 * them (perform_action). Everything goes through the same code the screens
 * use: perform() checks the section, validates with the action's zod schema,
 * queues a helper's change for approval and records history (undo). A few
 * actions have an entry point that does a little more after the commit, and
 * those are called instead, exactly like the pages do:
 *
 *   person.invite     invitePerson   also e-mails the invitation
 *   bulletin.publish  publishBulletin marks a helper's bulletin "pending"
 *
 * Every registered action needs a description here (mcp.test.ts checks).
 */
import "server-only";
import { z } from "zod";
import { db as defaultDb, type Db } from "@/db";
import { getAction, listActions, perform, type PerformResult } from "@/lib/admin/engine";
import { ForbiddenError, UserError } from "@/lib/admin/errors";
import { can, needsApproval, type Actor, type Area } from "@/lib/admin/sections";
import { publishBulletin } from "@/lib/bulletin/service";
import { CONTENT_TYPES, TYPES } from "@/lib/content/fields";
import { invitePerson, type PersonInvitePayload } from "@/lib/ljudje/actions";

/** What each action does, for the model. Ids always come from the read tools. */
export const ACTION_DESCRIPTIONS: Record<string, string> = {
  "intention.add":
    "Add a Mass intention (mašni namen) to one Mass. massId from get_overview masses; text = the name in the nominative (»Jože Novak«); kind: deceased (za pokojne, †), thanksgiving (zahvala) or other. requestId only when it answers a visitor's request.",
  "intentions.import":
    "Bulk import from the parish's Koledar workbook: for each listed Mass, its intentions become EXACTLY the given list (missing ones are removed). Prefer intention.add / intention.remove for single changes; use this only when the user gives a full list per Mass, and show them what will be removed first.",
  "intention.remove":"Remove one intention from a Mass. intentionId from get_overview masses[].intentions[].",
  "mass.cancel":
    "Cancel one Mass. reason is shown on the website. When the Mass has intentions, intentionHandling is required: \"next\" moves them to the next Mass, \"keep\" leaves them on the cancelled Mass. Ask the user which.",
  "mass.setTime":
    "Move ONE Mass to another time on the same day in the same church (e.g. only today 19:00 instead of 18:30). The regular weekly schedule is not changed, intentions stay with the Mass, and the website shows the new time. time = HH:MM. Use this, not mass.cancel + an event, when the user wants a Mass at a different hour.",
  "mass.restore": "Put a cancelled Mass back on the schedule (moved intentions stay where they were moved).",
  "church.acceptsIntentions":
    "Whether a church takes Mass intentions (slug from get_overview churches, accepts true/false). Cerkev sv. Tomaža (sv-tomaz) takes none: the request form doesn't offer it, intention.add refuses its Masses, and no intention there is ever shown; its Masses still show.",
  "intentionRequest.decline": "Decline a visitor's request for a Mass intention (Prošnje); note is an optional reason for the record.",
  "lesson.cancel": "Cancel one Verouk lesson of one group on one date (groupId and date from get_overview lessons); message goes to parents.",
  "lesson.restore": "Put a cancelled Verouk lesson back on the schedule.",
  "catechesisGroup.update":
    "Change a Verouk group's name, weekday (0 = Sunday … 6 = Saturday), time HH:MM or room (place), e.g. the 9th grade meets in »Pevska soba v župnišču«. groupId from get_overview lessons; send only the fields that change.",
  "enrolment.setOpen": "Open or close online enrolment for Verouk on the website.",
  "event.save":
    "Create a parish event (no id) or replace an existing one (id from get_overview events). Editing replaces every field, so send the full event: title, date YYYY-MM-DD, time HH:MM, place, description, onFrontPage, season (\"advent\" | \"oratorij\" puts it in that seasonal calendar on /koledar; omit for none). Signups are set separately with event.signup.",
  "calendar.setPdf":
    "Attach the printed annual calendar (PDF) to a pastoral year so /koledar shows »Prenesi letni koledar (PDF)«, or take it off (fileId null). year = \"2026-27\" (1 September to 31 August; get_overview koledar.year). fileId = the media id of a PDF already uploaded in the editor (file-<sha1>-pdf, e.g. from a parishDocument in get_content); uploading is not possible over MCP.",
  "event.signup":
    "Open or close online signups for an event (eventId from get_overview events): open true/false, deadline = last day to sign up (YYYY-MM-DD) or null for until the event. The event page then shows a signup form (name, e-mail, phone, number of people, message); signups are mailed to the parish and counted in get_overview signups.",
  "group.signup":
    "Open or close online signups for a group (id = parishGroup document id from list_content): open true/false. The group page then shows a signup form; signups are mailed to the parish.",
  "event.delete": "Delete an event (owner only, cannot be queued for approval).",
  "bulletin.publish":
    "Publish a bulletin (oznanila) whose draft was read in the editor. Every flagged intention or event needs a resolution: resolutions = { <item id>: <chosen option or corrected value> }. Read the draft with get_bulletin first. A whole month goes live (public + e-mailed) at 06:00 on the last Sunday of the month before; now: true publishes it at once (»Objavi takoj«). A week goes live at once.",
  "bulletin.setGoLive":
    "Set when a published bulletin becomes public and is e-mailed to monthly subscribers. A month goes live by default at 06:00 Europe/Ljubljana on the last Sunday of the month before it (get_overview bulletins[].goLiveAt). at = ISO date-time with offset, e.g. 2026-12-27T06:00:00+01:00; at null or omitted = »Objavi takoj« (now: public and mailed at once, mailed only once ever).",
  "settings.birma":
    "Switch »Birma letos« on (on: true) in a year with birma, off otherwise (default off). While off, nothing about birma is public (the Birma tab, birma events, birma search hits, the birma Verouk group); the content stays in the editor. get_overview birmaThisYear shows the current value.",
  "settings.readingHints": "Replace the instructions the bulletin reader follows (owner only). Plain Slovenian text; empty = no hints.",
  "person.invite": "Invite a new helper by e-mail (owner only). sections: mase, oznanila, dogodki, verouk, vsebina, zupnija. requiresApproval true = the priest approves their changes. Sends the invitation e-mail.",
  "person.update": "Change a helper's access (owner only): the complete new list of sections and whether the priest approves their changes.",
  "person.revoke": "Take a helper's access away (owner only); signs them out everywhere.",
  "group.category":
    "Set a group's kind (category): otroci (children's groups, listed under »Za otroke« on /zupnija), mladi, odrasli, sveti (councils and committees: ŽPS, ŽGS …, listed under »Sveti in odbori«) or drugo. id = the parishGroup document id from list_content.",
  "person.visibility":
    "Which of a person's contacts are public on the website (they decide): photo, email, phone, each true (public) or false (hidden); send only the ones that change. Name and role are always public. id = the person document id from list_content type person.",
  "content.save":
    "Create or replace a website document (pages, news, announcements, churches, people, groups, settings …). type is one of the content types; data is the whole document as Sanity JSON in the shape get_content shows (fields with _type/_key as stored). Saving replaces the document, so start from get_content and change only what is asked. Without id a new document is created (singletons use the type as id).",
  "content.delete": "Delete a website document (owner only). Refused while another document references it.",
  "content.reorder": "Set the order of an orderable content type: ids = every document of that type in the new order.",
  "content.publish": "Show a website document on the site (published: true) or hide it (false).",
};

/** Actions only the owner may run, whatever the area says (their apply refuses anyone else). */
const OWNER_ONLY = new Set(["event.delete", "content.delete", "settings.readingHints"]);

/** Areas a content.* action can touch: the areas of the content types. */
const CONTENT_AREAS = [...new Set(CONTENT_TYPES.map((t) => (TYPES[t].area === "owner" ? "ljudje" : TYPES[t].area)))] as Area[];

/** May this person run the action at all (for some payload)? The engine checks again per payload. */
export function mayRun(actor: Actor, name: string): boolean {
  if (OWNER_ONLY.has(name) && !actor.isOwner) return false;
  const def = getAction(name);
  if (typeof def.area === "function") return name.startsWith("content.") ? CONTENT_AREAS.some((a) => can(actor, a)) : actor.isOwner;
  return can(actor, def.area);
}

export type ActionInfo = {
  name: string;
  description: string;
  /** true = a change by this person waits for the priest's approval. */
  needsApproval: boolean;
  /** JSON Schema of the payload. */
  payloadSchema: unknown;
};

/** Test-only actions registered by other test files are left out. */
const listed = (name: string) => !name.startsWith("test.");

/** The actions this person may run, with what they do and the payload's JSON Schema. */
export function actionsFor(actor: Actor): ActionInfo[] {
  return listActions()
    .filter((name) => listed(name) && mayRun(actor, name))
    .map((name) => {
      const def = getAction(name);
      return {
        name,
        description: ACTION_DESCRIPTIONS[name] ?? name,
        needsApproval: def.approvable && needsApproval(actor),
        payloadSchema: z.toJSONSchema(def.schema, { io: "input", unrepresentable: "any" }),
      };
    });
}

export type ActionOutcome =
  | { ok: true; status: "applied"; historyId: number; message: string; result?: unknown }
  | { ok: true; status: "pending"; changeRequestId: number; message: string }
  | { ok: false; error: string; forbidden?: true };

/** Run one action as this person, through the engine. Errors come back as readable text, never thrown. */
export async function runAction(actor: Actor, name: string, payload: unknown, dbx: Db = defaultDb): Promise<ActionOutcome> {
  if (!listed(name) || !listActions().includes(name)) {
    return { ok: false, error: `Neznano dejanje »${name}«. Seznam dejanj vrne list_actions. (Unknown action.)` };
  }
  if (!mayRun(actor, name)) return { ok: false, forbidden: true, error: "Tega ne morete spreminjati: ni v vašem dostopu. (Forbidden.)" };
  try {
    let r: PerformResult;
    if (name === "person.invite") {
      const out = await invitePerson(actor, payload as PersonInvitePayload, dbx);
      r = out;
      if (out.status === "applied" && !out.mailed)
        return { ok: true, status: "applied", historyId: out.historyId, message: "Oseba je dodana, povabila pa ni bilo mogoče poslati po e-pošti.", result: out.result };
    } else if (name === "bulletin.publish") {
      r = await publishBulletin(actor, payload as Parameters<typeof publishBulletin>[1]);
    } else {
      r = await perform(actor, name, payload, dbx);
    }
    if (r.status === "pending") {
      return { ok: true, status: "pending", changeRequestId: r.changeRequestId, message: "Sprememba čaka na potrditev župnika. (Waiting for the priest's approval.)" };
    }
    return { ok: true, status: "applied", historyId: r.historyId, message: "Shranjeno in objavljeno. Razveljavite z undo_last. (Applied.)", result: r.result ?? undefined };
  } catch (e) {
    if (e instanceof ForbiddenError) return { ok: false, forbidden: true, error: "Tega ne morete spreminjati: ni v vašem dostopu. (Forbidden.)" };
    if (e instanceof UserError) return { ok: false, error: e.message };
    throw e;
  }
}
