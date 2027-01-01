"use client";

import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Inbox, KeyRound, Plus, Pause, Play, ScanLine, Store, Warehouse } from "lucide-react";
import { ConsoleLink } from "@/components/shell/ConsoleLink";
import { NotCurrent, needsCurrent } from "@/components/console/NotCurrent";
import { ExpectedParcels } from "@/components/console/ExpectedParcels";
import { PoolingLink } from "@/components/ui/pooling-link";
import { FleetPanel } from "@/components/console/FleetPanel";
import { TeamPanel } from "@/components/console/TeamPanel";
import { ShipmentsPanel } from "@/components/console/ShipmentsPanel";
import { UnretrievedParcels } from "@/components/console/UnretrievedParcels";
import { HandoverDialog, type HandoverMode } from "@/components/console/HandoverDialog";
import { ParcelDeskDialog, type DeskTab } from "@/components/parcel/ParcelDeskDialog";
import { HoursEditor } from "@/components/console/HoursEditor";
import { CapacityDialog } from "@/components/console/CapacityDialog";
import { ClosureNotice } from "@/components/console/ClosureNotice";
import { PlaceRoleTag } from "@/components/console/PlaceRoleTag";
import { VisualsPanel } from "@/components/console/VisualsPanel";
import { ParcelTable } from "@/components/console/ParcelTable";
import { PointCard } from "@/components/console/PointCard";
import { PricingForm } from "@/components/console/PricingForm";
import { EASE, Stagger, StaggerItem } from "@/components/motion/primitives";
import { Occupancy, RelayStatusBadge } from "@/components/relay/RelayStatusBadge";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState, Notice, PageHeader, Panel, Stat, StatRow } from "@/components/ui/layout";
import { AsyncBlock, ErrorState, SkeletonCards, SkeletonLines } from "@/components/ui/states";
import { Tag } from "@/components/ui/status";
import { useAuth } from "@/context/AuthContext";
import { useT } from "@/context/I18nContext";
import { useToast } from "@/hooks/use-toast";
import { errorText } from "@/lib/client/errors";
import { useQuery } from "@/lib/client/use-query";
import { cn } from "@/lib/utils";
import { getExpected, getSchedule, getVisuals, getMe, getParcels, getPricing, getStorage, setPointActive, switchToPoint } from "@/services/managerService";
import { RelayPointStatusBackend, type RelayParcelEntry, type RelayPoint } from "@/types/relayPoint";
import { MANAGER_VIEWS, VIEW_EVENT, type ManagerView } from "@/lib/managerViews";
import { can, canSee } from "@/lib/place";
import { myPlace } from "@/services/teamService";
import type { Place } from "@/types/team";
import { WorkContextBadge } from "@/components/shell/WorkContextBadge";
import { useWorkContext } from "@/lib/client/use-work-context";
import { agencyLabel, organizationLabel } from "@/lib/workContext";

const isView = (v: string): v is ManagerView => (MANAGER_VIEWS as readonly string[]).includes(v);
/** Le rôle à montrer pour un point : celui que le Core donne avec chaque point, sinon (Core plus ancien) celui de la place du point courant. */
function rolePlace(point: RelayPoint, fallback: Place | null | undefined): Place | null {
  if (point.myRole) return { relayPointId: point.id, owner: point.myRole.owner, roles: point.myRole.roles, permissions: [] };
  return fallback ?? null;
}

