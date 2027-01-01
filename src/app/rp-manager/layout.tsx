"use client";

import { displayName, displaySubline } from "@/lib/identity";
import React, { useEffect } from "react";
import { motion } from "framer-motion";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen, Clock, Hourglass, Inbox, LogOut, MapPin, Package, Repeat, DollarSign, Search, Send, Truck, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { useT } from "@/context/I18nContext";
import { AppLauncher } from "@/components/shell/AppLauncher";
import { WorkContextBadge } from "@/components/shell/WorkContextBadge";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { ProfileMenu } from "@/components/shell/ProfileMenu";
import { AccountNotice } from "@/components/account/AccountNotice";
import { Brand } from "@/components/ui/brand";
import { SkeletonPage } from "@/components/ui/states";
import { canSee } from "@/lib/place";
import { VIEW_EVENT, goToView } from "@/lib/managerViews";
import { useSidebarCollapsed } from "@/lib/client/use-sidebar-collapsed";
import { myPlace } from "@/services/teamService";
import type { Place } from "@/types/team";

const navItems = [
  { view: null, labelKey: "manager.nav.my_points", icon: MapPin },
  { view: "stock", labelKey: "manager.nav.stock", icon: Package },
  { view: "unretrieved", labelKey: "manager.nav.unretrieved", icon: Hourglass },
  { view: "expected", labelKey: "manager.nav.expected", icon: Inbox },
  { view: "shipments", labelKey: "manager.nav.shipments", icon: Send },
  { view: "fleet", labelKey: "manager.nav.fleet", icon: Truck },
  { view: "team", labelKey: "manager.nav.team", icon: Users },
  { view: "hours", labelKey: "manager.nav.hours", icon: Clock },
  { view: "pricing", labelKey: "manager.nav.pricing", icon: DollarSign },
] as const;

