"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SESSION_UPDATED_EVENT, USER_STORAGE_KEY, useAuth, type User } from "@/context/AuthContext";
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
  const { login } = useAuth();
  const [data, setData] = useState<{ contexts: Context[]; unsupported?: boolean }>();
  const [loadError, setLoadError] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();

  async function token(): Promise<string> {
    const fresh = await freshAccessToken();
    if (!fresh) throw new Error("Session expirée : reconnectez-vous.");
    return fresh;
  }

  async function load() {
    setLoadError(undefined);
    try {
      const res = await fetch("/api/auth/sso/contexts", { headers: { Authorization: `Bearer ${await token()}` }, cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "Impossible de lister vos organisations.");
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
      if (!res.ok) throw new Error(body.message || "Changement impossible. Vous restez dans le contexte actuel.");
      if (body.next) {
        window.location.assign(body.next);
        return;
      }
      const session = body.session as User | undefined;
      if (!session?.token) throw new Error("Changement impossible. Vous restez dans le contexte actuel.");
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
          <DialogTitle>Changer d&apos;organisation</DialogTitle>
          <DialogDescription>Sans vous reconnecter. L&apos;application est rechargée dans le contexte choisi.</DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
            {error}
          </p>
        )}
        {loadError ? (
          <div className="text-sm text-gray-600">
            <p>{loadError}</p>
            <button type="button" onClick={() => void load()} className="mt-2 font-medium text-orange-600 hover:underline">
              Réessayer
            </button>
          </div>
        ) : !data ? (
          <p role="status" className="flex items-center gap-2 py-4 text-sm text-gray-400">
            <Loader2 className="h-4 w-4 animate-spin" /> Chargement…
          </p>
        ) : data.unsupported ? (
          <p className="text-sm text-gray-600">Le changement n&apos;est pas encore possible ici : passez par Yowyob One ID.</p>
        ) : data.contexts.length === 0 ? (
          <p className="text-sm text-gray-600">Votre compte n&apos;est rattaché à aucune organisation.</p>
        ) : (
          <ul className="space-y-2">
            {data.contexts.map((c) => {
              const base = `${c.tenantId}:${c.organizationId}`;
              const choices = [
                ...(c.organizationWide || c.agencies.length === 0 ? [{ id: null as string | null, label: c.agencies.length ? "Toute l'organisation" : "Ouvrir" }] : []),
                ...c.agencies.map((a) => ({ id: a.agencyId as string | null, label: a.name || a.code || a.agencyId.slice(0, 8) })),
              ];
              return (
                <li key={base} className={cn("rounded-xl border px-4 py-3", c.current ? "border-orange-400" : "border-gray-200", !c.eligible && "opacity-60")}>
                  <p className="flex flex-wrap items-center gap-x-3 text-sm font-medium text-gray-900">
                    {c.organizationName || c.organizationCode || "Espace sans organisation"}
                    {c.current && <span className="text-xs text-orange-600">Contexte actuel</span>}
                  </p>
                  {c.eligible ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {choices.map((choice) => {
                        const key = `${base}:${choice.id}`;
                        return (
                          <button
                            key={key}
                            type="button"
                            disabled={!!busy}
                            aria-busy={busy === key}
                            onClick={() => void choose(c, choice.id, key)}
                            className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-gray-800 transition-colors hover:bg-orange-50 disabled:opacity-50"
                          >
                            {busy === key ? "Changement…" : choice.label}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="mt-1 text-xs text-gray-500">{c.reason || "Cette organisation n'ouvre pas cette application."}</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <a href={PORTAL} className="justify-self-end text-sm font-medium text-gray-900 underline underline-offset-4">
          Choisir sur Yowyob One ID
        </a>
      </DialogContent>
    </Dialog>
  );
}
