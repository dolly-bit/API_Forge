import { beforeEach, describe, expect, it } from "vitest";
import { demoClient } from "@/lib/api/demo";
import { setSession } from "@/lib/api/session";

describe("demo API mirrors server rules", () => {
  beforeEach(() => localStorage.clear());

  it("rejects passwords shorter than 12 characters", async () => {
    await expect(demoClient.register({ email: "a@b.co", displayName: "Ann", password: "short" })).rejects.toThrow(/12/);
  });

  it("only accepts HTTPS upstreams", async () => {
    const r = await demoClient.register({ email: "a@b.co", displayName: "Ann", password: "a-long-password-1" });
    setSession({ mode: "demo", token: r.accessToken, user: r.user });
    const [app] = await demoClient.listApplications();
    await expect(demoClient.createUpstream(app!.id, { name: "x", baseUrl: "http://plain.example.com" })).rejects.toThrow(/HTTPS/);
  });
});