export default function RelayDashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const t = useT();
  const { user, loading, logout, switchAccount } = useAuth();
  const [collapsed, toggleSidebar] = useSidebarCollapsed();
  const [hash, setHash] = React.useState("");
  const [place, setPlace] = React.useState<Place | null>(null);
  // ce que l'appelant est sur son point courant : masque les entrées qu'il ne pourra pas utiliser (le Core décide)
  useEffect(() => { if (user) myPlace().then(setPlace, () => setPlace(null)); }, [user]);

  useEffect(() => {
    const read = () => setHash(window.location.hash.replace("#", ""));
    read();
    window.addEventListener("hashchange", read);
    window.addEventListener(VIEW_EVENT, read);
    return () => { window.removeEventListener("hashchange", read); window.removeEventListener(VIEW_EVENT, read); };
  }, []);

  // L'espace n'existe que connecté (Yowyob One ID) : sans session, retour à l'écran de connexion.
  useEffect(() => {
    if (!loading && !user) router.replace("/login?next=/rp-manager");
  }, [loading, user, router]);

  if (loading || !user) return <SkeletonPage />;

  const activeKey = (view: string | null) => (view ? hash === view : hash === "");
  const name = displayName(user);
  const subline = displaySubline(user);

  return (
    <div className={cn("min-h-screen bg-paper md:grid transition-[grid-template-columns] duration-200", collapsed ? "md:grid-cols-[72px_1fr]" : "md:grid-cols-[248px_1fr]")}>
      <aside className="hidden border-r border-line bg-panel md:flex md:flex-col">
        <div className={cn("sticky top-0 flex h-screen flex-col overflow-y-auto", collapsed ? "items-center p-2" : "p-4")}>
          <div className={cn("flex items-center", collapsed ? "flex-col gap-2" : "justify-between")}>
            {!collapsed && <Link href="/" className="px-2 py-2" aria-label={t("landing.nav.home")}><Brand tag={t("brand.tag")} /></Link>}
            <button type="button" onClick={toggleSidebar} aria-expanded={!collapsed} aria-label={collapsed ? t("manager.sidebar.expand") : t("manager.sidebar.collapse")} title={collapsed ? t("manager.sidebar.expand") : t("manager.sidebar.collapse")}
              className="rounded-lg p-2 text-mute transition-colors hover:bg-sunken hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
              {collapsed ? <PanelLeftOpen className="h-4 w-4" aria-hidden /> : <PanelLeftClose className="h-4 w-4" aria-hidden />}
            </button>
          </div>
          {!collapsed && <p className="mb-2 mt-6 px-3 text-[11px] font-medium uppercase tracking-[0.14em] text-faint">{t("manager.title")}</p>}
          <nav className={cn("space-y-0.5", collapsed ? "mt-4 w-full" : "")} aria-label={t("manager.title")}>
            {navItems.filter((item) => canSee(place, item.view)).map((item) => {
              const active = pathname === "/rp-manager" && activeKey(item.view);
              return (
                <Link key={item.labelKey} href={item.view ? `/rp-manager#${item.view}` : "/rp-manager"}
                  onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); goToView(item.view, pathname, router.push); if (!item.view) setHash(""); }}
                  aria-current={active ? "page" : undefined} title={collapsed ? t(item.labelKey) : undefined} aria-label={collapsed ? t(item.labelKey) : undefined}
                  className={cn("relative flex items-center gap-2.5 rounded-lg py-2 text-[13.5px] font-medium transition-colors", collapsed ? "justify-center px-0" : "px-3", active ? "text-ink" : "text-mute hover:bg-sunken hover:text-ink")}>
                  {active && <motion.span layoutId="rail" className="absolute inset-0 rounded-lg bg-accent-soft/70" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                  {active && !collapsed && <motion.span layoutId="rail-bar" className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-accent" />}
                  <item.icon className={cn("relative", collapsed ? "h-5 w-5" : "h-4 w-4")} aria-hidden />
                  {!collapsed && <span className="relative">{t(item.labelKey)}</span>}
                </Link>
              );
            })}
            <Link href="/relay-points" title={collapsed ? t("landing.nav.find") : undefined} aria-label={collapsed ? t("landing.nav.find") : undefined} className={cn("flex items-center gap-2.5 rounded-lg py-2 text-[13.5px] font-medium text-mute transition-colors hover:bg-sunken hover:text-ink", collapsed ? "justify-center px-0" : "px-3")}><Search className={collapsed ? "h-5 w-5" : "h-4 w-4"} aria-hidden />{!collapsed && t("landing.nav.find")}</Link>
          </nav>

          <div className="mt-auto space-y-2 border-t border-hair pt-4">
            {!collapsed && <p className="truncate px-1 text-[13px] font-medium text-ink">{name}</p>}
            {!collapsed && subline && <p className="-mt-1.5 truncate px-1 text-[12px] text-mute">{subline}</p>}
            <button type="button" onClick={switchAccount} className="flex w-full items-center gap-2 rounded-lg border border-line px-3 py-2 text-[13px] font-medium text-ink transition-colors hover:bg-sunken"><Repeat className="h-4 w-4 shrink-0" aria-hidden />{!collapsed && t("common.switch_account")}</button>
            <button type="button" onClick={logout} className="flex w-full items-center gap-2 rounded-lg border border-line px-3 py-2 text-[13px] font-medium text-mute transition-colors hover:bg-sunken hover:text-ink"><LogOut className="h-4 w-4 shrink-0" aria-hidden />{!collapsed && t("common.logout")}</button>
          </div>
        </div>
      </aside>

      <div className="min-w-0 pb-20 md:pb-8">
        <div className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-line bg-paper/85 px-4 backdrop-blur sm:px-8">
          <Link href="/" className="md:hidden" aria-label={t("landing.nav.home")}><Brand tag="" /></Link>
          <div className="ml-auto flex min-w-0 items-center gap-1.5">
            <WorkContextBadge />
            <AppLauncher />
            <NotificationBell />
            <ProfileMenu name={name} email={subline} space={t("account.space")} onProfile={() => router.push("/rp-manager/account")} onSettings={() => router.push("/rp-manager/account#settings")} onSwitchAccount={switchAccount} onLogout={logout} />
          </div>
        </div>
        <div className="px-4 pt-4 empty:hidden sm:px-8 xl:px-10"><AccountNotice onVerifyIdentity={() => router.push("/rp-manager/account#identity")} /></div>
        <div className="w-full">{children}</div>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 flex overflow-x-auto border-t border-line bg-panel/95 backdrop-blur md:hidden" aria-label={t("manager.title")}>
        {navItems.filter((item) => canSee(place, item.view)).map((item) => (
          <Link key={item.labelKey} href={item.view ? `/rp-manager#${item.view}` : "/rp-manager"} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); goToView(item.view, pathname, router.push); if (!item.view) setHash(""); }} className={cn("flex min-w-[64px] flex-1 flex-col items-center gap-1 py-2.5 text-[11px]", pathname === "/rp-manager" && activeKey(item.view) ? "text-accent-strong" : "text-mute")}>
            <item.icon className="h-5 w-5" aria-hidden />
            {t(`${item.labelKey}_short`)}
          </Link>
        ))}
        <button type="button" onClick={switchAccount} className="flex min-w-[64px] flex-1 flex-col items-center gap-1 py-2.5 text-[11px] text-mute"><Repeat className="h-5 w-5" aria-hidden />{t("common.switch_account_short")}</button>
      </nav>
    </div>
  );
}
