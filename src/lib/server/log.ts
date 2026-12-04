/**
 * Structured logging: one JSON object per line. Log ids, step kinds, statuses
 * and error categories only, never user content (M1 spec, Privacy and security).
 */
type Fields = Record<string, string | number | boolean | null>;

function write(level: "info" | "warn" | "error", event: string, fields: Fields) {
  const line = JSON.stringify({ time: new Date().toISOString(), level, event, ...fields });
  if (level === "info") process.stdout.write(line + "\n");
  else process.stderr.write(line + "\n");
}

export const log = {
  info: (event: string, fields: Fields = {}) => {
    write("info", event, fields);
  },
  warn: (event: string, fields: Fields = {}) => {
    write("warn", event, fields);
  },
  error: (event: string, fields: Fields = {}) => {
    write("error", event, fields);
  },
};
