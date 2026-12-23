"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, NativeSelect } from "@/components/ui/field";
import { Notice } from "@/components/ui/layout";
import { useT } from "@/context/I18nContext";
import { useToast } from "@/hooks/use-toast";
import { codedErrorText } from "@/lib/client/coded-errors";
import { changeRole, revokeMember } from "@/services/teamService";
import { TEAM_ROLES, type TeamMember, type TeamRole } from "@/types/team";

export type MemberAction = "role" | "revoke";

const display = (m: TeamMember | null) => [m?.firstName, m?.lastName].filter(Boolean).join(" ");

/**
 * Changer le rôle d'un membre, ou le retirer de l'équipe. Le retrait est présenté comme tel (bouton d'alerte, jamais le
 * bouton principal) ; rien n'est rejoué : l'erreur reste dans la fenêtre.
 */
export function MemberActionDialog({ action, member, pointId, owner, onClose, onDone }: { action: MemberAction | null; member: TeamMember | null; pointId: string; owner: boolean; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const { toast } = useToast();
  const [role, setRole] = useState<TeamRole>("RELAY_OPERATOR");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const roles = TEAM_ROLES.filter((r) => owner || r !== "RELAY_POINT_MANAGER");
  useEffect(() => { if (action && member) { setRole(member.roleCode); setError(null); } }, [action, member]);
  const name = display(member) || t("team.unnamed");

  async function run() {
    if (!action || !member || busy) return;
    setBusy(true); setError(null);
    try {
      if (action === "revoke") await revokeMember(pointId, member.id);
      else await changeRole(pointId, member.id, role, role === "RELAY_POINT_DRIVER" ? member.contractType ?? "INDEPENDENT" : undefined);
      toast({ title: t(`team.action.${action}.done`), description: name });
      onDone(); onClose();
    } catch (err) {
      setError(codedErrorText(err, t, "team.error", t("team.action.failed")));
    } finally { setBusy(false); }
  }

  return (
    <Dialog open={action !== null} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent>
        <div className="grid gap-5">
          <DialogHeader>
            <DialogTitle className="font-serif text-[24px] font-normal">{action ? t(`team.action.${action}.title`) : ""}</DialogTitle>
            <DialogDescription>{action ? t(`team.action.${action}.text`, { name }) : ""}</DialogDescription>
          </DialogHeader>
          {action === "role" && (
            <Field label={t("team.add.role")} hint={t(`team.role.${role}.hint`)}>
              <NativeSelect value={role} onChange={(e) => setRole(e.target.value as TeamRole)}>
                {roles.map((r) => <option key={r} value={r}>{t(`team.role.${r}`)}</option>)}
              </NativeSelect>
            </Field>
          )}
          {error && <Notice tone="bad" title={t("team.action.failed")}>{error}</Notice>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>{t("common.cancel")}</Button>
            <Button onClick={run} loading={busy} variant={action === "revoke" ? "destructive" : "default"} disabled={action === "role" && member?.roleCode === role}>
              {action ? t(`team.action.${action}.cta`) : ""}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
