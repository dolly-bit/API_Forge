// The Lovable preset supplies TanStack Start, React, Tailwind, aliases, and the Nitro target.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  tanstackStart: {
    server: { entry: "server" },
  },
  vite: {
    server: {
      host: "0.0.0.0",
      port: 5173,
      strictPort: true,
    },
  },
});
