// Drizzle table definitions. Column names are snake_case in Postgres (`casing: "snake_case"`).
//
// Account module: users, sessions, accounts and verifications follow Better Auth's
// model (with plural names); invitations are ours. Per-user settings are extra
// columns on users so they are created in the same transaction as the account.
import { sql } from "drizzle-orm";
import {
  boolean,
  customType,
  date,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  vector,
} from "drizzle-orm/pg-core";

/** Postgres full-text search document (ADR 0003). Written by triggers, never by the app. */
const tsvector = customType<{ data: string }>({
  dataType: () => "tsvector",
});

export const users = pgTable(
  "users",
  {
    id: text().primaryKey(),
    name: text().notNull(),
    email: text().notNull().unique(),
    emailVerified: boolean().notNull().default(false),
    image: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    // Settings (M1 spec stories 8–10)
    aiEnabled: boolean().notNull().default(true),
    preferredLanguage: text({ enum: ["en", "fr"] })
      .notNull()
      .default("en"),
    // When the user confirmed the third-party disclosure at sign-up (story 7, P10)
    disclosureAcceptedAt: timestamp({ withTimezone: true }).notNull(),
    // Practice settings (M2 ticket 03)
    /** IANA time zone, e.g. America/Toronto. Null until the browser's is first seen (UTC until then). */
    timeZone: text(),
    /** Set once the user picks a zone in Settings, so detection never overwrites it. */
    timeZoneChosen: boolean().notNull().default(false),
    /** How many Habits may be in an Experiment at once (P34, P35). */
    experimentLimit: integer().notNull().default(3),
    /** The daily reminder's local time, in minutes after midnight (15-minute steps); null when off (P44). */
    reminderTime: integer(),
    /** The local date the last reminder was handled for, so it goes out once a day. */
    remindedOn: date({ mode: "string" }),
  },
  (table) => [
    check("users_preferred_language_check", sql`${table.preferredLanguage} in ('en', 'fr')`),
    check("users_experiment_limit_check", sql`${table.experimentLimit} between 1 and 10`),
    check(
      "users_reminder_time_check",
      sql`${table.reminderTime} is null or (${table.reminderTime} between 0 and 1425 and ${table.reminderTime} % 15 = 0)`
    ),
  ]
);

