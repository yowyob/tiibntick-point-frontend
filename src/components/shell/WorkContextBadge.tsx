"use client";

import { useState } from "react";
import { Building2, ChevronRight, MapPinned, Repeat } from "lucide-react";
import { WorkspaceDialog } from "@/components/shell/WorkspaceDialog";
import { useAuth } from "@/context/AuthContext";
import { useT } from "@/context/I18nContext";
import { useWorkContext } from "@/lib/client/use-work-context";
import { agencyLabel, organizationLabel } from "@/lib/workContext";
import { cn } from "@/lib/utils";

/**
 * L'organisation et l'agence dans lesquelles la session travaille, toujours visibles. Un clic ouvre « Changer
 * d'organisation » ; après un changement la session est renouvelée et le bandeau montre aussitôt le nouveau contexte.
 * `compact` : une pastille pour la barre du haut ; `panel` : le détail, pour les écrans où l'on crée quelque chose.
 */
export function WorkContextBadge({ variant = "compact", className }: { variant?: "compact" | "panel"; className?: string }) {
  const t = useT();
  const { user } = useAuth();
  const ctx = useWorkContext();
  const [switching, setSwitching] = useState(false);
  // Sans connexion unifiée, la session n'a ni organisation ni agence à montrer.
  if (!user || !ctx.sso) return null;

  const org = ctx.hasOrganization ? organizationLabel(ctx, user.organizationId) : "";
  const agency = ctx.hasAgency ? agencyLabel(ctx, user.agencyId) : "";
  const agencyText = ctx.hasAgency ? agency : t("workspace.whole_org");
  const summary = !ctx.hasOrganization ? t("workcontext.none") : `${org} › ${agencyText}`;
  const label = t("workcontext.aria", { context: summary });

  const dialog = switching && <WorkspaceDialog onClose={() => setSwitching(false)} />;

  if (ctx.loading) {
    return <div className={cn("skeleton h-8 w-44 rounded-lg", className)} role="status" aria-label={t("common.loading")} />;
  }

  if (variant === "compact") {
    return (
      <>
        <button type="button" onClick={() => setSwitching(true)} aria-label={label} title={label} data-testid="work-context"
          className={cn("flex min-w-0 max-w-[16rem] items-center gap-1.5 rounded-lg border border-line bg-panel px-2.5 py-1.5 text-[12.5px] text-ink transition-colors hover:bg-sunken focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent sm:max-w-[22rem]", !ctx.hasOrganization && "text-mute", className)}>
          <Building2 className="h-3.5 w-3.5 shrink-0 text-accent-strong" aria-hidden />
          {ctx.hasOrganization ? (
            <span className="flex min-w-0 items-center gap-1">
              <span className="truncate font-medium" data-testid="work-context-org">{org}</span>
              <ChevronRight className="h-3 w-3 shrink-0 text-faint" aria-hidden />
              <span className={cn("truncate", !ctx.hasAgency && "text-mute")} data-testid="work-context-agency">{agencyText}</span>
            </span>
          ) : (
            <span className="truncate">{t("workcontext.none")}</span>
          )}
        </button>
        {dialog}
      </>
    );
  }

  return (
    <>
      <div className={cn("rounded-xl border border-line bg-panel px-4 py-3", className)} data-testid="work-context-panel">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <dl className="grid min-w-0 grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1 text-[13.5px]">
            <dt className="flex items-center gap-1.5 text-faint"><Building2 className="h-3.5 w-3.5" aria-hidden />{t("workcontext.organization")}</dt>
            <dd className="min-w-0 truncate font-medium text-ink" data-testid="work-context-org">{ctx.hasOrganization ? org : t("workcontext.none")}</dd>
            <dt className="flex items-center gap-1.5 text-faint"><MapPinned className="h-3.5 w-3.5" aria-hidden />{t("workcontext.agency")}</dt>
            <dd className={cn("min-w-0 truncate", ctx.hasAgency ? "font-medium text-ink" : "text-mute")} data-testid="work-context-agency">{agencyText}</dd>
          </dl>
          <button type="button" onClick={() => setSwitching(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-[13px] font-medium text-ink transition-colors hover:bg-sunken focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
            <Repeat className="h-3.5 w-3.5" aria-hidden />{t("launcher.switch_org")}
          </button>
        </div>
      </div>
      {dialog}
    </>
  );
}
