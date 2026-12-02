/**
 * Postgres schema for the parish editor (admin.<domain>) and the public data
 * it publishes. Spec: specs/features/editor/admin-editor.md.
 *
 * Auth tables follow Better Auth's expected shape (user/session/account/
 * verification); parish-specific user fields live on `user` as extra columns.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  serial,
  text,
  time,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true });
const created = () => ts("created_at").notNull().defaultNow();
const updated = () => ts("updated_at").notNull().defaultNow();

// ── Auth (Better Auth) ──────────────────────────────────────────────────────
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: created(),
  updatedAt: updated(),
  // parish fields
  title: text("title").notNull().default("Sodelavec"), // "Župnik", "Tajnica", …
  short: text("short").notNull().default(""), // avatar initials, "BJ"
  isOwner: boolean("is_owner").notNull().default(false),
  requiresApproval: boolean("requires_approval").notNull().default(true),
  bigText: boolean("big_text").notNull().default(false),
  invitedAt: ts("invited_at"),
  disabledAt: ts("disabled_at"),
  lastSeenAt: ts("last_seen_at"),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: ts("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: created(),
  updatedAt: updated(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: ts("access_token_expires_at"),
  refreshTokenExpiresAt: ts("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: created(),
  updatedAt: updated(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: created(),
  updatedAt: updated(),
});

// ── OAuth for AI connectors (@better-auth/oauth-provider, see lib/auth.ts) ──
// The plugin's own models, field for field (model names are the keys passed to
// the drizzle adapter). Tokens and codes are stored hashed. A user's tokens
// are deleted with their sessions when access is taken away.
export const oauthClient = pgTable("oauth_client", {
  id: text("id").primaryKey(),
  clientId: text("client_id").notNull().unique(),
  clientSecret: text("client_secret"),
  clientDiscoveryId: text("client_discovery_id"),
  disabled: boolean("disabled").default(false),
  skipConsent: boolean("skip_consent"),
  enableEndSession: boolean("enable_end_session"),
  subjectType: text("subject_type"),
  scopes: text("scopes").array(),
  clientCredentialsScopes: text("client_credentials_scopes").array(),
  userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
  createdAt: ts("created_at"),
  updatedAt: ts("updated_at"),
  name: text("name"),
  uri: text("uri"),
  icon: text("icon"),
  contacts: text("contacts").array(),
  tos: text("tos"),
  policy: text("policy"),
  softwareId: text("software_id"),
  softwareVersion: text("software_version"),
  softwareStatement: text("software_statement"),
  redirectUris: text("redirect_uris").array().notNull(),
  postLogoutRedirectUris: text("post_logout_redirect_uris").array(),
  backchannelLogoutUri: text("backchannel_logout_uri"),
  backchannelLogoutSessionRequired: boolean("backchannel_logout_session_required"),
  tokenEndpointAuthMethod: text("token_endpoint_auth_method"),
  applicationType: text("application_type"),
  jwks: text("jwks"),
  jwksUri: text("jwks_uri"),
  grantTypes: text("grant_types").array(),
  responseTypes: text("response_types").array(),
  requirePKCE: boolean("require_pkce"),
  dpopBoundAccessTokens: boolean("dpop_bound_access_tokens").default(false),
  referenceId: text("reference_id"),
  metadata: jsonb("metadata"),
});

export const oauthResource = pgTable("oauth_resource", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull().unique(),
  name: text("name").notNull(),
  accessTokenTtl: integer("access_token_ttl"),
  refreshTokenTtl: integer("refresh_token_ttl"),
  signingAlgorithm: text("signing_algorithm"),
  signingKeyId: text("signing_key_id"),
  allowedScopes: text("allowed_scopes").array(),
  customClaims: jsonb("custom_claims"),
  dpopBoundAccessTokensRequired: boolean("dpop_bound_access_tokens_required").default(false),
  disabled: boolean("disabled").default(false),
  createdAt: ts("created_at"),
  updatedAt: ts("updated_at"),
  policyVersion: integer("policy_version").default(1),
  metadata: jsonb("metadata"),
});

export const oauthClientResource = pgTable(
  "oauth_client_resource",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    resourceId: text("resource_id")
      .notNull()
      .references(() => oauthResource.identifier, { onDelete: "cascade" }),
    metadata: jsonb("metadata"),
    createdAt: ts("created_at"),
  },
  (t) => [index("oauth_client_resource_client_idx").on(t.clientId), index("oauth_client_resource_resource_idx").on(t.resourceId)],
);

export const oauthRefreshToken = pgTable(
  "oauth_refresh_token",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull().unique(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    sessionId: text("session_id").references(() => session.id, { onDelete: "set null" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    authorizationCodeId: text("authorization_code_id"),
    resources: text("resources").array(),
    requestedUserInfoClaims: text("requested_user_info_claims").array(),
    expiresAt: ts("expires_at"),
    createdAt: ts("created_at"),
    revoked: ts("revoked"),
    rotatedAt: ts("rotated_at"),
    rotationReplayResponse: text("rotation_replay_response"),
    rotationReplayExpiresAt: ts("rotation_replay_expires_at"),
    authTime: ts("auth_time"),
    confirmation: jsonb("confirmation"),
    scopes: text("scopes").array().notNull(),
  },
  (t) => [
    index("oauth_refresh_token_client_idx").on(t.clientId),
    index("oauth_refresh_token_session_idx").on(t.sessionId),
    index("oauth_refresh_token_user_idx").on(t.userId),
    index("oauth_refresh_token_code_idx").on(t.authorizationCodeId),
  ],
);

export const oauthAccessToken = pgTable(
  "oauth_access_token",
  {
    id: text("id").primaryKey(),
    token: text("token").unique(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    sessionId: text("session_id").references(() => session.id, { onDelete: "set null" }),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    authorizationCodeId: text("authorization_code_id"),
    resources: text("resources").array(),
    requestedUserInfoClaims: text("requested_user_info_claims").array(),
    refreshId: text("refresh_id").references(() => oauthRefreshToken.id, { onDelete: "cascade" }),
    expiresAt: ts("expires_at"),
    createdAt: ts("created_at"),
    revoked: ts("revoked"),
    confirmation: jsonb("confirmation"),
    scopes: text("scopes").array().notNull(),
  },
  (t) => [
    index("oauth_access_token_client_idx").on(t.clientId),
    index("oauth_access_token_session_idx").on(t.sessionId),
    index("oauth_access_token_user_idx").on(t.userId),
    index("oauth_access_token_code_idx").on(t.authorizationCodeId),
    index("oauth_access_token_refresh_idx").on(t.refreshId),
  ],
);

export const oauthConsent = pgTable(
  "oauth_consent",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    resources: text("resources").array(),
    requestedUserInfoClaims: text("requested_user_info_claims").array(),
    scopes: text("scopes").array().notNull(),
    createdAt: ts("created_at"),
    updatedAt: ts("updated_at"),
  },
  (t) => [index("oauth_consent_client_idx").on(t.clientId), index("oauth_consent_user_idx").on(t.userId)],
);

/** Used private_key_jwt assertion ids (replay protection); unused by public MCP clients. */
export const oauthClientAssertion = pgTable("oauth_client_assertion", {
  id: text("id").primaryKey(),
  expiresAt: ts("expires_at").notNull(),
});