export const sessions = pgTable(
  "sessions",
  {
    id: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text().notNull().unique(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    ipAddress: text(),
    userAgent: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index().on(table.userId)]
);

export const accounts = pgTable(
  "accounts",
  {
    id: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accountId: text().notNull(),
    providerId: text().notNull(),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: timestamp({ withTimezone: true }),
    refreshTokenExpiresAt: timestamp({ withTimezone: true }),
    scope: text(),
    password: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index().on(table.userId)]
);

export const verifications = pgTable(
  "verifications",
  {
    id: text().primaryKey(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index().on(table.identifier)]
);

/**
 * A requested account deletion (ticket 22, P30): the account and everything it owns
 * is purged at `scheduledFor`, 14 days after the request, unless cancelled first.
 * Scheduling again after a cancellation reuses the row.
 */
export const accountDeletions = pgTable("account_deletions", {
  userId: text()
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  requestedAt: timestamp({ withTimezone: true }).notNull(),
  scheduledFor: timestamp({ withTimezone: true }).notNull(),
  cancelledAt: timestamp({ withTimezone: true }),
});

/**
 * Sign-in and password-reset attempts, for throttling (ticket 03). `key` is a
 * SHA-256 hash of the email address or IP address, never the value itself.
 * Rows older than a day are pruned by the worker's sweep.
 */
export const authAttempts = pgTable(
  "auth_attempts",
  {
    id: text().primaryKey(),
    action: text({ enum: ["sign_in", "password_reset"] }).notNull(),
    key: text().notNull(),
    attemptedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [index().on(table.action, table.key, table.attemptedAt)]
);

/** Single-use beta invitation codes, created by the operator script (M1 spec, Invitations). */
export const invitations = pgTable("invitations", {
  id: text().primaryKey(),
  code: text().notNull().unique(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  usedAt: timestamp({ withTimezone: true }),
  usedByUserId: text().references(() => users.id, { onDelete: "set null" }),
});

// Library module ------------------------------------------------------------
//
// Ownership is enforced by the database as well as by queries: child rows
// reference their parent together with user_id, so a row can only point at a
// parent owned by the same user.

/** The user's input exactly as entered (M1 spec, "Capture as a stored record"). Never updated. */
export const captures = pgTable(
  "captures",
  {
    id: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text({ enum: ["text", "url"] }).notNull(),
    text: text(),
    url: text(),
    note: text(),
    transcript: text(),
    /** For a URL Capture: the Source it created, or the existing one it matched (P18). */
    sourceId: text(),
    /** Client-generated, so a capture sent twice (offline retries) is stored once. */
    idempotencyKey: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    unique().on(table.userId, table.idempotencyKey),
    unique().on(table.id, table.userId),
    foreignKey({
      columns: [table.sourceId, table.userId],
      foreignColumns: [sources.id, sources.userId],
    }),
    check("captures_kind_check", sql`${table.kind} in ('text', 'url')`),
    check(
      "captures_input_check",
      sql`(${table.kind} = 'text' and ${table.text} is not null) or (${table.kind} = 'url' and ${table.url} is not null)`
    ),
  ]
);

/**
 * The user's own list of Categories. Every user has exactly one "Uncategorized"
 * row (`isUncategorized`), which cannot be renamed or deleted. A trigger created in
 * migration 0003 gives each new user the default Categories.
 */
export const categories = pgTable(
  "categories",
  {
    id: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text().notNull(),
    isUncategorized: boolean().notNull().default(false),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique().on(table.id, table.userId),
    // Names are unique per user, ignoring case.
    uniqueIndex("categories_user_id_lower_name_index").on(table.userId, sql`lower(${table.name})`),
    uniqueIndex("categories_one_uncategorized_index")
      .on(table.userId)
      .where(sql`${table.isUncategorized}`),
    check("categories_name_check", sql`length(${table.name}) > 0`),
  ]
);

export const SOURCE_KINDS = ["person", "book", "url", "other"] as const;

/**
 * Where Discoveries came from (P20). Optional on a Discovery and reusable across
 * many. Never deleted with a Discovery.
 */
export const sources = pgTable(
  "sources",
  {
    id: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text({ enum: SOURCE_KINDS }).notNull(),
    name: text().notNull(),
    url: text(),
    /** For Sources created by a URL Capture: the URL compared for duplicates (P18). */
    normalizedUrl: text(),
    /** Who made it, when known: a YouTube video's channel (P5). */
    author: text(),
    createdAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    unique().on(table.id, table.userId),
    uniqueIndex("sources_user_id_normalized_url_index")
      .on(table.userId, table.normalizedUrl)
      .where(sql`${table.normalizedUrl} is not null`),
    index("sources_user_id_lower_name_index").on(table.userId, sql`lower(${table.name})`),
    check("sources_kind_check", sql`${table.kind} in ('person', 'book', 'url', 'other')`),
    check("sources_name_check", sql`length(${table.name}) > 0`),
    check("sources_url_check", sql`${table.kind} <> 'url' or ${table.url} is not null`),
  ]
);

export const discoveries = pgTable(
  "discoveries",
  {
    id: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    captureId: text().notNull(),
    categoryId: text().notNull(),
    /** Set once the user picks the Category by hand; AI categorization never changes it after that. */
    categoryChosenByUser: boolean().notNull().default(false),
    sourceId: text(),
    /** AI-written text, for Discoveries extracted from a Source. Manual Discoveries show their Capture's text. */
    aiText: text(),
    /** AI-written Summary (AI spec §3.4), saved by the Summary step. */
    summary: text(),
    /** Language of the Discovery's content, detected when its Claims are extracted. */
    language: text({ enum: ["en", "fr", "other"] }),
    /**
     * Search document (M1 spec, "Search"): Capture or AI text, Claims, Summary,
     * Notes, Tags and Source name, in the Discovery's language with accents
     * removed. Kept up to date by triggers (migration 0012).
     */
    searchDocument: tsvector(),
    reviewStatus: text({ enum: ["unreviewed", "kept", "archived"] })
      .notNull()
      .default("unreviewed"),
    createdAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    unique().on(table.id, table.userId),
    foreignKey({
      columns: [table.captureId, table.userId],
      foreignColumns: [captures.id, captures.userId],
    }),
    foreignKey({
      columns: [table.categoryId, table.userId],
      foreignColumns: [categories.id, categories.userId],
    }),
    index().on(table.userId, table.createdAt, table.id),
    foreignKey({
      columns: [table.sourceId, table.userId],
      foreignColumns: [sources.id, sources.userId],
    }),
    index().on(table.categoryId),
    index().on(table.sourceId, table.createdAt),
    index("discoveries_search_document_index").using("gin", table.searchDocument),
    check(
      "discoveries_language_check",
      sql`${table.language} is null or ${table.language} in ('en', 'fr', 'other')`
    ),
    check(
      "discoveries_review_status_check",
      sql`${table.reviewStatus} in ('unreviewed', 'kept', 'archived')`
    ),
  ]
);

/** The user's own commentary on a Discovery, always kept apart from AI text. */
export const notes = pgTable(
  "notes",
  {
    id: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    discoveryId: text().notNull(),
    text: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull(),
    updatedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.discoveryId, table.userId],
      foreignColumns: [discoveries.id, discoveries.userId],
    }).onDelete("cascade"),
    index().on(table.discoveryId),
  ]
);

/** Free-form labels, stored trimmed and lower-cased, unique per user. */
export const tags = pgTable(
  "tags",
  {
    id: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    unique().on(table.id, table.userId),
    unique().on(table.userId, table.name),
    check("tags_name_check", sql`length(${table.name}) > 0`),
  ]
);

/** Which Tags each Discovery has. Deleting either side removes the link. */
export const discoveryTags = pgTable(
  "discovery_tags",
  {
    discoveryId: text().notNull(),
    tagId: text().notNull(),
    userId: text().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.discoveryId, table.tagId] }),
    foreignKey({
      columns: [table.discoveryId, table.userId],
      foreignColumns: [discoveries.id, discoveries.userId],
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.tagId, table.userId],
      foreignColumns: [tags.id, tags.userId],
    }).onDelete("cascade"),
    index().on(table.tagId),
  ]
);

