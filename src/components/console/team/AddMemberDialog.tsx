"use client";

import { useEffect, useState } from "react";
import { Search, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, NativeSelect } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/layout";
import { NoResults, SkeletonLines } from "@/components/ui/states";
import { driverName } from "@/components/console/fleet/AssignDriverDialog";
import { useT } from "@/context/I18nContext";
import { useToast } from "@/hooks/use-toast";
import { codedErrorText } from "@/lib/client/coded-errors";
import { useDebounced } from "@/lib/client/use-query";
import { cn } from "@/lib/utils";
import { searchDrivers } from "@/services/fleetService";
import { addMember } from "@/services/teamService";
import type { DriverCandidate } from "@/types/fleet";
import { CONTRACTS, TEAM_ROLES, type Contract, type TeamRole } from "@/types/team";

/**
 * Ajouter quelqu'un à l'équipe : un gestionnaire ou un opérateur de guichet se désigne par l'e-mail de son compte
 * TiiBnTick ; un chauffeur se choisit dans la liste des livreurs agréés (jamais d'identifiant à taper) avec son contrat.
 * Un gestionnaire ne peut pas nommer un autre gestionnaire : le choix lui est retiré, le Core refuse de toute façon.
 */
export function AddMemberDialog({ open, pointId, owner, onClose, onDone }: { open: boolean; pointId: string; owner: boolean; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const { toast } = useToast();
  const roles = TEAM_ROLES.filter((r) => owner || r !== "RELAY_POINT_MANAGER");
  const [role, setRole] = useState<TeamRole>("RELAY_OPERATOR");
  const [email, setEmail] = useState("");
  const [contract, setContract] = useState<Contract>("INDEPENDENT");
  const [q, setQ] = useState("");
  const query = useDebounced(q.trim(), 350);
  const [found, setFound] = useState<DriverCandidate[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<DriverCandidate | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const driver = role === "RELAY_POINT_DRIVER";

  useEffect(() => { if (open) { setRole("RELAY_OPERATOR"); setEmail(""); setContract("INDEPENDENT"); setQ(""); setFound(null); setChosen(null); setError(null); setSearchError(null); } }, [open]);
  useEffect(() => {
    if (!open || !driver || query.length < 2) { setFound(null); return; }
    let live = true;
    setFound(null); setSearchError(null);
    searchDrivers(pointId, query).then((r) => live && setFound(r), (e) => live && setSearchError(codedErrorText(e, t, "team.error", t("team.add.search_failed"))));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, open, driver, pointId]);

  const ready = driver ? chosen !== null : /\S+@\S+\.\S+/.test(email.trim());

  async function confirm() {
    if (!ready || busy) return;
    setBusy(true); setError(null);
    try {
      const member = await addMember(pointId, driver
        ? { driverId: chosen!.id, roleCode: role, contractType: contract }
        : { email: email.trim(), roleCode: role });
      toast({ title: t("team.add.done"), description: [member.firstName, member.lastName].filter(Boolean).join(" ") || t(`team.role.${role}`) });
      onDone(); onClose();
    } catch (err) {
      setError(codedErrorText(err, t, "team.error", t("team.add.failed")));
    } finally { setBusy(false); }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent>
        <div className="grid gap-5">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-serif text-[24px] font-normal"><UserPlus size={20} className="text-accent-strong" aria-hidden />{t("team.add.title")}</DialogTitle>
            <DialogDescription>{t("team.add.text")}</DialogDescription>
          </DialogHeader>
          <Field label={t("team.add.role")} hint={t(`team.role.${role}.hint`)}>
            <NativeSelect value={role} onChange={(e) => { setRole(e.target.value as TeamRole); setChosen(null); setError(null); }}>
              {roles.map((r) => <option key={r} value={r}>{t(`team.role.${r}`)}</option>)}
            </NativeSelect>
          </Field>
          {driver ? (
            <>
              <Field label={t("team.add.contract")} hint={t("team.add.contract_hint")}>
                <NativeSelect value={contract} onChange={(e) => setContract(e.target.value as Contract)}>
                  {CONTRACTS.map((c) => <option key={c} value={c}>{t(`team.contract.${c}`)}</option>)}
                </NativeSelect>
              </Field>
              <Field label={t("team.add.search")} hint={t("team.add.search_hint")}>
                <div className="relative">
                  <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" aria-hidden />
                  <Input value={q} onChange={(e) => { setQ(e.target.value); setChosen(null); }} className="pl-9" />
                </div>
              </Field>
              <div className="min-h-[96px]" aria-live="polite">
                {query.length < 2 ? (
                  <p className="py-4 text-center text-[13px] text-faint">{t("team.add.type_more")}</p>
                ) : searchError ? (
                  <Notice tone="bad">{searchError}</Notice>
                ) : found === null ? (
                  <SkeletonLines lines={3} />
                ) : found.length === 0 ? (
                  <NoResults query={query} onClear={() => setQ("")} />
                ) : (
                  <ul className="grid gap-2" role="listbox" aria-label={t("team.add.search")}>
                    {found.map((d) => (
                      <li key={d.id}>
                        <button type="button" role="option" aria-selected={chosen?.id === d.id} onClick={() => setChosen(d)}
                          className={cn("flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition-colors", chosen?.id === d.id ? "border-accent bg-accent-soft/60" : "border-line hover:bg-sunken")}>
                          <span className="truncate text-[14px] font-medium text-ink">{driverName(d) || t("fleet.driver.unnamed")}</span>
                          <span className="text-[12.5px] text-mute">{t("fleet.assign.deliveries", { n: d.totalDeliveries ?? 0 })}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          ) : (
            <Field label={t("team.add.email")} hint={t("team.add.email_hint")}>
              <Input type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
            </Field>
          )}
          {error && <Notice tone="bad" title={t("team.add.failed")}>{error}</Notice>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>{t("common.cancel")}</Button>
            <Button onClick={confirm} loading={busy} disabled={!ready}>{t("team.add.cta")}</Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