// ── Access ──────────────────────────────────────────────────────────────────
export const sectionEnum = pgEnum("section", ["mase", "oznanila", "dogodki", "verouk", "vsebina", "zupnija"]);

export const userSections = pgTable(
  "user_sections",
  {
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    section: sectionEnum("section").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.section] })],
);

// ── Churches and Masses ─────────────────────────────────────────────────────
export const churches = pgTable("churches", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  shortName: text("short_name").notNull(),
  position: integer("position").notNull().default(0),
  /**
   * The church takes Mass intentions (US-014). Off for Cerkev sv. Tomaža: no
   * requests for it, and no intention at it is ever public. Its Masses still show.
   */
  acceptsIntentions: boolean("accepts_intentions").notNull().default(true),
});

export const massTypeEnum = pgEnum("mass_type", ["regular", "sunday", "family", "children", "youth", "evening"]);

/** Regular weekly schedule. weekdays: 0 = Sunday … 6 = Saturday. */
export const massScheduleEntries = pgTable("mass_schedule_entries", {
  id: serial("id").primaryKey(),
  weekdays: integer("weekdays").array().notNull(),
  time: time("time").notNull(),
  churchId: integer("church_id").notNull().references(() => churches.id),
  type: massTypeEnum("type").notNull().default("regular"),
  note: text("note"),
  validFrom: date("valid_from"),
  validUntil: date("valid_until"),
});

