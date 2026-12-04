/**
 * Effect Utilities
 * Common patterns and utilities for working with Effect
 */

import { Effect, pipe, Option, Either } from "effect";

/**
 * Safely parse JSON with Effect
 */
export const parseJSON = <T>(
  json: string
): Effect.Effect<T, SyntaxError> =>
  Effect.try({
    try: () => JSON.parse(json) as T,
    catch: (error) =>
      error instanceof SyntaxError
        ? error
        : new SyntaxError(String(error)),
  });

/**
 * Fetch data with automatic retry and error handling
 */
export const fetchWithRetry = (
  url: string,
  retries = 3
): Effect.Effect<unknown, Error> =>
  pipe(
    Effect.tryPromise({
      try: () => fetch(url).then((res) => res.json()),
      catch: (error) => new Error(`Fetch failed: ${String(error)}`),
    }),
    Effect.retry({ times: retries }),
    Effect.timeout("10 seconds")
  );

/**
 * Convert nullable value to Option
 */
export const fromNullable = <T>(value: T | null | undefined): Option.Option<T> =>
  Option.fromNullable(value);

/**
 * Safe array access with Option
 */
export const safeArrayAccess = <T>(
  array: readonly T[],
  index: number
): Option.Option<T> => Option.fromNullable(array[index]);

/**
 * Validate and transform data with Either
 */
export const validatePositive = (n: number): Either.Either<number, string> =>
  n > 0 ? Either.right(n) : Either.left("Number must be positive");
