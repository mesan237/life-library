# No Effect library; failures are plain discriminated unions

The starter template included Effect, which handles errors and dependencies through types. We are removing it. Expected failures are modelled as plain TypeScript discriminated unions, for example a result typed `{ status: "ok", ... } | { status: "failed", reason: ... }` and checked exhaustively by the compiler. Data from outside the program (requests, model output, external APIs) is validated with Zod.

Effect is powerful, but adopting it means learning a second programming model on top of TypeScript. That conflicts with the project's principles of avoiding unnecessary abstractions and keeping the code easy for the developer to understand. Plain unions keep failure states explicit with ordinary TypeScript.
