"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { ThemeToggle } from "@/components/theme-toggle";
import { WorkContextBadge } from "@/components/shell/WorkContextBadge";
import { Brand } from "@/components/ui/brand";
import { buttonVariants } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { useT } from "@/context/I18nContext";
import { cn } from "@/lib/utils";

/** Cadre des pages publiques (recherche d'un point, détail, candidature) : barre de marque, langue, thème, compte. */
export function PublicShell({ children, width = "max-w-[1760px]" }: { children: ReactNode; width?: string }) {
  const t = useT();
  const { user } = useAuth();
  return (
    <div className="min-h-screen bg-paper">
      <header className="sticky top-0 z-30 border-b border-line bg-paper/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1760px] items-center gap-3 px-5 sm:px-8 xl:px-14">
          <Link href="/" aria-label={t("landing.nav.home")}><Brand tag={t("brand.tag")} /></Link>
          <div className="ml-auto flex min-w-0 items-center gap-1.5">
            <WorkContextBadge />
            <LanguageSwitcher />
            <ThemeToggle />
            {user ? (
              <Link href="/rp-manager" className={cn(buttonVariants({ size: "sm" }))}>{t("landing.nav.space")}</Link>
            ) : (
              <Link href="/login" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>{t("landing.nav.login")}</Link>
            )}
          </div>
        </div>
      </header>
      <main className={cn("mx-auto w-full px-5 py-8 sm:px-8 xl:px-14", width)}>{children}</main>
    </div>
  );
}