function PointDashboard({ point, current, view, onView, onBack, epoch, onChanged }: { point: RelayPoint; current: boolean; view: ManagerView; onView: (v: ManagerView) => void; onBack: () => void; epoch: number; onChanged: () => void }) {
  const t = useT();
  const { toast } = useToast();
  const approved = point.status === RelayPointStatusBackend.APPROVED;
  const [modal, setModal] = useState<{ mode: HandoverMode; tracking?: string; code?: string } | null>(null);
  const [toggling, setToggling] = useState(false);
  const [capacityOpen, setCapacityOpen] = useState(false);
  const [desk, setDesk] = useState<{ parcelId: string; label: string; tab: DeskTab } | null>(null);
  // ce que l'appelant est sur ce point (propriétaire, gestionnaire, opérateur, chauffeur) : seul le Core décide, ceci masque
  const place = useQuery(() => myPlace(), [point.id, epoch, current]);
  // Un membre sans le droit de lire le point (le chauffeur) ne déclenche pas des lectures que le Core refusera.
  const canRead = canSee(current ? place.data : null, "stock");
  // Mettre en pause et changer la capacité sont au propriétaire ; sans réponse sur la place, tout reste visible (le Core refuse).
  const isOwner = !current || !place.data || place.data.owner;
  const parcels = useQuery(() => (canRead ? getParcels(point.id) : Promise.resolve([] as RelayParcelEntry[])), [point.id, epoch, approved, canRead], { key: `parcels:${point.id}`, staleMs: 10_000, offline: true });
  const storage = useQuery(() => getStorage(point.id), [point.id, epoch, approved, view === "stock"], { key: `storage:${point.id}`, staleMs: 10_000, offline: true });
  const expected = useQuery(() => getExpected(point.id), [point.id, epoch, view === "expected"], { key: `expected:${point.id}`, staleMs: 10_000, offline: true });
  const hours = useQuery(() => getSchedule(point.id), [point.id, epoch, view === "hours"], { key: `schedule:${point.id}`, staleMs: 60_000, offline: true });
  const visuals = useQuery(() => getVisuals(point.id), [point.id, epoch, view === "hours"], { key: `visuals:${point.id}`, staleMs: 60_000, offline: true });
  const pricing = useQuery(() => getPricing(point.id), [point.id, epoch, view === "pricing" || view === "unretrieved"], { key: `pricing:${point.id}`, staleMs: 60_000, offline: true });
  const copyDate = [parcels.savedAt, storage.savedAt, expected.savedAt, hours.savedAt, pricing.savedAt].filter((d): d is number => d !== null).sort((a, b) => a - b)[0] ?? null;
  const visibleViews = MANAGER_VIEWS.filter((v) => canSee(current ? place.data : null, v));

  // La vue demandée (« Colis en stock » par défaut) n'est pas à la portée de ce rôle : on ouvre la première qui l'est.
  useEffect(() => {
    if (current && place.data && visibleViews.length > 0 && !visibleViews.includes(view)) onView(visibleViews[0]);
  }, [current, place.data, view]); // eslint-disable-line react-hooks/exhaustive-deps

  const atHub = (parcels.data ?? []).filter((p: RelayParcelEntry) => p.status === "AT_HUB");
  const paused = point.isActive === false;

  async function toggle() {
    setToggling(true);
    try {
      await setPointActive(point.id, paused);
      toast({ title: paused ? t("manager.toggle.reopened") : t("manager.toggle.paused") });
      onChanged();
    } catch (e) {
      toast({ title: t("manager.toggle.failed"), description: errorText(e), variant: "destructive" });
    } finally { setToggling(false); }
  }

  return (
    <motion.div key={point.id} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.3, ease: EASE }}>
      <button type="button" onClick={onBack} className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-mute hover:text-ink"><ArrowLeft size={15} aria-hidden />{t("manager.back")}</button>
      {copyDate !== null && (
        <p role="status" data-testid="stale-copy" className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
          {t("manager.offline_copy", { date: new Date(copyDate).toLocaleString() })}
        </p>
      )}
      <PageHeader
        eyebrow={<span className="inline-flex items-center gap-2"><Tag className="normal-case tracking-normal">{t(`apply.type.${point.type}`)}</Tag>{current && <Tag tone="info" className="normal-case tracking-normal">{t("manager.point.current")}</Tag>}<PlaceRoleTag place={rolePlace(point, current ? place.data : null)} /></span>}
        title={point.name}
        description={[point.address, point.city].filter(Boolean).join(", ")}
        actions={
          <>
            <RelayStatusBadge status={point.status} />
            {approved && isOwner && (
              <Button variant="outline" onClick={toggle} loading={toggling}>{paused ? <Play /> : <Pause />}{paused ? t("manager.toggle.reopen") : t("manager.toggle.pause")}</Button>
            )}
            {current && isOwner && <Button variant="outline" onClick={() => setCapacityOpen(true)}><Warehouse />{t("manager.capacity.edit")}</Button>}
          </>
        }
      />

      {!approved && (
        <div className="mb-6">
          <Notice tone={point.status === RelayPointStatusBackend.PENDING ? "info" : "warn"} title={t(`manager.state.${point.status}.title`)}>{t(`manager.state.${point.status}.text`)}</Notice>
        </div>
      )}
      {approved && paused && <div className="mb-6"><Notice tone="warn" title={t("manager.paused.title")}>{t("manager.paused.text")}</Notice></div>}
      {approved && <ClosureNotice schedule={hours.data} onOpen={() => onView("hours")} />}

      <CapacityDialog pointId={point.id} open={capacityOpen} capacity={point.capacity} held={point.currentLoad} onClose={() => setCapacityOpen(false)} onSaved={onChanged} />

      <StatRow>
        <Stat index={0} label={t("manager.stat.stock")} value={parcels.data ? atHub.length : "—"} hint={t("manager.stat.stock_hint")} accent />
        <Stat index={1} label={t("manager.stat.places")} value={point.freePlaces ?? (point.capacity ? Math.max(point.capacity - point.currentLoad, 0) : "—")} hint={point.capacity ? t("relay.occupancy.count", { used: point.currentLoad, total: point.capacity }) : t("relay.occupancy.unknown")} />
        <Stat index={2} label={t("manager.stat.expected")} value={expected.data ? expected.data.length : "—"} hint={t("manager.stat.expected_hint")} />
        <div className="px-5 py-4"><p className="text-[12px] font-medium uppercase tracking-[0.1em] text-faint">{t("manager.stat.fill")}</p><Occupancy currentLoad={point.currentLoad} capacity={point.capacity} className="mt-4" /></div>
      </StatRow>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label={t("manager.title")} className="relative flex flex-wrap gap-1 rounded-xl border border-line bg-sunken p-1">
          {visibleViews.map((v) => (
            <button key={v} role="tab" aria-selected={view === v} onClick={() => onView(v)} className={cn("relative rounded-lg px-3.5 py-1.5 text-[13.5px] font-medium transition-colors", view === v ? "text-ink" : "text-mute hover:text-ink")}>
              {view === v && <motion.span layoutId="point-tab" className="absolute inset-0 rounded-lg border border-line bg-panel shadow-sm" transition={{ type: "spring", stiffness: 400, damping: 34 }} />}
              <span className="relative">{t(`manager.nav.${v}`)}</span>
            </button>
          ))}
        </div>
        {approved && (
          <div className="flex gap-2">
            <Button onClick={() => setModal({ mode: "deposit" })}><ScanLine />{t("manager.action.deposit")}</Button>
            <Button variant="outline" onClick={() => setModal({ mode: "pickup" })} disabled={atHub.length === 0}><KeyRound />{t("manager.action.pickup")}</Button>
          </div>
        )}
      </div>

      <div className="mt-4">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={view} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25, ease: EASE }}>
            {view === "stock" && (
              <Panel title={t("manager.stock.title")} description={t("manager.stock.text")} flush>
                {!approved ? <EmptyState icon={<Store size={20} aria-hidden />} title={t("manager.stock.not_yet")}>{t("manager.stock.not_yet_text")}</EmptyState> : (
                  <AsyncBlock query={parcels} skeleton={<div className="p-5"><SkeletonLines lines={4} /></div>}>
                    {(list) => <ParcelTable storage={{ entries: storage.data, loading: storage.loading, error: storage.error, reload: storage.reload }} parcels={list} onDeposit={() => setModal({ mode: "deposit" })} onPickup={(p) => setModal({ mode: "pickup", tracking: p.trackingNumber, code: p.trackingCode })} onDesk={(p, tab) => setDesk({ parcelId: p.trackingNumber, label: `${t("parcel.desk.parcel")} ${p.trackingNumber.slice(0, 8)}…`, tab })} />}
                  </AsyncBlock>
                )}
              </Panel>
            )}
            {view === "unretrieved" && (
              <Panel title={t("unretrieved.title")} description={t("unretrieved.text")} flush>
                {!approved ? <EmptyState icon={<Store size={20} aria-hidden />} title={t("manager.stock.not_yet")}>{t("manager.stock.not_yet_text")}</EmptyState> : (
                  <AsyncBlock query={parcels} skeleton={<div className="p-5"><SkeletonLines lines={4} /></div>}>
                    {(list) => <UnretrievedParcels parcels={list} pricing={pricing.data ?? null} onPickup={(p) => setModal({ mode: "pickup", tracking: p.trackingNumber, code: p.trackingCode })} onDesk={(p, tab) => setDesk({ parcelId: p.trackingNumber, label: `${t("parcel.desk.parcel")} ${p.trackingNumber.slice(0, 8)}…`, tab })} />}
                  </AsyncBlock>
                )}
              </Panel>
            )}
            {view === "shipments" && (
              <ShipmentsPanel point={point} enabled={approved} epoch={epoch} onChanged={onChanged} canCreate={can(current ? place.data : null, "relay-point-shipment:create")} canSelect={can(current ? place.data : null, "relay-point-shipment:select")} />
            )}
            {view === "fleet" && (
              <FleetPanel point={point} enabled={approved} epoch={epoch} onSwitched={onChanged} />
            )}
            {view === "team" && (
              <TeamPanel point={point} enabled={approved} epoch={epoch} place={current ? place.data ?? null : null} onSwitched={onChanged} />
            )}
            {view === "expected" && (
              <div className="space-y-3">
              <PoolingLink />
              <Panel title={t("manager.expected.title")} description={t("manager.expected.text")} flush>
                {expected.error && needsCurrent(expected.error) ? <NotCurrent point={point} onSwitched={onChanged} /> : (
                  <AsyncBlock query={expected} skeleton={<div className="p-5"><SkeletonLines lines={3} /></div>}>{(list) => <ExpectedParcels items={list} onDesk={(p, tab) => setDesk({ parcelId: p.deliveryNeedId, label: p.title || t("manager.expected.untitled"), tab })} />}</AsyncBlock>
                )}
              </Panel>
              </div>
            )}
            {view === "hours" && (
              hours.error && needsCurrent(hours.error) ? <Panel title={t("manager.hours.title")} flush><NotCurrent point={point} onSwitched={onChanged} /></Panel> : (
                <div className="space-y-6">
                  <AsyncBlock query={hours} skeleton={<SkeletonLines lines={6} />}>{(list) => <HoursEditor pointId={point.id} initial={list} onChanged={onChanged} />}</AsyncBlock>
                  <AsyncBlock query={visuals} skeleton={<SkeletonLines lines={4} />}>{(v) => <VisualsPanel pointId={point.id} initial={v} onChanged={onChanged} />}</AsyncBlock>
                </div>
              )
            )}
            {view === "pricing" && (
              <AsyncBlock query={pricing} skeleton={<SkeletonLines lines={4} />}>{(policy) => <PricingForm pointId={point.id} initial={policy} />}</AsyncBlock>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <HandoverDialog mode={modal?.mode ?? null} trackingNumber={modal?.tracking} trackingCode={modal?.code} relayPointId={point.id} onClose={() => setModal(null)} onDone={() => { parcels.reload(); onChanged(); }}
        onMessages={(tracking) => { setModal(null); setDesk({ parcelId: tracking, label: `${t("parcel.desk.parcel")} ${tracking.slice(0, 8)}…`, tab: "messages" }); }} />
      <ParcelDeskDialog target={desk} relayPointId={point.id} onClose={() => setDesk(null)} />
    </motion.div>
  );
}

