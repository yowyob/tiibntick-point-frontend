"use client";

import { ExternalLink } from "lucide-react";
import { useT } from "@/context/I18nContext";
import { useSsoStatus } from "@/lib/ssoClient";
import { cn } from "@/lib/utils";

/**
 * Lien vers le portail Yowyob, où se créent espaces, organisations et agences (la connexion, elle, se fait sur One ID).
 * Il s'ouvre dans un nouvel onglet : on revient ici choisir son espace avec « Changer d'espace ». Rien n'est affiché si
 * l'adresse n'est pas configurée (YOWYOB_CONSOLE_URL).
 */
export function ConsoleLink({ className, label }: { className?: string; label?: string }) {
  const t = useT();
  const { consoleUrl } = useSsoStatus();
  if (!consoleUrl) return null;
  return (
    <a href={consoleUrl} target="_blank" rel="noopener noreferrer" className={cn("inline-flex items-center gap-1.5 text-sm font-medium text-ink underline underline-offset-4", className)}>
      {label ?? t("console.link")}
      <ExternalLink size={13} aria-hidden />
    </a>
  );
}
