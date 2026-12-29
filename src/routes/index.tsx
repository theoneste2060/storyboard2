import { createFileRoute, redirect } from "@tanstack/react-router";

// Entry point: the JMail-style Command Center dashboard is the home page.
// The freeform board lives at /board (linked from the dashboard shell).
export const Route = createFileRoute("/")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard" });
  },
  component: () => null,
});
