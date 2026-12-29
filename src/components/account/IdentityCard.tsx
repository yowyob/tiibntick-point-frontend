"use client";

import { BadgeCheck } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, NativeSelect } from "@/components/ui/field";
import { Panel } from "@/components/ui/layout";
import { ErrorState, SkeletonLines } from "@/components/ui/states";
import { Tag } from "@/components/ui/status";
import { useAccount } from "@/context/AccountContext";
import { useT } from "@/context/I18nContext";
import { errorStatus } from "@/lib/client/errors";
import { IDENTITY_DOCUMENT_TYPES, submitIdentityDocument, type IdentityDocumentType } from "@/services/accountService";

const MAX_BYTES = 8 * 1024 * 1024;

/**
 * Vérification d'identité de la personne. Une fois vérifiée, le badge « Identité vérifiée » est visible des clients ;
 * une vérification vaut pour tous les profils de la personne. Le Core peut l'exiger pour les opérations de relais.
 */
export function IdentityCard() {
  const t = useT();
  const { account, refresh, loading, error: loadError } = useAccount();
  const file = useRef<HTMLInputElement>(null);
  const [documentType, setDocumentType] = useState<IdentityDocumentType>("NATIONAL_ID");
  const [chosen, setChosen] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!account) {
    // Ni squelette ni erreur en silence : la carte dit où en est la lecture du statut.
    if (loadError) return <Panel title={t("account.identity.title")}><ErrorState error={loadError} onRetry={() => void refresh()} retrying={loading} /></Panel>;
    return <Panel title={t("account.identity.title")}><SkeletonLines lines={3} /></Panel>;
  }
  if (account.partial) return null;
  const status = account.identityStatus;
  const canSubmit = status === "PENDING" || status === "REJECTED";

  const pick = (f: File | null) => {
    setError("");
    if (f && f.size > MAX_BYTES) {
      setChosen(null);
      setError(t("account.identity.too_big", { max: 8 }));
      return;
    }
    setChosen(f);
  };

  const submit = async () => {
    if (!chosen || busy) return;
    setBusy(true);
    setError("");
    try {
      await submitIdentityDocument(chosen, documentType);
      setChosen(null);
      if (file.current) file.current.value = "";
      await refresh();
    } catch (e) {
      // Le fichier choisi reste sélectionné : un second clic est un choix de la personne, rien n'est renvoyé tout seul.
      setError(errorStatus(e) === 413 ? t("account.identity.too_big", { max: 8 }) : t("account.identity.error"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          {status === "VERIFIED" && <BadgeCheck className="h-5 w-5 text-ok" aria-hidden />}
          {t("account.identity.title")}
          <Tag tone={status === "VERIFIED" ? "ok" : status === "REJECTED" ? "bad" : "warn"}>{t(`account.identity.status_${status.toLowerCase()}`)}</Tag>
        </span>
      }
    >
      <div className="space-y-3 text-sm">
        {status === "VERIFIED" && <p>{t("account.identity.verified_help")}</p>}
        {status === "UNDER_REVIEW" && <p>{t("account.identity.under_review_help")}</p>}
        {status === "REJECTED" && <p role="alert" className="text-bad">{t("account.identity.rejected_help", { reason: account.identityRejection || "—" })}</p>}
        {status === "PENDING" && <p className="text-mute">{t("account.identity.pending_help")}</p>}
        {canSubmit && (
          <div className="space-y-3">
            <Field label={t("account.identity.document_type")}>
              <NativeSelect value={documentType} onChange={(e) => setDocumentType(e.target.value as IdentityDocumentType)}>
                {IDENTITY_DOCUMENT_TYPES.map((d) => (
                  <option key={d} value={d}>{t(`account.identity.doc_${d.toLowerCase()}`)}</option>
                ))}
              </NativeSelect>
            </Field>
            <Field label={t("account.identity.file")} hint={t("account.identity.file_hint")} error={error}>
              <input ref={file} type="file" accept="image/*,application/pdf" className="block w-full cursor-pointer text-[13px] text-mute file:mr-3 file:cursor-pointer file:rounded-lg file:border file:border-line file:bg-panel file:px-3 file:py-1.5 file:text-[13px] file:font-medium file:text-ink hover:file:bg-sunken" onChange={(e) => pick(e.target.files?.[0] ?? null)} />
            </Field>
            <Button loading={busy} disabled={!chosen} onClick={submit}>{t("account.identity.submit")}</Button>
          </div>
        )}
      </div>
    </Panel>
  );
}