/** A day where the regular schedule does not apply (feasts, priest away …). */
export const massDayOverrides = pgTable("mass_day_overrides", {
  date: date("date").primaryKey(),
  replacesSchedule: boolean("replaces_schedule").notNull().default(true),
  label: text("label"),
});

export const massStatusEnum = pgEnum("mass_status", ["scheduled", "cancelled"]);

export const masses = pgTable(
  "masses",
  {
    id: serial("id").primaryKey(),
    date: date("date").notNull(),
    time: time("time").notNull(),
    churchId: integer("church_id").notNull().references(() => churches.id),
    type: massTypeEnum("type").notNull().default("regular"),
    status: massStatusEnum("status").notNull().default("scheduled"),
    cancelReason: text("cancel_reason"),
    note: text("note"),
    /** "schedule" rows may be regenerated while never edited; "manual" never. */
    source: text("source").notNull().default("schedule"),
    /** The schedule time this Mass was moved from (mass.setTime), so the generator doesn't recreate that slot. */
    movedFromTime: time("moved_from_time"),
    editedAt: ts("edited_at"),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [uniqueIndex("masses_date_time_church").on(t.date, t.time, t.churchId), index("masses_date").on(t.date)],
);

export const intentionKindEnum = pgEnum("intention_kind", ["deceased", "thanksgiving", "other"]);

export const intentions = pgTable(
  "intentions",
  {
    id: serial("id").primaryKey(),
    massId: integer("mass_id").notNull().references(() => masses.id, { onDelete: "cascade" }),
    kind: intentionKindEnum("kind").notNull().default("deceased"),
    text: text("text").notNull(),
    position: integer("position").notNull().default(0),
    movedFromMassId: integer("moved_from_mass_id").references(() => masses.id, { onDelete: "set null" }),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [index("intentions_mass").on(t.massId)],
);

// ── Events ──────────────────────────────────────────────────────────────────
export const events = pgTable(
  "events",
  {
    id: serial("id").primaryKey(),
    title: text("title").notNull(),
    date: date("date").notNull(),
    time: time("time").notNull(),
    place: text("place").notNull(),
    description: text("description").notNull().default(""),
    onFrontPage: boolean("on_front_page").notNull().default(false),
    /** The seasonal calendar it belongs to on /koledar (US-010): "advent" | "oratorij"; null = none. */
    season: text("season"),
    /** Online signups on the event's page (US-016), until `signupDeadline` (inclusive) when set. */
    signupOpen: boolean("signup_open").notNull().default(false),
    signupDeadline: date("signup_deadline"),
    /** The Sanity slug of an imported event, so old /dogodki/<slug> links still resolve. */
    legacySlug: text("legacy_slug").unique(),
    /** The bulletin this event was read from (publish creates it). */
    sourceBulletinId: integer("source_bulletin_id").references(() => bulletins.id, { onDelete: "set null" }),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [index("events_date").on(t.date)],
);

// ── Verouk ──────────────────────────────────────────────────────────────────
export const catechesisGroups = pgTable("catechesis_groups", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(), // "4.–6. razred"
  weekday: integer("weekday").notNull(), // 0 = Sunday
  time: time("time").notNull(),
  place: text("place").notNull(),
  kids: integer("kids").notNull().default(0),
  position: integer("position").notNull().default(0),
});

export const catechesisCancellations = pgTable(
  "catechesis_cancellations",
  {
    id: serial("id").primaryKey(),
    groupId: integer("group_id").notNull().references(() => catechesisGroups.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    message: text("message").notNull().default(""),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [uniqueIndex("catechesis_cancellation_group_date").on(t.groupId, t.date)],
);

// ── Uploads and bulletins ───────────────────────────────────────────────────
export const uploads = pgTable("uploads", {
  id: serial("id").primaryKey(),
  filename: text("filename").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  path: text("path").notNull(), // relative to UPLOAD_DIR
  sha256: text("sha256").notNull(),
  uploadedBy: text("uploaded_by").references(() => user.id, { onDelete: "set null" }),
  createdAt: created(),
});

export const bulletinStatusEnum = pgEnum("bulletin_status", [
  "reading",
  "draft",
  "unreadable",
  "ai_busy",
  "pending",
  "published",
]);

export const bulletins = pgTable("bulletins", {
  id: serial("id").primaryKey(),
  /** First and last day the bulletin covers (a month: 2026-10-01 … 2026-10-31). */
  periodStart: date("period_start").notNull().unique(),
  periodEnd: date("period_end").notNull(),
  /** "Oktober 2026". */
  title: text("title").notNull(),
  /** "Leto XLII, številka 10". */
  issue: text("issue"),
  /** { title, text } of the feature article. */
  article: jsonb("article").$type<{ title: string; text: string }>(),
  /** { title, text } of the month's prayer intention. */
  prayerIntention: jsonb("prayer_intention").$type<{ title: string; text: string }>(),
  status: bulletinStatusEnum("status").notNull(),
  uploadId: integer("upload_id").references(() => uploads.id, { onDelete: "set null" }),
  /** BulletinDraft (src/lib/bulletin/types.ts) while reading/draft/pending. */
  draft: jsonb("draft"),
  error: text("error"),
  publishedAt: ts("published_at"),
  publishedBy: text("published_by").references(() => user.id, { onDelete: "set null" }),
  /** When the newsletter was queued for this bulletin: set once, so a re-publish never mails again. */
  mailedAt: ts("mailed_at"),
  /**
   * When the bulletin becomes public (PRD US-002): a month at 06:00 on the last
   * Sunday of the month before, anything else on publish; "Objavi takoj" = the
   * publish time. null = published before go-live existed (public). The
   * scheduler queues the newsletter once it has passed (`mailed_at`).
   */
  goLiveAt: ts("go_live_at"),
  createdAt: created(),
  updatedAt: updated(),
});

export const bulletinNotices = pgTable("bulletin_notices", {
  id: serial("id").primaryKey(),
  bulletinId: integer("bulletin_id").notNull().references(() => bulletins.id, { onDelete: "cascade" }),
  position: integer("position").notNull().default(0),
  text: text("text").notNull(),
});

/** The liturgical day of a date, written by publishing a bulletin (overwrites its period). */
export const calendarDays = pgTable("calendar_days", {
  date: date("date").primaryKey(),
  /** The liturgical day or saint. */
  title: text("title").notNull(),
  sundayName: text("sunday_name"),
  gospel: text("gospel"),
  tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
  bulletinId: integer("bulletin_id").references(() => bulletins.id, { onDelete: "set null" }),
});

/**
 * Small parish-editable settings, e.g. "bulletin.readingHints" (the priest's
 * hints for reading the bulletin, src/lib/bulletin/hints.ts).
 */
export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: updated(),
  updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
});

// ── Website content (formerly Sanity) ───────────────────────────────────────
/**
 * Every website document as its Sanity JSON (tasks/contract-content.md):
 * `data` holds the whole document incl. `_id` and `_type`, minus `_rev`,
 * `_createdAt` and `_updatedAt`. Imported documents keep their Sanity id, new
 * ones get a uuid; singletons use their type as id ("settings", "homePage",
 * "catechesisPage"). The public data layer reads it (src/lib/content/read.ts).
 */
export const content = pgTable(
  "content",
  {
    id: text("id").primaryKey(),
    type: text("type").notNull(),
    /** data.slug.current, for types that have one. */
    slug: text("slug"),
    data: jsonb("data").notNull().$type<Record<string, unknown>>(),
    published: boolean("published").notNull().default(true),
    sort: integer("sort").notNull().default(0),
    createdBy: text("created_by"),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    index("content_type_sort").on(t.type, t.sort),
    uniqueIndex("content_type_slug").on(t.type, t.slug).where(sql`${t.slug} is not null`),
  ],
);

/**
 * Images and files the website uses, under UPLOAD_DIR. Ids keep Sanity's
 * asset id format ("image-<sha1>-<w>x<h>-<ext>", "file-<sha1>-<ext>"), so
 * @sanity/image-url builds /media URLs for them (src/app/media/**).
 */
export const media = pgTable("media", {
  id: text("id").primaryKey(),
  kind: text("kind").notNull().$type<"image" | "file">(),
  /** Relative to UPLOAD_DIR, e.g. "media/ab/<id>.jpg". */
  path: text("path").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  width: integer("width"),
  height: integer("height"),
  /** Tiny base64 placeholder (data URL) for images. */
  lqip: text("lqip"),
  /** The original file name. */
  filename: text("filename"),
  sha256: text("sha256").notNull(),
  createdBy: text("created_by"),
  createdAt: created(),
});

// ── Change requests and history ─────────────────────────────────────────────
export const changeStatusEnum = pgEnum("change_status", ["pending", "approved", "rejected"]);

/** A helper's change waiting for the owner. `action` names an engine action. */
export const changeRequests = pgTable(
  "change_requests",
  {
    id: serial("id").primaryKey(),
    section: sectionEnum("section").notNull(),
    action: text("action").notNull(),
    payload: jsonb("payload").notNull(),
    label: text("label").notNull(),
    status: changeStatusEnum("status").notNull().default("pending"),
    createdBy: text("created_by").notNull().references(() => user.id, { onDelete: "cascade" }),
    decidedBy: text("decided_by").references(() => user.id, { onDelete: "set null" }),
    decidedAt: ts("decided_at"),
    error: text("error"),
    createdAt: created(),
  },
  (t) => [index("change_requests_status").on(t.status)],
);

/** One row per applied change. `changes` is RowChange[] (src/lib/admin/engine.ts). */
export const history = pgTable(
  "history",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    section: text("section").notNull(), // a Section or "ljudje"
    action: text("action").notNull(),
    label: text("label").notNull(),
    note: text("note"),
    changes: jsonb("changes").notNull(),
    undoneAt: ts("undone_at"),
    createdAt: ts("created_at").notNull().default(sql`now()`),
  },
  (t) => [index("history_created").on(t.createdAt)],
);

// ── Newsletter and outgoing mail (PRD US-005, tasks/contract-complete.md) ───
export const subscriberStatusEnum = pgEnum("subscriber_status", ["pending", "active", "unsubscribed"]);

/** People who get each published bulletin by e-mail (double opt-in). */
export const newsletterSubscribers = pgTable("newsletter_subscribers", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(), // lower-cased
  status: subscriberStatusEnum("status").notNull().default("pending"),
  token: text("token").notNull().unique(), // unsubscribe link (every newsletter mail)
  /** The confirmation link's single-use token; null once used (ZUP-19). */
  confirmToken: text("confirm_token").unique(),
  /** When the last confirmation mail went out: the link is valid 48 h from it, a new one at most every 10 min. */
  confirmSentAt: ts("confirm_sent_at"),
  consentAt: ts("consent_at").notNull(),
  confirmedAt: ts("confirmed_at"),
  unsubscribedAt: ts("unsubscribed_at"),
  /** Wants the monthly bulletin (US-006); every address from before the choice is monthly. */
  wantsMonthly: boolean("wants_monthly").notNull().default(true),
  /** Wants the weekly mail every Sunday (US-007). */
  wantsWeekly: boolean("wants_weekly").notNull().default(false),
  createdAt: created(),
});