export const RISK_LEVELS = ["low", "elevated", "high"] as const;

/** One checkable assertion of a Discovery, with its Risk level (P12). Written by AI, never edited. */
export const claims = pgTable(
  "claims",
  {
    id: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    discoveryId: text().notNull(),
    /** Order within the Discovery, from 0. */
    position: integer().notNull(),
    text: text().notNull(),
    riskLevel: text({ enum: RISK_LEVELS }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    unique().on(table.id, table.userId),
    unique().on(table.discoveryId, table.position),
    foreignKey({
      columns: [table.discoveryId, table.userId],
      foreignColumns: [discoveries.id, discoveries.userId],
    }).onDelete("cascade"),
    check("claims_risk_level_check", sql`${table.riskLevel} in ('low', 'elevated', 'high')`),
  ]
);

// AI gateway -----------------------------------------------------------------

/**
 * One row per model call, successful or not (AI spec §1, Metering). Never holds prompt or response text.
 * When an account is purged its rows stay without a user (ticket 22), so this month's
 * global spending still counts them.
 */
export const aiUsage = pgTable(
  "ai_usage",
  {
    id: text().primaryKey(),
    userId: text().references(() => users.id, { onDelete: "set null" }),
    task: text().notNull(),
    model: text().notNull(),
    inputTokens: integer().notNull(),
    /** Includes reasoning tokens. */
    outputTokens: integer().notNull(),
    costUsd: numeric({ precision: 12, scale: 8, mode: "number" }).notNull(),
    /** "ok" or a reason code (AI spec §4). */
    outcome: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    index().on(table.userId, table.createdAt),
    // The global monthly cap sums every user's spending this month.
    index().on(table.createdAt),
  ]
);

// Processing module ------------------------------------------------------------

/** In the order they are shown (M1 spec, "Processing steps and statuses"). */
export const STEP_KINDS = ["claims", "categorization", "summary"] as const;
export const STEP_STATUSES = ["pending", "running", "completed", "failed", "skipped"] as const;

/** One row per processing step of a Discovery (M1 spec, "Processing steps and statuses"). */
export const processingSteps = pgTable(
  "processing_steps",
  {
    id: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    discoveryId: text().notNull(),
    kind: text({ enum: STEP_KINDS }).notNull(),
    status: text({ enum: STEP_STATUSES }).notNull().default("pending"),
    /** Why the step failed or was skipped, or why its last attempt failed (AI spec §4). */
    reason: text(),
    /** Automatic retries used so far after a transient error. */
    retries: integer().notNull().default(0),
    /** A pending step is not run before this time (retry backoff). */
    nextAttemptAt: timestamp({ withTimezone: true }).notNull(),
    promptVersion: text(),
    createdAt: timestamp({ withTimezone: true }).notNull(),
    updatedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    unique().on(table.discoveryId, table.kind),
    foreignKey({
      columns: [table.discoveryId, table.userId],
      foreignColumns: [discoveries.id, discoveries.userId],
    }).onDelete("cascade"),
    index().on(table.status, table.nextAttemptAt),
    check(
      "processing_steps_kind_check",
      sql`${table.kind} in ('claims', 'categorization', 'summary')`
    ),
    check(
      "processing_steps_status_check",
      sql`${table.status} in ('pending', 'running', 'completed', 'failed', 'skipped')`
    ),
  ]
);

// Evaluation module -------------------------------------------------------------

export const VERDICTS = [
  "well_supported",
  "some_support",
  "mixed",
  "not_supported",
  "insufficient_evidence",
] as const;

/**
 * One assessment of one Claim (AI spec §3.5, §3.6). Append-only: evaluating
 * again adds a row, and the newest is shown. Each row carries its own run
 * status, like a processing step.
 */
export const evaluations = pgTable(
  "evaluations",
  {
    id: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    claimId: text().notNull(),
    status: text({ enum: STEP_STATUSES }).notNull().default("pending"),
    reason: text(),
    retries: integer().notNull().default(0),
    nextAttemptAt: timestamp({ withTimezone: true }).notNull(),
    verdict: text({ enum: VERDICTS }),
    /** AI-written, in the user's preferred language. */
    explanation: text(),
    /** The search queries used, for tracing. */
    queries: text().array(),
    model: text(),
    promptVersion: text(),
    createdAt: timestamp({ withTimezone: true }).notNull(),
    updatedAt: timestamp({ withTimezone: true }).notNull(),
    completedAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    unique().on(table.id, table.userId),
    foreignKey({
      columns: [table.claimId, table.userId],
      foreignColumns: [claims.id, claims.userId],
    }).onDelete("cascade"),
    index().on(table.claimId, table.createdAt),
    index().on(table.status, table.nextAttemptAt),
    check(
      "evaluations_status_check",
      sql`${table.status} in ('pending', 'running', 'completed', 'failed', 'skipped')`
    ),
    check(
      "evaluations_verdict_check",
      sql`${table.verdict} is null or ${table.verdict} in ('well_supported', 'some_support', 'mixed', 'not_supported', 'insufficient_evidence')`
    ),
    // A completed Evaluation always has a Verdict and an explanation; any other has neither.
    check(
      "evaluations_result_check",
      sql`(${table.status} = 'completed') = (${table.verdict} is not null and ${table.explanation} is not null)`
    ),
  ]
);

/** A retrieved document an Evaluation relied on (ADR 0001). Never produced by the AI. */
export const evidence = pgTable(
  "evidence",
  {
    id: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    evaluationId: text().notNull(),
    /** Order within the Evaluation, from 0. */
    position: integer().notNull(),
    provider: text().notNull(),
    providerId: text().notNull(),
    title: text().notNull(),
    authors: text().array().notNull(),
    year: integer(),
    venue: text(),
    url: text().notNull(),
    /** A short excerpt of the abstract, for display. */
    excerpt: text().notNull(),
    /** For a Mixed Verdict: which side this document is on. */
    stance: text({ enum: ["supports", "contradicts"] }),
    retrievedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    unique().on(table.evaluationId, table.position),
    foreignKey({
      columns: [table.evaluationId, table.userId],
      foreignColumns: [evaluations.id, evaluations.userId],
    }).onDelete("cascade"),
    check(
      "evidence_stance_check",
      sql`${table.stance} is null or ${table.stance} in ('supports', 'contradicts')`
    ),
  ]
);

export const RUN_KINDS = ["first", "find_more", "re_extract"] as const;

/**
 * One attempt to extract Discoveries from a URL Capture's content (AI spec §3.1).
 * Same statuses as a processing step; "find more" and "re-extract" add runs.
 */
export const extractionRuns = pgTable(
  "extraction_runs",
  {
    id: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    captureId: text().notNull(),
    sourceId: text().notNull(),
    kind: text({ enum: RUN_KINDS }).notNull().default("first"),
    status: text({ enum: STEP_STATUSES }).notNull().default("pending"),
    reason: text(),
    retries: integer().notNull().default(0),
    nextAttemptAt: timestamp({ withTimezone: true }).notNull(),
    /** The content was longer than the 60,000-token cap and was cut. */
    truncated: boolean().notNull().default(false),
    discoveryCount: integer(),
    promptVersion: text(),
    createdAt: timestamp({ withTimezone: true }).notNull(),
    updatedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.captureId, table.userId],
      foreignColumns: [captures.id, captures.userId],
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.sourceId, table.userId],
      foreignColumns: [sources.id, sources.userId],
    }).onDelete("cascade"),
    index().on(table.sourceId, table.createdAt),
    index().on(table.status, table.nextAttemptAt),
    check(
      "extraction_runs_status_check",
      sql`${table.status} in ('pending', 'running', 'completed', 'failed', 'skipped')`
    ),
    check("extraction_runs_kind_check", sql`${table.kind} in ('first', 'find_more', 're_extract')`),
  ]
);

