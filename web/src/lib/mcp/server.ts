/**
 * The MCP server an AI connector talks to, built per request for one actor
 * (lib/mcp/auth.ts). Read tools give the model what the editor shows this
 * person (the in-app assistant's context, lib/assistant/context.ts, plus
 * bulletins and website documents); write tools run engine actions
 * (lib/mcp/actions.ts), so permissions, approval, history and undo are the
 * same as on the screens. Owners also get the approval queue.
 */
import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db as defaultDb, schema, type Db } from "@/db";
import { approve, lastUndoable, listPending, reject, undo } from "@/lib/admin/engine";
import { ForbiddenError, UserError } from "@/lib/admin/errors";
import { can, type Actor } from "@/lib/admin/sections";
import { buildContext } from "@/lib/assistant/context";
import { dataGuide } from "@/lib/assistant/prompt";
import { getBulletin } from "@/lib/bulletin/service";
import { CONTENT_TYPES, isContentType, titleOf, TYPES, type ContentType, type Doc } from "@/lib/content/fields";
import { actionsFor, runAction } from "./actions";
import { listFields, meetingOverview, withDefaults } from "./meeting";

const INSTRUCTIONS = [
  "Urejanje spletne strani Župnije Pirniče (Slovenian Catholic parish). You act as the signed-in editor, with exactly their access.",
  "Talk to the user in Slovenian (vikanje) unless they write in another language.",
  "Before any change, read the current data (get_overview, get_bulletin, list_content / get_content) and take every id from there; never guess ids.",
  "Call list_actions to see what this person may change and the exact payload shape, then perform_action.",
  "Before a destructive or public change (cancelling a Mass, removing an intention, deleting or hiding anything, publishing a bulletin, inviting or removing people, approving or rejecting), tell the user exactly what will change and wait for their explicit confirmation.",
  "Changes by helpers may wait for the priest's approval (status pending); say so. Every applied change is in Zgodovina and can be undone with undo_last.",
  "The parish is called »Župnija Pirniče« only; never extend the name with Šmarna gora (the mountain it lies under) or anything else, in any text you write.",
  "A monthly bulletin goes live (public and e-mailed to monthly subscribers) at 06:00 on the last Sunday of the month before it, e.g. January 2027 on Sunday 27 December 2026; bulletin.publish with now: true or bulletin.setGoLive publishes it at once (»Objavi takoj«). The weekly e-mail goes out on Sundays at 12:00 by itself.",
  "Cerkev sv. Tomaža (sv-tomaz) takes no Mass intentions: never add or import one there, and tell the user so; its Masses still happen and show.",
  "Birma is public only while »Birma letos« is on (settings.birma; get_overview meeting.birmaThisYear).",
].join("\n");

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };
const ok = (data: unknown): ToolResult => ({ content: [{ type: "text", text: typeof data === "string" ? data : JSON.stringify(data, jsonValue, 2) }] });
const fail = (message: string): ToolResult => ({ content: [{ type: "text", text: message }], isError: true });

/** Field definitions hold RegExps and functions: show patterns as text, drop functions. */
function jsonValue(_key: string, v: unknown) {
  if (v instanceof RegExp) return v.source;
  if (typeof v === "function") return undefined;
  return v;
}

/** Engine errors as tool errors the model can read and pass on. */
async function guarded(fn: () => Promise<ToolResult>): Promise<ToolResult> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ForbiddenError) return fail("Tega ne morete: ni v vašem dostopu. (Forbidden.)");
    if (e instanceof UserError) return fail(e.message);
    throw e;
  }
}

/** Content types this person may edit (owner types only for the owner). */
export function contentTypesFor(actor: Actor): ContentType[] {
  return CONTENT_TYPES.filter((t) => (TYPES[t].area === "owner" ? actor.isOwner : can(actor, TYPES[t].area)));
}

const READ = { readOnlyHint: true, destructiveHint: false, openWorldHint: false } as const;
const WRITE = { readOnlyHint: false, destructiveHint: true, openWorldHint: false } as const;