export const outboxStatusEnum = pgEnum("outbox_status", ["queued", "sent", "failed"]);

/** Bulk mail waiting for the throttled sender (/api/cron/outbox). One-off mails go out directly. */
export const outbox = pgTable(
  "outbox",
  {
    id: serial("id").primaryKey(),
    kind: text("kind").notNull(), // "newsletter"
    ref: text("ref"), // e.g. "bulletin:12"
    to: text("to").notNull(),
    subject: text("subject").notNull(),
    text: text("text").notNull(),
    html: text("html"),
    headers: jsonb("headers").notNull().default({}),
    status: outboxStatusEnum("status").notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    sendAfter: ts("send_after").notNull().defaultNow(),
    sentAt: ts("sent_at"),
    error: text("error"),
    createdAt: created(),
  },
  (t) => [index("outbox_due").on(t.status, t.sendAfter)],
);

/**
 * One row per weekly mail (US-007): the Monday of the week it announces. The
 * scheduler inserts it before queueing, so a second run that Sunday queues
 * nothing. `count` = mails queued (0 for an empty week, which is skipped).
 */
export const weeklySent = pgTable("weekly_sent", {
  weekStart: date("week_start").primaryKey(),
  count: integer("count").notNull().default(0),
  createdAt: created(),
});

// ── Requests from the public forms (PRD US-006/007/008) ─────────────────────
export const requestStatusEnum = pgEnum("request_status", ["new", "done", "declined"]);