// Practice module (M2) -----------------------------------------------------------

/**
 * A named, ordered group of Habits done together, such as an evening wind-down
 * (GLOSSARY). A Habit is in at most one Routine (M2 spec decision 1).
 */
export const routines = pgTable(
  "routines",
  {
    id: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text().notNull(),
    /** Its place among the user's Routines, smallest first. */
    position: integer().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull(),
    updatedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    unique().on(table.id, table.userId),
    index().on(table.userId, table.position),
    check("routines_name_check", sql`length(${table.name}) between 1 and 60`),
  ]
);

export const PRACTICE_KINDS = ["habit", "action"] as const;
export const HABIT_STATES = ["queued", "experimenting", "established", "inactive"] as const;
export const ACTION_STATES = ["queued", "open", "done"] as const;
export const PRACTICE_STATES = [
  "queued",
  "experimenting",
  "established",
  "inactive",
  "open",
  "done",
] as const;

/**
 * Something the user intends to do (GLOSSARY): a Habit on a schedule or a
 * one-time Action. Its Discovery link becomes null when the Discovery is
 * deleted (P29); migration 0015 sets only `discovery_id` to null, never the user id.
 */
export const practices = pgTable(
  "practices",
  {
    id: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    discoveryId: text(),
    /** Set when made from a Discovery, so a deleted Discovery can be told apart from none. */
    madeFromDiscovery: boolean().notNull().default(false),
    kind: text({ enum: PRACTICE_KINDS }).notNull(),
    title: text().notNull(),
    /** The user's own reason, in their words. */
    why: text(),
    state: text({ enum: PRACTICE_STATES }).notNull().default("queued"),
    // The wording risk check (M2 ticket 02, AI spec §3.9), run like a processing step.
    riskCheckStatus: text({ enum: STEP_STATUSES }).notNull().default("pending"),
    /** Why the check failed or was skipped, or why its last attempt failed (AI spec §4). */
    riskCheckReason: text(),
    /** Set once the check completes for the current title and why. */
    riskCheckLevel: text({ enum: RISK_LEVELS }),
    riskCheckRetries: integer().notNull().default(0),
    riskCheckNextAttemptAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    riskCheckPromptVersion: text(),
    riskCheckUpdatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /** For a Habit: the Routine it is in, if any, and its place there (smallest first). */
    routineId: text(),
    routinePosition: integer(),
    createdAt: timestamp({ withTimezone: true }).notNull(),
    updatedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    unique().on(table.id, table.userId),
    foreignKey({
      columns: [table.discoveryId, table.userId],
      foreignColumns: [discoveries.id, discoveries.userId],
    }).onDelete("set null"),
    // Deleting a Routine keeps its Habits (the migration nulls only routine_id).
    foreignKey({
      columns: [table.routineId, table.userId],
      foreignColumns: [routines.id, routines.userId],
    }).onDelete("set null"),
    index().on(table.routineId, table.routinePosition),
    check("practices_routine_check", sql`${table.routineId} is null or ${table.kind} = 'habit'`),
    index().on(table.userId, table.state, table.createdAt),
    index().on(table.discoveryId),
    index().on(table.riskCheckStatus, table.riskCheckNextAttemptAt),
    check(
      "practices_risk_check_status_check",
      sql`${table.riskCheckStatus} in ('pending', 'running', 'completed', 'failed', 'skipped')`
    ),
    check(
      "practices_risk_check_level_check",
      sql`${table.riskCheckLevel} is null or ${table.riskCheckLevel} in ('low', 'elevated', 'high')`
    ),
    check("practices_kind_check", sql`${table.kind} in ('habit', 'action')`),
    check(
      "practices_state_check",
      sql`(${table.kind} = 'habit' and ${table.state} in ('queued', 'experimenting', 'established', 'inactive'))
        or (${table.kind} = 'action' and ${table.state} in ('queued', 'open', 'done'))`
    ),
    check("practices_title_check", sql`length(${table.title}) between 1 and 120`),
    check("practices_why_check", sql`${table.why} is null or length(${table.why}) <= 1000`),
  ]
);

