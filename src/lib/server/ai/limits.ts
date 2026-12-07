// Spending limits (P6, P9; M1 spec, "Quota and spending"): a monthly budget per
// user and a global monthly cap for the operator, both in USD and both reset at
// the start of each calendar month in UTC.
import { and, eq, gte, sum } from "drizzle-orm";
import type { Clock } from "../clock";
import type { Database } from "../db";
import { aiUsage } from "../db/schema";

export type AiLimits = { userMonthlyBudgetUsd: number; globalMonthlyCapUsd: number };

export const DEFAULT_LIMITS: AiLimits = { userMonthlyBudgetUsd: 1, globalMonthlyCapUsd: 8 };

/** Reads AI_USER_MONTHLY_BUDGET_USD and AI_GLOBAL_MONTHLY_CAP_USD; throws on a value that is not a positive number. */
export function parseAiLimits(values: {
  userMonthlyBudgetUsd?: string | undefined;
  globalMonthlyCapUsd?: string | undefined;
}): AiLimits {
  const read = (value: string | undefined, fallback: number, name: string) => {
    if (value === undefined || value.trim() === "") return fallback;
    const number = Number(value);
    if (!Number.isFinite(number) || number <= 0)
      throw new Error(`${name} must be a positive number`);
    return number;
  };
  return {
    userMonthlyBudgetUsd: read(
      values.userMonthlyBudgetUsd,
      DEFAULT_LIMITS.userMonthlyBudgetUsd,
      "AI_USER_MONTHLY_BUDGET_USD"
    ),
    globalMonthlyCapUsd: read(
      values.globalMonthlyCapUsd,
      DEFAULT_LIMITS.globalMonthlyCapUsd,
      "AI_GLOBAL_MONTHLY_CAP_USD"
    ),
  };
}

/** Midnight UTC on the first day of the month containing `now`. */
export function monthStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** Midnight UTC on the first day of the next month: when budgets and the cap reset. */
export function nextMonthStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

/** Estimated spend this month, for one user or (without `userId`) for everyone. */
export async function spentThisMonth(db: Database, now: Date, userId?: string): Promise<number> {
  const [row] = await db
    .select({ total: sum(aiUsage.costUsd) })
    .from(aiUsage)
    .where(
      and(
        gte(aiUsage.createdAt, monthStart(now)),
        userId === undefined ? undefined : eq(aiUsage.userId, userId)
      )
    );
  return Number(row?.total ?? 0);
}

export type QuotaStatus = {
  usedUsd: number;
  budgetUsd: number;
  /** Share of the budget used, from 0 to 1. */
  share: number;
  resetsOn: Date;
};

/** How much of this month's AI budget the user has used (shown in Settings, UX spec §3.11). */
export async function getQuotaStatus(
  { db, clock, limits }: { db: Database; clock: Clock; limits: AiLimits },
  userId: string
): Promise<QuotaStatus> {
  const now = clock.now();
  const usedUsd = await spentThisMonth(db, now, userId);
  return {
    usedUsd,
    budgetUsd: limits.userMonthlyBudgetUsd,
    share: Math.min(1, usedUsd / limits.userMonthlyBudgetUsd),
    resetsOn: nextMonthStart(now),
  };
}
