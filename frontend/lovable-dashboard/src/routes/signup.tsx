import { createFileRoute } from "@tanstack/react-router";
import { AuthForm } from "@/components/forge/AuthForm";

export const Route = createFileRoute("/signup")({
  head: () => ({
    meta: [
      { title: "Create account — APIForge" },
      { name: "description", content: "Create account to manage your API keys, routes and quotas." },
      { property: "og:title", content: "Create account — APIForge" },
      { property: "og:description", content: "Create account to manage your API keys, routes and quotas." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <AuthForm mode="signup" />,
});
