import { describe, expect, test } from "vitest";
import { extract, type GeminiClient } from "@/lib/extract";

const fake = (reply: object): GeminiClient => ({
  models: { generateContent: async () => ({ text: JSON.stringify(reply) }) },
});

describe("input teks", () => {
  test("data kurang: pertanyaan AI diteruskan", async () => {
    const r = await extract("lari tadi", fake({ type: "other", question: "Berapa km?" }));
    expect(r).toMatchObject({ ok: false, code: "NOT_SUPPORTED", error: "Berapa km?" });
  });
});
