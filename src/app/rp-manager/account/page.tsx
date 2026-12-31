"use client";

import { displayName, realEmail } from "@/lib/identity";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { DataRightsCard } from "@/components/account/DataRightsCard";
import { IdentityCard } from "@/components/account/IdentityCard";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import UserAvatar from "@/components/profile/UserAvatar";
import { ThemeToggle } from "@/components/theme-toggle";
import { DescriptionList, PageHeader, Panel } from "@/components/ui/layout";
import { useAuth } from "@/context/AuthContext";
import { useT } from "@/context/I18nContext";

/** « Mon profil » et « Paramètres » du menu du compte : identité (lecture) puis langue et thème. */
export default function AccountPage() {
  const t = useT();
  const { user } = useAuth();

  // « Paramètres » arrive avec #settings : la section visée se place sous les yeux.
  useEffect(() => {
    const id = window.location.hash.replace("#", "");
    if (id === "settings" || id === "identity") document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  if (!user) return null;
  const name = displayName(user);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6 sm:px-8">
      <Link href="/rp-manager" className="inline-flex items-center gap-1.5 text-[13px] text-mute hover:text-ink"><ArrowLeft className="h-3.5 w-3.5" aria-hidden />{t("account.back")}</Link>
      <PageHeader title={t("account.title")} />

      <section id="profile" aria-labelledby="profile-title" className="scroll-mt-20">
        <Panel title={<span id="profile-title">{t("account.profile_title")}</span>} description={t("account.profile_desc")}>
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
            <div className="space-y-2">
              <UserAvatar className="size-20" />
              <p className="max-w-[10rem] text-[11.5px] leading-snug text-faint">{t("account.photo_hint")}</p>
            </div>
            <DescriptionList className="flex-1" items={[
              { label: t("account.name"), value: name },
              { label: t("account.email"), value: realEmail(user.email) || "—" },
              { label: t("account.phone"), value: user.phone || "—" },
            ]} />
          </div>
        </Panel>
      </section>

      <section id="identity" aria-label={t("account.identity.title")} className="scroll-mt-20">
        <IdentityCard />
      </section>

      <section id="data" aria-label={t("account.data.title")} className="scroll-mt-20">
        <DataRightsCard />
      </section>

      <section id="settings" aria-labelledby="settings-title" className="scroll-mt-20">
        <Panel title={<span id="settings-title">{t("account.settings_title")}</span>} description={t("account.settings_desc")}>
          <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
            <div className="flex items-center gap-3"><span className="text-[13px] text-mute">{t("common.language")}</span><LanguageSwitcher /></div>
            <div className="flex items-center gap-3"><span className="text-[13px] text-mute">{t("account.theme")}</span><ThemeToggle /></div>
          </div>
        </Panel>
      </section>
    </div>
  );
}
