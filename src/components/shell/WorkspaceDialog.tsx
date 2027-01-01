"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { ConsoleLink } from "@/components/shell/ConsoleLink";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SESSION_UPDATED_EVENT, USER_STORAGE_KEY, useAuth, type User } from "@/context/AuthContext";
import { useT } from "@/context/I18nContext";
import { freshAccessToken } from "@/lib/sessionRefresh";
import { homePathForUser } from "@/lib/ssoClient";
import { cn } from "@/lib/utils";

type Context = {
  tenantId: string;
  organizationId: string | null;
  organizationName: string | null;
  organizationCode: string | null;
  organizationWide: boolean;
  agencies: Array<{ agencyId: string; code: string | null; name: string | null; headquarter: boolean }>;
  eligible: boolean;
  reason: string | null;
  current: boolean;
};

const PORTAL = "/api/auth/sso/start?prompt=select_account";

/** Changer d'organisation ou d'agence sans se reconnecter : de nouveaux jetons, puis l'application est rechargée. */
export function WorkspaceDialog({ onClose }: { onClose: () => void }) {
  const { login, user } = useAuth();
  const t = useT();
  const [data, setData] = useState<{ contexts: Context[]; unsupported?: boolean }>();
  const [loadError, setLoadError] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();

  async function token(): Promise<string> {
    const fresh = await freshAccessToken();
    if (!fresh) throw new Error(t("workspace.session_expired"));
    return fresh;
  }

  async function load() {
    setLoadError(undefined);
    try {
      const res = await fetch("/api/auth/sso/contexts", { headers: { Authorization: `Bearer ${await token()}` }, cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || t("workspace.list_error"));
      setData(body);
    } catch (err) {
      setLoadError((err as Error).message);
    }
  }
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function choose(c: Context, agencyId: string | null, key: string) {
    setBusy(key);
    setError(undefined);
    try {
      const res = await fetch("/api/auth/sso/contexts", {
        method: "POST",
        headers: { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId: c.tenantId, organizationId: c.organizationId, agencyId }),
        cache: "no-store",
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || t("workspace.switch_error"));
      if (body.next) {
        window.location.assign(body.next);
        return;
      }
      const session = body.session as User | undefined;
      if (!session?.token) throw new Error(t("workspace.switch_error"));
      login(session);
      window.localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(session));
      window.dispatchEvent(new Event(SESSION_UPDATED_EVENT));
      // Aucun écran ne doit garder les données de l'ancien contexte : rechargement complet.
      window.location.assign(window.location.pathname.startsWith("/rp-manager") ? "/rp-manager" : homePathForUser(session.userType));
    } catch (err) {
      setError((err as Error).message);
      setBusy(undefined);
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("launcher.switch_org")}</DialogTitle>
          <DialogDescription>{t("workspace.description")}</DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="rounded-lg border border-bad/30 bg-bad/10 px-3 py-2.5 text-sm text-bad">
            {error}
          </p>
        )}
        {loadError ? (
          <div className="text-sm text-mute">
            <p>{loadError}</p>
            <button type="button" onClick={() => void load()} className="mt-2 font-medium text-accent-strong hover:underline">
              {t("common.retry")}
            </button>
          </div>
        ) : !data ? (
          <p role="status" className="flex items-center gap-2 py-4 text-sm text-faint">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {t("common.loading")}
          </p>
        ) : data.unsupported ? (
          <p className="text-sm text-mute">{t("workspace.unsupported")}</p>
        ) : data.contexts.length === 0 ? (
          <p className="text-sm text-mute">{t("workspace.none")}</p>
        ) : (
          <ul className="space-y-2">
            {data.contexts.map((c) => {
              const base = `${c.tenantId}:${c.organizationId}`;
              const choices = [
                ...(c.organizationWide || c.agencies.length === 0 ? [{ id: null as string | null, label: c.agencies.length ? t("workspace.whole_org") : t("workspace.open") }] : []),
                ...c.agencies.map((a) => ({ id: a.agencyId as string | null, label: a.name || a.code || a.agencyId.slice(0, 8) })),
              ];
              return (
                <li key={base} className={cn("rounded-xl border px-4 py-3", c.current ? "border-accent" : "border-line", !c.eligible && "opacity-60")}>
                  <p className="flex flex-wrap items-center gap-x-3 text-sm font-medium text-ink">
                    {c.organizationName || c.organizationCode || t("workspace.no_org_name")}
                    {c.current && <span className="text-xs text-accent-strong">{t("workspace.current")}</span>}
                  </p>
                  {c.eligible ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {choices.map((choice) => {
                        const key = `${base}:${choice.id}`;
                        // Le contexte actuel : l'organisation de la session et son agence (aucune agence = toute l'organisation).
                        const here = c.current && (choice.id ?? null) === (user?.agencyId ?? null);
                        return (
                          <button
                            key={key}
                            type="button"
                            disabled={!!busy}
                            aria-busy={busy === key}
                            aria-current={here ? "true" : undefined}
                            title={here ? t("workspace.current_agency") : undefined}
                            onClick={() => void choose(c, choice.id, key)}
                            className={cn("rounded-lg border px-3 py-1.5 text-sm text-ink transition-colors hover:bg-accent-soft disabled:opacity-50", here ? "border-accent bg-accent-soft" : "border-line")}
                          >
                            {busy === key ? t("workspace.switching") : choice.label}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="mt-1 text-xs text-mute">{c.reason || t("workspace.not_eligible")}</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <div className="grid justify-items-end gap-2">
          <a href={PORTAL} className="text-sm font-medium text-ink underline underline-offset-4">
            {t("workspace.portal")}
          </a>
          <ConsoleLink />
        </div>
      </DialogContent>
    </Dialog>
  );
}
