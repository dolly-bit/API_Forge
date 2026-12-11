import { demoClient } from "./demo";
import { httpClient } from "./http";
import { getSession } from "./session";
import type { ApiForgeClient } from "./types";

export const api: ApiForgeClient = new Proxy({} as ApiForgeClient, {
  get(_t, prop: keyof ApiForgeClient) {
    const c = getSession().mode === "demo" ? demoClient : httpClient;
    return c[prop];
  },
});
export * from "./types";
export * from "./session";
