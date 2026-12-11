import { describe, expect, it } from "vitest";
import { captureTextFromShare, readShare } from "./share";

const share = (fields: Partial<{ title: string; text: string; url: string }>) =>
  captureTextFromShare({ title: "", text: "", url: "", ...fields });

describe("share target: what goes in the Capture box", () => {
  it("uses the shared link when an app sends one", () => {
    expect(share({ title: "Sleep", text: "Read this", url: "https://example.org/a" })).toBe(
      "https://example.org/a"
    );
  });

  it("finds the one link inside shared text, without the title or trailing punctuation", () => {
    expect(share({ text: "Why we sleep https://example.org/sleep?id=3." })).toBe(
      "https://example.org/sleep?id=3"
    );
    expect(share({ text: "(see https://youtu.be/abc123)" })).toBe("https://youtu.be/abc123");
  });

  it("treats the same link shared twice in the text as one link", () => {
    expect(share({ text: "https://example.org/a — https://example.org/a" })).toBe(
      "https://example.org/a"
    );
  });

  it("keeps text that cites several links whole", () => {
    const text = "Compare https://example.org/a and https://example.org/b";
    expect(share({ text })).toBe(text);
  });

  it("keeps plain shared text as typed text, falling back to the title", () => {
    expect(share({ text: "  Walking after meals lowers blood sugar.  " })).toBe(
      "Walking after meals lowers blood sugar."
    );
    expect(share({ title: "Only a title" })).toBe("Only a title");
  });

  it("reads the share target's parameters, and nothing when nothing was shared", () => {
    expect(readShare(new URLSearchParams("text=hello&url=https%3A%2F%2Fexample.org"))).toEqual({
      title: "",
      text: "hello",
      url: "https://example.org",
    });
    expect(readShare(new URLSearchParams("source=abc"))).toBeNull();
    expect(readShare(new URLSearchParams("text=%20%20"))).toBeNull();
  });
});
