"use client";

import { parseAddress } from "@/lib/addressParts";
import { realEmail } from "@/lib/identity";
import { useEffect, useMemo, useState } from "react";
import { PackagePlus, Store } from "lucide-react";
import { PlaceSearch } from "@/components/PlaceSearch";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CheckRow, Field, NativeSelect } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/layout";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/AuthContext";
import { useT } from "@/context/I18nContext";
import { useToast } from "@/hooks/use-toast";
import { errorText } from "@/lib/client/errors";
import { buildPayload, emptyDraft, emptyParty, validate, VEHICLE_CHOICES, type Draft, type Party, type Payment } from "@/lib/shipments/payload";
import { cn } from "@/lib/utils";
import { createShipment, listDispatchDrivers, nearbyRelayPoints, type DispatchDriver } from "@/services/shipmentService";
import type { RelayPoint } from "@/types/relayPoint";

type Who = "mine" | "counter";

/**
 * Un envoi pris au comptoir : le client dépose son colis au point (adresse d'enlèvement = le point), qui le publie pour
 * trouver un livreur — en prix fixe (Go, appariement automatique) ou sur devis (les livreurs proposent, le point choisit).
 * L'envoi est publié au nom du propriétaire du point ; le client du comptoir figure comme expéditeur.
 */
export function NewShipmentDialog({ open, point, onClose, onDone }: { open: boolean; point: RelayPoint; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const { user } = useAuth();
  const { toast } = useToast();
  const [d, setD] = useState<Draft>(emptyDraft);
  const [who, setWho] = useState<Who>("counter");
  const [touched, setTouched] = useState(false);
  const [relays, setRelays] = useState<(RelayPoint & { distanceKm: number })[] | null>(null);
  const [relayMode, setRelayMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // null = pas encore chargés ; [] = aucun livreur (ou rôle sans droit d'affecter) : la section disparaît
  const [drivers, setDrivers] = useState<DispatchDriver[] | null>(null);
  const [driverId, setDriverId] = useState("");

  const mine = (): Party => ({ firstName: user?.firstName ?? "", lastName: user?.lastName ?? "", phone: user?.phone ?? "", email: realEmail(user?.email) });
  useEffect(() => { if (open) { setD(emptyDraft()); setWho("counter"); setTouched(false); setError(null); setRelayMode(false); setRelays(null); setDriverId(""); setDrivers(null); } }, [open]);
  useEffect(() => {
    if (!open || d.mode !== "GO" || drivers) return;
    let live = true;
    listDispatchDrivers(point.id).then((l) => live && setDrivers(l), () => live && setDrivers([]));
    return () => { live = false; };
  }, [open, d.mode, drivers, point.id]);
  useEffect(() => { setD((x) => ({ ...x, shipper: who === "mine" ? mine() : emptyParty() })); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [who]);
  useEffect(() => {
    if (!open || !relayMode || relays || !point.latitude) return;
    let live = true;
    nearbyRelayPoints(point.latitude, point.longitude).then((r) => live && setRelays(r.filter((x) => x.id !== point.id)), () => live && setRelays([]));
    return () => { live = false; };
  }, [open, relayMode, relays, point]);

  const errors = useMemo(() => validate(d), [d]);
  const invalid = Object.keys(errors).length > 0;
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const party = (k: "shipper" | "recipient", f: keyof Party, v: string) => setD((x) => ({ ...x, [k]: { ...x[k], [f]: v } }));
  const parcel = <K extends keyof Draft["parcel"]>(f: K, v: Draft["parcel"][K]) => setD((x) => ({ ...x, parcel: { ...x.parcel, [f]: v } }));
  const err = (k: string) => (touched && errors[k] ? t(`shipment.error.${errors[k]}`) : undefined);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (invalid || busy) return;
    setBusy(true); setError(null);
    try {
      const direct = d.mode === "GO" && driverId ? driverId : undefined;
      const created = await createShipment(point.id, d.mode, buildPayload(d, point), direct);
      toast({ title: t(direct ? "shipment.new.dispatched" : "shipment.new.done"), description: created.trackingCode ?? d.parcel.designation.trim() });
      onDone(); onClose();
    } catch (e2) { setError(errorText(e2, t("shipment.new.failed"))); } finally { setBusy(false); }
  }

  const mode = (m: Draft["mode"], label: string, text: string) => (
    <button type="button" aria-pressed={d.mode === m} onClick={() => set("mode", m)} className={cn("rounded-lg border px-3.5 py-3 text-left transition-colors", d.mode === m ? "border-accent/60 bg-accent-soft/60" : "border-line hover:border-faint/50")}>
      <span className="block text-[14px] font-medium text-ink">{label}</span><span className="mt-0.5 block text-[12.5px] text-mute">{text}</span>
    </button>
  );
  const partyFields = (k: "shipper" | "recipient", locked = false) => (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label={t("shipment.field.first")} required error={err(`${k}.firstName`)}><Input value={d[k].firstName} onChange={(e) => party(k, "firstName", e.target.value)} readOnly={locked} /></Field>
      <Field label={t("shipment.field.last")} required error={err(`${k}.lastName`)}><Input value={d[k].lastName} onChange={(e) => party(k, "lastName", e.target.value)} readOnly={locked} /></Field>
      <Field label={t("shipment.field.phone")} required hint={t("shipment.field.phone_hint")} error={err(`${k}.phone`)}><Input value={d[k].phone} onChange={(e) => party(k, "phone", e.target.value)} inputMode="tel" readOnly={locked} /></Field>
      <Field label={t("shipment.field.email")} error={err(`${k}.email`)}><Input value={d[k].email} onChange={(e) => party(k, "email", e.target.value)} type="email" readOnly={locked} /></Field>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <form onSubmit={submit} className="grid gap-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-serif text-[24px] font-normal"><PackagePlus size={20} className="text-accent-strong" aria-hidden />{t("shipment.new.title")}</DialogTitle>
            <DialogDescription>{t("shipment.new.text", { name: point.name })}</DialogDescription>
          </DialogHeader>

          <fieldset className="grid gap-2 sm:grid-cols-2"><legend className="mb-2 text-[13px] font-medium text-ink">{t("shipment.section.mode")}</legend>
            {mode("QUOTE", t("shipment.mode.quote"), t("shipment.mode.quote_text"))}
            {mode("GO", t("shipment.mode.go"), t("shipment.mode.go_text"))}
          </fieldset>

          {d.mode === "GO" && drivers && drivers.length > 0 && (
            <section className="grid gap-2"><h3 className="text-[13px] font-medium text-ink">{t("shipment.section.driver")}</h3>
              <Field label={t("shipment.driver.label")} hint={t("shipment.driver.hint")}>
                <NativeSelect value={driverId} onChange={(e) => setDriverId(e.target.value)}>
                  <option value="">{t("shipment.driver.open")}</option>
                  {drivers.map((x) => (
                    <option key={x.id} value={x.id} disabled={x.availability !== "AVAILABLE"}>
                      {[x.firstName, x.lastName].filter(Boolean).join(" ") || t("shipment.driver.unnamed")} — {t(`shipment.driver.${x.availability}`)}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              {driverId && <p className="text-[12.5px] text-mute">{t("shipment.driver.immediate")}</p>}
            </section>
          )}

          <section className="grid gap-3"><h3 className="text-[13px] font-medium text-ink">{t("shipment.section.shipper")}</h3>
            <div role="group" className="flex gap-2">
              {(["counter", "mine"] as const).map((w) => <button key={w} type="button" aria-pressed={who === w} onClick={() => setWho(w)} className={cn("rounded-full border px-3 py-1 text-[12.5px]", who === w ? "border-accent/60 bg-accent-soft/60 text-ink" : "border-line text-mute")}>{t(`shipment.who.${w}`)}</button>)}
            </div>
            {partyFields("shipper", who === "mine")}
            <p className="text-[12.5px] text-mute">{t("shipment.pickup_note", { address: [point.address, point.city].filter(Boolean).join(", ") })}</p>
          </section>

          <section className="grid gap-3"><h3 className="text-[13px] font-medium text-ink">{t("shipment.section.recipient")}</h3>{partyFields("recipient")}</section>

          <section className="grid gap-3"><h3 className="text-[13px] font-medium text-ink">{t("shipment.section.destination")}</h3>
            <div role="group" className="flex gap-2">
              <button type="button" aria-pressed={!relayMode} onClick={() => { setRelayMode(false); set("destination", { street: "", city: "" }); }} className={cn("rounded-full border px-3 py-1 text-[12.5px]", !relayMode ? "border-accent/60 bg-accent-soft/60 text-ink" : "border-line text-mute")}>{t("shipment.dest.address")}</button>
              <button type="button" aria-pressed={relayMode} onClick={() => { setRelayMode(true); set("destination", { street: "", city: "" }); }} className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12.5px]", relayMode ? "border-accent/60 bg-accent-soft/60 text-ink" : "border-line text-mute")}><Store size={13} aria-hidden />{t("shipment.dest.relay")}</button>
            </div>
            {relayMode ? (
              <Field label={t("shipment.dest.relay_pick")} required error={err("destination.city")} hint={t("shipment.dest.relay_hint")}>
                <NativeSelect value={d.destination.relayPointId ?? ""} onChange={(e) => { const r = relays?.find((x) => x.id === e.target.value); set("destination", r ? { relayPointId: r.id, street: r.address, city: r.city, latitude: r.latitude, longitude: r.longitude } : { street: "", city: "" }); }} disabled={relays === null}>
                  <option value="">{relays === null ? t("common.loading") : relays.length === 0 ? t("shipment.dest.relay_none") : t("shipment.dest.relay_choose")}</option>
                  {(relays ?? []).map((r) => <option key={r.id} value={r.id}>{r.name} — {r.city} ({r.distanceKm.toFixed(1)} km)</option>)}
                </NativeSelect>
              </Field>
            ) : (
              <>
                <Field label={t("shipment.dest.search")} hint={t("shipment.dest.search_hint")}>
                  <div><PlaceSearch near={point.latitude ? { lat: point.latitude, lon: point.longitude } : undefined} onPick={(p) => setD((x) => ({ ...x, destination: { ...x.destination, street: p.address || p.label, city: parseAddress(p.address).city || x.destination.city, latitude: p.lat, longitude: p.lon } }))} /></div>
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label={t("shipment.dest.street")} required error={err("destination.street")}><Input value={d.destination.street} onChange={(e) => set("destination", { ...d.destination, street: e.target.value })} /></Field>
                  <Field label={t("shipment.dest.city")} required error={err("destination.city")}><Input value={d.destination.city} onChange={(e) => set("destination", { ...d.destination, city: e.target.value })} /></Field>
                </div>
              </>
            )}
          </section>

          <section className="grid gap-3"><h3 className="text-[13px] font-medium text-ink">{t("shipment.section.parcel")}</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("shipment.field.designation")} required error={err("parcel.designation")}><Input value={d.parcel.designation} onChange={(e) => parcel("designation", e.target.value)} /></Field>
              <Field label={t("shipment.field.weight")} required error={err("parcel.weightKg")}><Input value={d.parcel.weightKg} onChange={(e) => parcel("weightKg", e.target.value)} inputMode="decimal" /></Field>
              <Field label={t("shipment.field.dimensions")} hint={t("shipment.field.dimensions_hint")} className="sm:col-span-2">
                <div className="grid grid-cols-3 gap-2">
                  {(["lengthCm", "widthCm", "heightCm"] as const).map((f) => <Input key={f} value={d.parcel[f]} onChange={(e) => parcel(f, e.target.value)} inputMode="decimal" placeholder={t(`shipment.field.${f}`)} aria-label={t(`shipment.field.${f}`)} aria-invalid={touched && Boolean(errors[`parcel.${f}`])} />)}
                </div>
              </Field>
              <Field label={t("shipment.field.vehicle")}>
                <NativeSelect value={d.parcel.vehicle} onChange={(e) => parcel("vehicle", e.target.value as Draft["parcel"]["vehicle"])}>
                  <option value="">{t("shipment.vehicle.any")}</option>
                  {VEHICLE_CHOICES.map((v) => <option key={v} value={v}>{t(`shipment.vehicle.${v}`)}</option>)}
                </NativeSelect>
              </Field>
              <Field label={t("shipment.field.payment")}>
                <NativeSelect value={d.payment} onChange={(e) => set("payment", e.target.value as Payment)}>
                  {(["cash", "mobile", "recipient"] as const).map((p) => <option key={p} value={p}>{t(`shipment.payment.${p}`)}</option>)}
                </NativeSelect>
              </Field>
            </div>
            <Field label={t("shipment.field.description")}><Textarea value={d.parcel.description} onChange={(e) => parcel("description", e.target.value)} rows={2} /></Field>
            <div className="grid gap-2 sm:grid-cols-2">
              <CheckRow checked={d.parcel.fragile} onChange={(v) => parcel("fragile", v)}>{t("shipment.field.fragile")}</CheckRow>
              <CheckRow checked={d.parcel.perishable} onChange={(v) => parcel("perishable", v)}>{t("shipment.field.perishable")}</CheckRow>
            </div>
          </section>

          {touched && invalid && <Notice tone="warn">{t("shipment.error.fix")}</Notice>}
          {error && <Notice tone="bad" title={t("shipment.new.failed")}>{error}</Notice>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>{t("common.cancel")}</Button>
            <Button type="submit" loading={busy}>{d.mode === "GO" ? t(driverId ? "shipment.new.cta_dispatch" : "shipment.new.cta_go") : t("shipment.new.cta_quote")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
