"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import ApplyWizard from "@/components/relay/ApplyWizard";
import { PublicShell } from "@/components/shell/PublicShell";
import { PageHeader } from "@/components/ui/layout";
import { useT } from "@/context/I18nContext";

export default function PostulerPage() {
  const t = useT();
  return (
    <PublicShell width="max-w-5xl">
      <Link href="/relay-points" className="mb-5 inline-flex items-center gap-1.5 text-[13px] text-mute hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden />
        {t("common.back")}
      </Link>
      <PageHeader eyebrow={t("apply.eyebrow")} title={t("apply.title")} description={t("apply.subtitle")} />
      <ApplyWizard />
    </PublicShell>
  );
}
