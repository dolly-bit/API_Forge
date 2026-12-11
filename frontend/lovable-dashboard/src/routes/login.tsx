import { createFileRoute } from "@tanstack/react-router";
import { AuthForm } from "@/components/forge/AuthForm";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: "Sign in — APIForge" },
      { name: "description", content: "Sign in to manage your API keys, routes and quotas." },
      { property: "og:title", content: "Sign in — APIForge" },
      { property: "og:description", content: "Sign in to manage your API keys, routes and quotas." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <AuthForm mode="login" />,
});