/**
 * Dated versions of a Habit's schedule (M2 spec decision 4): the version in force
 * on a local date is the latest one valid from that date or before, so a change
 * never alters which past days were scheduled. Weekdays are ISO: 1 Monday … 7 Sunday.
 */
export const practiceSchedules = pgTable(
  "practice_schedules",
  {
    id: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    practiceId: text().notNull(),
    weekdays: integer().array().notNull(),
    /** Local date (YYYY-MM-DD) from which this version applies. */
    validFrom: date({ mode: "string" }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    unique().on(table.practiceId, table.validFrom),
    foreignKey({
      columns: [table.practiceId, table.userId],
      foreignColumns: [practices.id, practices.userId],
    }).onDelete("cascade"),
    check(
      "practice_schedules_weekdays_check",
      sql`cardinality(${table.weekdays}) between 1 and 7 and ${table.weekdays} <@ array[1, 2, 3, 4, 5, 6, 7]`
    ),
  ]
);

export const EXPERIMENT_OUTCOMES = ["integrated", "adjusted", "dropped"] as const;

/**
 * A time-boxed trial of a Habit (GLOSSARY, P37): active from its start date to its
 * end date (local dates), then review due until reviewed. Not reviewed = counts
 * toward the user's limit. At most one unreviewed Experiment per Habit.
 */
export const experiments = pgTable(
  "experiments",
  {
    id: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    practiceId: text().notNull(),
    startDate: date({ mode: "string" }).notNull(),
    endDate: date({ mode: "string" }).notNull(),
    outcome: text({ enum: EXPERIMENT_OUTCOMES }),
    reviewNote: text(),
    reviewedAt: timestamp({ withTimezone: true }),
    /**
     * Set when it replaces an Experiment adjusted with a new title: it starts
     * (its dates are set again) once the new wording's risk check has ended
     * and the Practice isn't High (M2 spec, "Experiments").
     */
    waitingForRiskCheck: boolean().notNull().default(false),
    createdAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    unique().on(table.id, table.userId),
    foreignKey({
      columns: [table.practiceId, table.userId],
      foreignColumns: [practices.id, practices.userId],
    }).onDelete("cascade"),
    uniqueIndex("experiments_one_open_per_practice_index")
      .on(table.practiceId)
      .where(sql`${table.reviewedAt} is null`),
    index().on(table.userId, table.reviewedAt),
    check("experiments_length_check", sql`${table.endDate} - ${table.startDate} between 6 and 59`),
    check(
      "experiments_outcome_check",
      sql`${table.outcome} is null or ${table.outcome} in ('integrated', 'adjusted', 'dropped')`
    ),
    check(
      "experiments_reviewed_check",
      sql`(${table.outcome} is null) = (${table.reviewedAt} is null)`
    ),
    check(
      "experiments_review_note_check",
      sql`${table.reviewNote} is null or length(${table.reviewNote}) <= 1000`
    ),
  ]
);

/**
 * A record that a Practice was done (GLOSSARY): a Habit on one local date, at
 * most once per date; an Action once, when it is marked done.
 */
export const completions = pgTable(
  "completions",
  {
    id: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    practiceId: text().notNull(),
    /** The user's local date (YYYY-MM-DD) it counts for. */
    localDate: date({ mode: "string" }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    unique().on(table.practiceId, table.localDate),
    foreignKey({
      columns: [table.practiceId, table.userId],
      foreignColumns: [practices.id, practices.userId],
    }).onDelete("cascade"),
    index().on(table.userId, table.localDate),
  ]
);

/**
 * A device's web-push subscription for the daily reminder (P44): where to send
 * it and the keys to encrypt it with. One row per browser endpoint.
 */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text().notNull().unique(),
    p256dh: text().notNull(),
    auth: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    index().on(table.userId),
    check("push_subscriptions_endpoint_check", sql`length(${table.endpoint}) between 1 and 2000`),
  ]
);

