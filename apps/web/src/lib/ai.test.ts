import { describe, expect, it } from "vitest";

import { aiProcessingNote } from "@/lib/ai";

describe("aiProcessingNote", () => {
  it("says the local model keeps data on this machine", () => {
    expect(aiProcessingNote({ provider: "hermes", provider_host: null })).toMatch(/komputer ini/);
  });

  it("names the API host that receives project data", () => {
    const note = aiProcessingNote({ provider: "api", provider_host: "api.groq.com" });
    expect(note).toContain("api.groq.com");
    expect(note).toMatch(/data proyek dan harga, dikirim/);
    expect(note).not.toMatch(/komputer ini/);
  });
});
