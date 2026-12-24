"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Plus, Repeat, UserMinus, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { AddMemberDialog } from "@/components/console/team/AddMemberDialog";
import { MemberActionDialog, type MemberAction } from "@/components/console/team/MemberActionDialog";
import { NotCurrent, needsCurrent } from "@/components/console/NotCurrent";
import { EASE } from "@/components/motion/primitives";
import { Button } from "@/components/ui/button";
import { EmptyState, Panel } from "@/components/ui/layout";
import { AsyncBlock, SkeletonLines } from "@/components/ui/states";
import { Tag } from "@/components/ui/status";
import { useT } from "@/context/I18nContext";
import { useQuery } from "@/lib/client/use-query";
import { can } from "@/lib/place";
import { listTeam } from "@/services/teamService";
import type { RelayPoint } from "@/types/relayPoint";
import type { Place, TeamMember } from "@/types/team";

/**
 * L'équipe du point relais : gestionnaires, opérateurs de guichet, chauffeurs. Le propriétaire gère tout ; un gestionnaire
 * gère les opérateurs et les chauffeurs, jamais les gestionnaires (les boutons n'y sont pas, et le Core refuse de toute façon).
 */
export function TeamPanel({ point, enabled, epoch, place, onSwitched }: { point: RelayPoint; enabled: boolean; epoch: number; place: Place | null; onSwitched: () => void }) {
  const t = useT();
  const pointId = point.id;
  const team = useQuery(() => listTeam(pointId), [pointId, epoch, enabled], { key: `team:${pointId}` });
  const [adding, setAdding] = useState(false);
  const [acting, setActing] = useState<{ action: MemberAction; member: TeamMember } | null>(null);
  const manage = can(place, "relay-point-team:manage");
  const owner = place?.owner ?? false;
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const m of team.data ?? []) c[m.roleCode] = (c[m.roleCode] ?? 0) + 1;
    return c;
  }, [team.data]);
  const touchable = (m: TeamMember) => manage && (owner || m.roleCode !== "RELAY_POINT_MANAGER");

  return (
    <>
      <Panel
        title={t("team.title")}
        description={t("team.text")}
        flush
        actions={enabled && manage ? <Button onClick={() => setAdding(true)}><Plus />{t("team.add.cta")}</Button> : undefined}
      >
        {!enabled ? (
          <EmptyState icon={<Users size={20} aria-hidden />} title={t("team.not_yet")}>{t("team.not_yet_text")}</EmptyState>
        ) : team.error && needsCurrent(team.error) ? (
          <NotCurrent point={point} onSwitched={onSwitched} />
        ) : (
          <AsyncBlock query={team} skeleton={<div className="p-5"><SkeletonLines lines={3} /></div>}>
            {(list) => list.length === 0 ? (
              <EmptyState icon={<Users size={20} aria-hidden />} title={t("team.empty.title")} action={manage ? <Button onClick={() => setAdding(true)}><Plus />{t("team.add.cta")}</Button> : undefined}>
                {t("team.empty.text")}
              </EmptyState>
            ) : (
              <div>
                <p className="border-b border-hair px-5 py-3 text-[12.5px] text-mute">
                  {(["RELAY_POINT_MANAGER", "RELAY_OPERATOR", "RELAY_POINT_DRIVER"] as const).map((r) => `${t(`team.role.${r}.plural`)} ${counts[r] ?? 0}`).join(" · ")}
                </p>
                <ul className="grid gap-px bg-hair">
                  <AnimatePresence initial={false}>
                    {list.map((m) => (
                      <motion.li key={m.id} layout initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease: EASE }} className="bg-panel">
                        <MemberRow member={m} editable={touchable(m)} onAct={(action) => setActing({ action, member: m })} />
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </ul>
              </div>
            )}
          </AsyncBlock>
        )}
      </Panel>
      <AddMemberDialog open={adding} pointId={pointId} owner={owner} onClose={() => setAdding(false)} onDone={team.reload} />
      <MemberActionDialog action={acting?.action ?? null} member={acting?.member ?? null} pointId={pointId} owner={owner} onClose={() => setActing(null)} onDone={team.reload} />
    </>
  );
}

function MemberRow({ member: m, editable, onAct }: { member: TeamMember; editable: boolean; onAct: (a: MemberAction) => void }) {
  const t = useT();
  const name = [m.firstName, m.lastName].filter(Boolean).join(" ") || t("team.unnamed");
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-3">
          <span className="truncate text-[15px] font-medium text-ink">{name}</span>
          <Tag className="normal-case tracking-normal">{t(`team.role.${m.roleCode}`)}</Tag>
          {m.roleCode === "RELAY_POINT_DRIVER" && m.contractType && <Tag className="normal-case tracking-normal">{t(`team.contract.${m.contractType}`)}</Tag>}
        </div>
        {m.source === "FLEET" && <p className="mt-1 text-[13px] text-mute">{t("team.from_fleet")}</p>}
      </div>
      {editable && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => onAct("role")}><Repeat />{t("team.action.role.cta")}</Button>
          <Button size="sm" variant="ghost" onClick={() => onAct("revoke")}><UserMinus />{t("team.action.revoke.menu")}</Button>
        </div>
      )}
    </div>
  );
}
