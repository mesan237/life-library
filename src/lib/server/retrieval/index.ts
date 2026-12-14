// Retrieval module (M3): Discovery embeddings now; search by meaning, Related
// Discoveries and Ask My Library in the next tickets. Every operation that takes
// a user's id touches only that user's rows. It reads Discoveries, Claims and
// Verdicts only through Library's and Evaluation's public operations
// (ARCHITECTURE, principle 1).
export * from "./embedder";
export * from "./embeddings";
export * from "./search";
export * from "./endpoint";
export * from "./related";
export * from "./ask";