/** One AI suggestion, as stored: weekdays are ISO (1 Monday … 7 Sunday), null for an Action. */
export type StoredSuggestion = {
  title: string;
  kind: "habit" | "action";
  weekdays: number[] | null;
  why: string;
  claimIds: string[];
};

/**
 * The latest Practice suggestions for one Discovery (AI spec §3.8), run like a
 * processing step. Asking again replaces the set.
 */
export const practiceSuggestionSets = pgTable(
  "practice_suggestion_sets",
  {
    id: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    discoveryId: text().notNull().unique(),
    status: text({ enum: STEP_STATUSES }).notNull().default("pending"),
    /** Why it failed or was skipped, or why its last attempt failed (AI spec §4). */
    reason: text(),
    retries: integer().notNull().default(0),
    nextAttemptAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    promptVersion: text(),
    /** Up to 3, once completed; an empty list when there was nothing to act on. */
    suggestions: jsonb().$type<StoredSuggestion[]>(),
    createdAt: timestamp({ withTimezone: true }).notNull(),
    updatedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.discoveryId, table.userId],
      foreignColumns: [discoveries.id, discoveries.userId],
    }).onDelete("cascade"),
    index().on(table.userId),
    index().on(table.status, table.nextAttemptAt),
    check(
      "practice_suggestion_sets_status_check",
      sql`${table.status} in ('pending', 'running', 'completed', 'failed', 'skipped')`
    ),
    check(
      "practice_suggestion_sets_count_check",
      sql`${table.suggestions} is null or jsonb_array_length(${table.suggestions}) <= 3`
    ),
  ]
);

