import { createFileRoute } from "@tanstack/react-router";
import { KimiaApp } from "@/components/kimia-app";

export const Route = createFileRoute("/")({ component: KimiaApp });