export default function ManagerPage() {
  const t = useT();
  const { user } = useAuth();
  const [epoch, setEpoch] = useState(0);
  const me = useQuery(getMe, [epoch]);
  // Le rôle de la personne sur le point où sa session travaille (le Core ne le dit que pour celui-là).
  const myRole = useQuery(() => myPlace(), [epoch, me.data?.currentRelayPointId]);
  const work = useWorkContext();
  const [pointId, setPointId] = useState<string | null>(null);
  const [view, setView] = useState<ManagerView>("stock");
  // Un onglet du menu a été choisi (adresse #stock…) : même sans point relais, la page de l'onglet s'affiche et dit pourquoi elle est vide.
  const [tabAsked, setTabAsked] = useState(false);

  // Le fragment d'adresse (#stock, #expected…) choisit la vue ; la barre latérale y renvoie.
  useEffect(() => {
    const read = () => { const h = window.location.hash.replace("#", ""); if (isView(h)) { setView(h); setTabAsked(true); setPointId((p) => p ?? "auto"); } };
    read();
    // « Mes points » (adresse sans ancre) ramène à la liste des points.
    const back = () => { if (!window.location.hash) { setPointId(null); setTabAsked(false); } else read(); };
    window.addEventListener("hashchange", back);
    window.addEventListener(VIEW_EVENT, back);
    return () => { window.removeEventListener("hashchange", back); window.removeEventListener(VIEW_EVENT, back); };
  }, []);

  const points = me.data?.relayPoints ?? [];
  // Sans point, le texte d'accueil dit dans quelle organisation et quelle agence la personne travaille et ce qu'il reste à faire.
  const emptyText = !work.hasOrganization
    ? t("manager.empty.text")
    : work.hasAgency
      ? t("manager.empty.text_context", { organization: organizationLabel(work, user?.organizationId), agency: agencyLabel(work, user?.agencyId) })
      : t("manager.empty.text_org", { organization: organizationLabel(work, user?.organizationId) });
  const resolvedId = pointId === "auto" ? me.data?.currentRelayPointId ?? points[0]?.id ?? null : pointId;
  const selected = points.find((p) => p.id === resolvedId) ?? null;
  const pick = useCallback((id: string | null) => { setPointId(id); if (!id && window.location.hash) { history.replaceState(null, "", window.location.pathname); window.dispatchEvent(new Event(VIEW_EVENT)); } }, []);
  const changeView = (v: ManagerView) => { setView(v); history.replaceState(null, "", `#${v}`); window.dispatchEvent(new Event(VIEW_EVENT)); };
  const reload = () => { setEpoch((e) => e + 1); };

  const totals = useMemo(() => ({
    used: points.reduce((s, p) => s + p.currentLoad, 0),
    cap: points.reduce((s, p) => s + p.capacity, 0),
    active: points.filter((p) => p.status === RelayPointStatusBackend.APPROVED && p.isActive !== false).length,
  }), [points]);

  return (
    <div className="p-4 sm:p-8 xl:p-10">
      <AnimatePresence mode="wait" initial={false}>
        {selected ? (
          <PointDashboard key={selected.id} point={selected} current={selected.id === me.data?.currentRelayPointId} view={view} onView={changeView} onBack={() => pick(null)} epoch={epoch} onChanged={reload} />
        ) : tabAsked && me.data !== undefined && points.length === 0 ? (
          <motion.div key="no-point" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.3, ease: EASE }}>
            <PageHeader eyebrow={t("manager.eyebrow")} title={t(`manager.nav.${view}`)} description={t("manager.noview.text")} />
            <WorkContextBadge variant="panel" className="mb-4" />
            <div className="rounded-xl border border-dashed border-line bg-panel">
              <EmptyState icon={<Inbox size={20} aria-hidden />} title={t("manager.noview.title")}
                action={<div className="flex flex-wrap justify-center gap-2">
                  <Link href="/relay-points/postuler" className={buttonVariants()}><Plus />{t("manager.apply")}</Link>
                  <Link href="/rp-manager" onClick={(e) => { e.preventDefault(); history.pushState(null, "", "/rp-manager"); window.dispatchEvent(new Event(VIEW_EVENT)); }} className={buttonVariants({ variant: "outline" })}>{t("manager.nav.my_points")}</Link>
                </div>} />
            </div>
          </motion.div>
        ) : tabAsked && me.error && me.data === undefined ? (
          <motion.div key="no-data" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <PageHeader eyebrow={t("manager.eyebrow")} title={t(`manager.nav.${view}`)} />
            <ErrorState error={me.error} onRetry={me.reload} retrying={me.loading} />
          </motion.div>
        ) : (
          <motion.div key="overview" initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 24 }} transition={{ duration: 0.3, ease: EASE }}>
            <PageHeader
              eyebrow={t("manager.eyebrow")}
              title={me.data?.fullName || t("manager.title")}
              description={t("manager.intro")}
              actions={<Link href="/relay-points/postuler" className={cn(buttonVariants({ variant: points.length ? "outline" : "default" }))}><Plus />{points.length ? t("manager.new_point") : t("manager.apply")}</Link>}
            />
            {me.data === undefined ? (
              me.error ? <ErrorState error={me.error} onRetry={me.reload} retrying={me.loading} /> : <SkeletonCards count={3} />
            ) : points.length === 0 ? (
              <div className="grid gap-4">
                <WorkContextBadge variant="panel" />
                {!user?.agencyId && (
                  <Notice tone="info" title={t("console.need.title")} action={<ConsoleLink />}>{t("console.need.text")}</Notice>
                )}
              <div className="rounded-xl border border-dashed border-line bg-panel">
                <EmptyState icon={<Inbox size={20} aria-hidden />} title={t("manager.empty.title")} action={<Link href="/relay-points/postuler" className={buttonVariants()}><Plus />{t("manager.apply")}</Link>}>{emptyText}</EmptyState>
              </div>
              </div>
            ) : (
              <>
                <StatRow>
                  <Stat index={0} label={t("manager.overview.points")} value={points.length} accent />
                  <Stat index={1} label={t("manager.overview.active")} value={totals.active} hint={t("manager.overview.active_hint")} />
                  <Stat index={2} label={t("manager.overview.capacity")} value={totals.cap ? `${totals.used}/${totals.cap}` : "—"} hint={t("manager.overview.capacity_hint")} />
                  <Stat index={3} label={t("manager.overview.pending")} value={points.filter((p) => p.status === RelayPointStatusBackend.PENDING).length} hint={t("manager.overview.pending_hint")} />
                </StatRow>
                <h2 className="mb-3 mt-8 text-[14.5px] font-semibold text-ink">{t("manager.points")}</h2>
                <Stagger className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {points.map((p) => (
                    <StaggerItem key={p.id}><PointCard point={p} current={p.id === me.data?.currentRelayPointId} place={rolePlace(p, p.id === me.data?.currentRelayPointId ? myRole.data : null)} onOpen={() => pick(p.id)} /></StaggerItem>
                  ))}
                </Stagger>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