/** The size of an embedding from multilingual-e5-small (P53). */
export const EMBEDDING_DIMENSIONS = 384;

/**
 * A Discovery's meaning as an embedding (M3, P57), computed from its text and
 * Summary. `textHash` says which text it was computed from, so a changed text or
 * another model shows it is stale.
 */
export const discoveryEmbeddings = pgTable(
  "discovery_embeddings",
  {
    discoveryId: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    embedding: vector({ dimensions: EMBEDDING_DIMENSIONS }).notNull(),
    textHash: text().notNull(),
    model: text().notNull(),
    updatedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.discoveryId, table.userId],
      foreignColumns: [discoveries.id, discoveries.userId],
    }).onDelete("cascade"),
    // Searches compare exactly over one user's rows (M3 spec decision 2).
    index().on(table.userId),
  ]
);

/**
 * Where the embedding sweep stopped walking the library (M3, P62): one row. It
 * holds no user data, only the id of the last Discovery checked.
 */
export const embeddingSweep = pgTable("embedding_sweep", {
  id: text().primaryKey(),
  afterId: text(),
  updatedAt: timestamp({ withTimezone: true }).notNull(),
});

/**
 * A question asked with Ask My Library and its Answer (M3, P52, P61), run in the
 * worker like a processing step. The last 20 per user are kept.
 */
export const libraryQuestions = pgTable(
  "library_questions",
  {
    id: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    question: text().notNull(),
    status: text({ enum: STEP_STATUSES }).notNull().default("pending"),
    /** Why it failed or was skipped, or why its last attempt failed (AI spec §4). */
    reason: text(),
    retries: integer().notNull().default(0),
    nextAttemptAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    promptVersion: text(),
    /** The Answer, its citation markers numbered [1], [2]… in the order of `citedIds`. */
    answer: text(),
    /** The Discoveries the Answer cites, in citation order; they may since have been deleted. */
    citedIds: jsonb().$type<string[]>(),
    /** False when the library doesn't cover the question. */
    covered: boolean(),
    createdAt: timestamp({ withTimezone: true }).notNull(),
    updatedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    index().on(table.userId, table.createdAt),
    index().on(table.status, table.nextAttemptAt),
    check(
      "library_questions_status_check",
      sql`${table.status} in ('pending', 'running', 'completed', 'failed', 'skipped')`
    ),
    check("library_questions_question_check", sql`length(${table.question}) between 1 and 500`),
    check(
      "library_questions_answer_check",
      sql`${table.answer} is null or length(${table.answer}) <= 2000`
    ),
  ]
);