/** An online Verouk enrolment. `data` holds the whole form (parents, child, consents). */
export const catechesisEnrolments = pgTable("catechesis_enrolments", {
  id: serial("id").primaryKey(),
  number: text("number").notNull().unique(), // "V-2026-0001"
  schoolYear: text("school_year").notNull(), // "2026/2027"
  childName: text("child_name").notNull(),
  grade: integer("grade").notNull(),
  groupId: integer("group_id").references(() => catechesisGroups.id, { onDelete: "set null" }),
  data: jsonb("data").notNull(),
  status: requestStatusEnum("status").notNull().default("new"),
  createdAt: created(),
});

/** Someone asking for a Mass intention; the editor turns it into a real intention. */
export const intentionRequests = pgTable(
  "intention_requests",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    contact: text("contact").notNull(), // phone or e-mail
    text: text("text").notNull(),
    preferredDate: date("preferred_date"),
    churchSlug: text("church_slug"),
    note: text("note"),
    status: requestStatusEnum("status").notNull().default("new"),
    intentionId: integer("intention_id").references(() => intentions.id, { onDelete: "set null" }),
    decidedBy: text("decided_by").references(() => user.id, { onDelete: "set null" }),
    decidedAt: ts("decided_at"),
    declineNote: text("decline_note"),
    createdAt: created(),
  },
  (t) => [index("intention_requests_status").on(t.status)],
);

