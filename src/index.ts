/**
 * Life Library - Main Entry Point
 * Using TypeScript with Matt Pocock's recommended configuration
 */

import { Effect, pipe } from "effect";

// Example: ts-reset makes .filter(Boolean) work correctly
const mixedArray = ["hello", null, "world", undefined, "!"];
const strings = mixedArray.filter(Boolean); // Type: string[] (thanks to ts-reset)

console.log("Filtered strings:", strings);

// Example: Effect for type-safe error handling
const divide = (a: number, b: number): Effect.Effect<number, Error> =>
  b === 0
    ? Effect.fail(new Error("Cannot divide by zero"))
    : Effect.succeed(a / b);

const program = pipe(
  divide(10, 2),
  Effect.map((result) => `Result: ${result}`),
  Effect.catchAll((error) => Effect.succeed(`Error: ${error.message}`))
);

// Run the Effect
Effect.runPromise(program).then(console.log);

export { divide, program };
