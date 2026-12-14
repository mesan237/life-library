// Ask My Library wording (UX spec §8.2). Safe to import in the browser.

export const ASK_HINT = "Answers come only from your own Discoveries.";
export const ASK_RUNNING = "Reading your library…";
export const ASK_AI_OFF = "Ask My Library needs AI, which is turned off.";
export const ASK_QUOTA = "You've used this month's AI budget. Ask My Library is available again on";
export const ASK_DELETED_SOURCE = "A deleted Discovery";
export const ASK_CONFIRM_DELETE_ALL = "Delete all your questions and Answers?";

/** An Answer's text split into plain parts and its numbered citations ([1], [2]…). */
export function answerParts(answer: string): Array<{ text: string } | { cite: number }> {
  return answer
    .split(/\[(\d+)\]/)
    .map((part, index) => (index % 2 === 1 ? { cite: Number(part) } : { text: part }))
    .filter((part) => !("text" in part) || part.text !== "");
}
