/**
 * Type Definitions
 * Demonstrates Matt Pocock's TypeScript patterns
 */

/**
 * Branded types for type-safe IDs
 */
declare const brand: unique symbol;
type Brand<T, TBrand extends string> = T & { [brand]: TBrand };

export type UserId = Brand<string, "UserId">;
export type PostId = Brand<string, "PostId">;

/**
 * Type-safe builder pattern
 */
export const createUserId = (id: string): UserId => id as UserId;
export const createPostId = (id: string): PostId => id as PostId;

/**
 * Discriminated union for Result type
 */
export type Result<T, E = Error> =
  | { readonly _tag: "Success"; readonly value: T }
  | { readonly _tag: "Failure"; readonly error: E };

export const success = <T>(value: T): Result<T, never> => ({
  _tag: "Success",
  value,
});

export const failure = <E>(error: E): Result<never, E> => ({
  _tag: "Failure",
  error,
});

/**
 * Type guard for Result
 */
export const isSuccess = <T, E>(
  result: Result<T, E>
): result is { readonly _tag: "Success"; readonly value: T } =>
  result._tag === "Success";

/**
 * Utility types following Matt Pocock patterns
 */
export type Prettify<T> = {
  [K in keyof T]: T[K];
} & {};

export type StrictOmit<T, K extends keyof T> = Omit<T, K>;

export type StrictPick<T, K extends keyof T> = Pick<T, K>;

/**
 * Make specific keys required
 */
export type RequireKeys<T, K extends keyof T> = Prettify<
  Omit<T, K> & Required<Pick<T, K>>
>;

/**
 * Make specific keys optional
 */
export type PartialKeys<T, K extends keyof T> = Prettify<
  Omit<T, K> & Partial<Pick<T, K>>
>;