/** An enquiry about a sacrament (baptism, wedding, sick call, funeral …). */
export const sacramentRequests = pgTable(
  "sacrament_requests",
  {
    id: serial("id").primaryKey(),
    kind: text("kind").notNull(), // krst | prvo_obhajilo | birma | poroka | bolnisko_maziljenje | pogreb | drugo
    name: text("name").notNull(),
    contact: text("contact").notNull(),
    preferredDate: date("preferred_date"),
    message: text("message").notNull(),
    status: requestStatusEnum("status").notNull().default("new"),
    resolvedBy: text("resolved_by").references(() => user.id, { onDelete: "set null" }),
    resolvedAt: ts("resolved_at"),
    createdAt: created(),
  },
  (t) => [index("sacrament_requests_status").on(t.status)],
);

/**
 * Every submission of every public form (US-015): the parish's inbox in the
 * editor (Sporočila), whether or not the mail to the parish went out. `form`:
 * kontakt | namen | vpis | obvestila | dogodek | skupina. `text` is what the
 * mail said; `ref` points to the form's own record ("intention_request:5",
 * "signup:3"). `mailedTo` is null when there was no recipient (Nastavitve).
 */
export const formSubmissions = pgTable(
  "form_submissions",
  {
    id: serial("id").primaryKey(),
    form: text("form").notNull(),
    subject: text("subject").notNull(),
    text: text("text").notNull(),
    replyTo: text("reply_to"),
    ref: text("ref"),
    mailedTo: text("mailed_to"),
    createdAt: created(),
  },
  (t) => [index("form_submissions_created").on(t.createdAt)],
);

/**
 * Online signups (US-016) for an event (`eventId`) or a group (`groupId`, the
 * parishGroup document id). Mailed to the parish and listed in the editor.
 */
export const signups = pgTable(
  "signups",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id").references(() => events.id, { onDelete: "cascade" }),
    groupId: text("group_id"),
    name: text("name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    /** How many people (events only). */
    people: integer("people").notNull().default(1),
    message: text("message"),
    consentAt: ts("consent_at").notNull(),
    createdAt: created(),
  },
  (t) => [index("signups_event").on(t.eventId), index("signups_group").on(t.groupId)],
);

/** Hits per form and IP for the public forms' rate limit (5 per 10 minutes). Old rows are pruned on write. */
export const rateLimitHits = pgTable(
  "rate_limit_hits",
  {
    id: serial("id").primaryKey(),
    key: text("key").notNull(), // "<form>:<ip>"
    createdAt: created(),
  },
  (t) => [index("rate_limit_hits_key").on(t.key, t.createdAt)],
);