export function createMcpServer(actor: Actor, dbx: Db = defaultDb): McpServer {
  const server = new McpServer({ name: "zupnija-pirnice", title: "Župnija Pirniče — urejanje", version: "1.0.0" }, { instructions: INSTRUCTIONS });

  // ── Reads ───────────────────────────────────────────────────────────────
  server.registerTool(
    "get_overview",
    {
      title: "Pregled",
      description:
        "Everything this person sees in the editor, as JSON: today and this/next week, their access (me), Masses with intentions (this week and the next 8), Verouk lessons, events (with season and signups), bulletins (with goLiveAt), changes waiting for approval, recent history and (owner) people with access. `meeting`: birmaThisYear, the next bulletin's goLiveAt, newsletter subscribers {monthly, weekly, both}, open signups per event and group with counts, the pastoral year and its PDF, today's saint and thought (or null), the churches with acceptsIntentions. Read this first; ids for actions come from here. (`allowed` is the in-app assistant's list; use list_actions instead.)",
      annotations: READ,
    },
    () =>
      guarded(async () => {
        const ctx = await buildContext(actor, dbx);
        return ok({ guide: dataGuide(ctx), data: ctx, meeting: await meetingOverview(actor, dbx) });
      }),
  );

  server.registerTool(
    "get_bulletin",
    {
      title: "Oznanila",
      description:
        "One bulletin (oznanila) by id (ids in get_overview bulletins): status, notices and, for a draft, the draft read from the upload with its flags (each flag's question and options) that bulletin.publish needs resolutions for.",
      inputSchema: { id: z.number().int().describe("Bulletin id from get_overview bulletins") },
      annotations: READ,
    },
    ({ id }) =>
      guarded(async () => {
        if (!can(actor, "oznanila")) throw new ForbiddenError();
        const b = await getBulletin(id);
        if (!b) return fail("Teh oznanil ni.");
        return ok(b);
      }),
  );

  server.registerTool(
    "list_content",
    {
      title: "Vsebina strani",
      description:
        "Website documents. Without type: the content types this person may edit, with their labels and how many documents each has. With type: that type's documents (id, title, published).",
      inputSchema: { type: z.string().optional().describe("A content type, e.g. article, announcement, page, church, person, parishGroup, settings") },
      annotations: READ,
    },
    ({ type }) =>
      guarded(async () => {
        const types = contentTypesFor(actor);
        const c = schema.content;
        if (!type) {
          const rows = types.length ? await dbx.select({ type: c.type }).from(c).where(inArray(c.type, types)) : [];
          return ok(
            types.map((t) => ({ type: t, label: TYPES[t].plural, singleton: !!TYPES[t].singleton, orderable: !!TYPES[t].orderable, count: rows.filter((r) => r.type === t).length })),
          );
        }
        if (!isContentType(type)) return fail(`Neznana vrsta vsebine »${type}«.`);
        if (!types.includes(type)) throw new ForbiddenError();
        const def = TYPES[type];
        const rows = await dbx.select().from(c).where(eq(c.type, type)).orderBy(asc(c.sort));
        return ok(
          await Promise.all(
            rows.map(async (r) => ({ id: r.id, title: titleOf(def, r.data as Doc), published: r.published, updatedAt: r.updatedAt, ...listFields(type, await withDefaults(type, r.data, dbx)) })),
          ),
        );
      }),
  );

  server.registerTool(
    "get_content",
    {
      title: "Dokument",
      description:
        "One website document by id (or a singleton by its type, e.g. settings, homePage): its data as stored (Sanity JSON) and the field definitions of its type (names, kinds, required, limits). content.save takes data in this same shape.",
      inputSchema: { id: z.string().describe("Document id from list_content") },
      annotations: READ,
    },
    ({ id }) =>
      guarded(async () => {
        const [row] = await dbx.select().from(schema.content).where(eq(schema.content.id, id));
        if (!row || !isContentType(row.type)) return fail("Tega dokumenta ni.");
        if (!contentTypesFor(actor).includes(row.type)) throw new ForbiddenError();
        const def = TYPES[row.type];
        return ok({ id: row.id, type: row.type, published: row.published, data: await withDefaults(row.type, row.data, dbx), fields: def.fields });
      }),
  );

  // ── Changes ─────────────────────────────────────────────────────────────
  server.registerTool(
    "list_actions",
    {
      title: "Možne spremembe",
      description:
        "The changes this person may make: each action's name, what it does, whether it waits for the priest's approval, and the JSON Schema of its payload for perform_action.",
      annotations: READ,
    },
    () => guarded(async () => ok(actionsFor(actor))),
  );

  server.registerTool(
    "perform_action",
    {
      title: "Naredi spremembo",
      description:
        "Make one change in the editor: name from list_actions, payload matching its schema, ids from the read tools. It is checked, saved and recorded exactly as on the screens: applied (published, can be undone with undo_last) or pending (waits for the priest). IMPORTANT: before anything destructive or public (cancel, remove, delete, hide, publish, invite, revoke) describe the change to the user and get their explicit confirmation first.",
      inputSchema: {
        name: z.string().describe("Action name, e.g. intention.add"),
        payload: z.record(z.string(), z.unknown()).describe("The action's payload (see list_actions)"),
      },
      annotations: WRITE,
    },
    ({ name, payload }) =>
      guarded(async () => {
        const r = await runAction(actor, name, payload, dbx);
        return r.ok ? ok(r) : fail(r.error);
      }),
  );

  server.registerTool(
    "undo_last",
    {
      title: "Razveljavi",
      description:
        "Undo this person's most recent change that is not undone yet, or the change with historyId (from get_overview history). Refused when the data has changed since. Confirm with the user first.",
      inputSchema: { historyId: z.number().int().optional().describe("A history id; default: the latest own change") },
      annotations: WRITE,
    },
    ({ historyId }) =>
      guarded(async () => {
        const target = historyId ?? (await lastUndoable(actor, dbx))?.id;
        if (!target) return fail("Ni spremembe, ki bi jo lahko razveljavili.");
        const [h] = await dbx.select({ label: schema.history.label }).from(schema.history).where(eq(schema.history.id, target));
        const r = await undo(actor, target, dbx);
        return ok({ ok: true, undone: h?.label ?? target, historyId: r.historyId, message: `Razveljavljeno: ${h?.label ?? target}` });
      }),
  );

  if (actor.isOwner) {
    server.registerTool(
      "list_pending",
      {
        title: "Čaka na potrditev",
        description: "Helpers' changes waiting for the priest's approval: id, section, what it does (label), the action and payload, who and when.",
        annotations: READ,
      },
      () =>
        guarded(async () => {
          const pending = await listPending(dbx);
          const ids = [...new Set(pending.map((p) => p.createdBy))];
          const users = ids.length ? await dbx.select({ id: schema.user.id, name: schema.user.name }).from(schema.user).where(inArray(schema.user.id, ids)) : [];
          const name = new Map(users.map((u) => [u.id, u.name]));
          return ok(
            pending.map((p) => ({ changeRequestId: p.id, section: p.section, label: p.label, action: p.action, payload: p.payload, by: name.get(p.createdBy) ?? p.createdBy, at: p.createdAt })),
          );
        }),
    );

    server.registerTool(
      "approve_change",
      {
        title: "Potrdi",
        description: "Approve one waiting change (changeRequestId from list_pending): it is applied and published. Confirm with the user first.",
        inputSchema: { changeRequestId: z.number().int() },
        annotations: WRITE,
      },
      ({ changeRequestId }) =>
        guarded(async () => {
          const r = await approve(actor, changeRequestId, dbx);
          return ok({ ok: true, status: "applied", historyId: r.historyId, message: "Potrjeno in objavljeno." });
        }),
    );

    server.registerTool(
      "reject_change",
      {
        title: "Zavrni",
        description: "Reject one waiting change (changeRequestId from list_pending): nothing is published. Confirm with the user first.",
        inputSchema: { changeRequestId: z.number().int() },
        annotations: WRITE,
      },
      ({ changeRequestId }) =>
        guarded(async () => {
          await reject(actor, changeRequestId, dbx);
          return ok({ ok: true, status: "rejected", message: "Zavrnjeno." });
        }),
    );
  }

  return server;
}
