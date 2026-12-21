"use client";

import { useState } from "react";
import { ArrowLeftRight, Bike, Boxes, Briefcase, Building2, Factory, Grip, Link2, Loader2, ShieldCheck, ShoppingBag, Truck, UserRound, type LucideIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { WorkspaceDialog } from "@/components/shell/WorkspaceDialog";
import { useAuth } from "@/context/AuthContext";
import { useT } from "@/context/I18nContext";

type App = { id: string; name: string; group: "tiibntick" | "yowyob"; href: string };

const ICONS: Record<string, LucideIcon> = {
  site: Truck,
  admin: ShieldCheck,
  go: Bike,
  agency: Building2,
  market: ShoppingBag,
  link: Link2,
  stockman: Boxes,
  fabric: Factory,
  ksm: Briefcase,
  account: UserRound,
};

/** La grille des applications (comme chez Google) et, avec le SSO, le changement d'organisation. */
export function AppLauncher() {
  const { user } = useAuth();
  const t = useT();
  const [open, setOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [apps, setApps] = useState<App[]>();
  const [failed, setFailed] = useState(false);

  if (!user) return null;
  const sso = user.via === "sso";

  // Les adresses portent l'organisation de la session : on les relit à chaque ouverture.
  async function load() {
    setFailed(false);
    const q = new URLSearchParams();
    if (sso) q.set("sso", "1");
    if (user?.organizationId) q.set("organization_id", user.organizationId);
    if (user?.agencyId) q.set("agency_id", user.agencyId);
    if (user?.userType === "ADMIN") q.set("admin", "1");
    try {
      const res = await fetch(`/api/auth/sso/apps?${q}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setApps((await res.json()).apps);
    } catch {
      setFailed(true);
    }
  }

  return (
    <>
      <Popover
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          if (v) void load();
        }}
      >
        <PopoverTrigger asChild>
          <button type="button" aria-label={t("launcher.title")} title={t("launcher.title")} className="rounded-lg p-2 text-mute transition-colors hover:bg-sunken hover:text-ink">
            <Grip className="h-5 w-5" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="max-h-[75vh] w-[19rem] max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-xl border border-line bg-panel p-2 shadow-lg">
          {failed ? (
            <div className="p-3 text-sm text-mute">
              <p>{t("launcher.error")}</p>
              <button type="button" onClick={() => void load()} className="mt-2 font-medium text-accent-strong hover:underline">
                {t("common.retry")}
              </button>
            </div>
          ) : !apps ? (
            <div className="flex items-center justify-center gap-2 p-6 text-sm text-faint" role="status">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {t("common.loading")}
            </div>
          ) : (
            (["tiibntick", "yowyob"] as const).map((group, i) => (
              <div key={group} className={i > 0 ? "mt-1 border-t border-hair pt-1" : undefined}>
                <p className="px-2 pb-1 pt-2 text-[10.5px] font-medium uppercase tracking-[0.16em] text-faint">{group === "tiibntick" ? "TiiBnTick" : "Yowyob"}</p>
                <ul className="grid grid-cols-3 gap-1">
                  {apps
                    .filter((a) => a.group === group)
                    .map((app) => {
                      const Icon = ICONS[app.id] ?? Grip;
                      return (
                        <li key={app.id}>
                          <a href={app.href} className="flex h-full flex-col items-center gap-1.5 rounded-lg px-1 py-2.5 text-center text-[11.5px] leading-tight text-mute transition-colors hover:bg-accent-soft hover:text-accent-strong">
                            <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-panel">
                              <Icon size={17} strokeWidth={1.7} aria-hidden />
                            </span>
                            {app.name}
                          </a>
                        </li>
                      );
                    })}
                </ul>
              </div>
            ))
          )}
          {sso && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setSwitching(true);
              }}
              className="mt-1 flex w-full items-center gap-2.5 border-t border-hair px-2 pb-1 pt-2.5 text-left text-[13px] text-mute transition-colors hover:text-ink"
            >
              <ArrowLeftRight size={14} aria-hidden /> {t("launcher.switch_org")}
            </button>
          )}
        </PopoverContent>
      </Popover>
      {switching && <WorkspaceDialog onClose={() => setSwitching(false)} />}
    </>
  );
}
