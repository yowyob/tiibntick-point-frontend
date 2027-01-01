'use client'

import { realEmail } from '@/lib/identity'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, Check, LogIn, Pill, ShoppingBag, Store, Tent } from 'lucide-react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'

import { EASE } from '@/components/motion/primitives'
import { PlaceSearch } from '@/components/PlaceSearch'
import { Button, buttonVariants } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { ConsoleLink } from '@/components/shell/ConsoleLink'
import { WorkContextBadge } from '@/components/shell/WorkContextBadge'
import { useWorkContext } from '@/lib/client/use-work-context'
import { agencyLabel, organizationLabel } from '@/lib/workContext'
import { Notice, Panel } from '@/components/ui/layout'
import { useAuth } from '@/context/AuthContext'
import { useT } from '@/context/I18nContext'
import axios from '@/lib/axios'
import { errorText } from '@/lib/client/errors'
import { reverseGeocode } from '@/services/maps'
import { fillFrom, parseAddress } from '@/lib/addressParts'
import { cn } from '@/lib/utils'
import type { RelayPoint } from '@/types/relayPoint'

const MapView = dynamic(() => import('@/components/MapView'), { ssr: false, loading: () => <div className="skeleton h-72 w-full rounded-xl" /> })

const TYPES: Array<{ id: RelayPoint['type']; icon: typeof Store }> = [
  { id: 'shop', icon: ShoppingBag }, { id: 'pharmacy', icon: Pill }, { id: 'kiosk', icon: Tent }, { id: 'official_agency', icon: Store },
]
const STEPS = ['business', 'place', 'storage', 'review'] as const
type Step = (typeof STEPS)[number]

type Form = {
  firstName: string; lastName: string; phone: string; email: string
  businessName: string; type: RelayPoint['type']
  country: string; region: string; city: string; address: string; lieuDit: string; latitude: number; longitude: number
  capacity: string; length: string; width: string; height: string; unit: 'cm' | 'm'
}

const YAOUNDE = { latitude: 3.8667, longitude: 11.5167 }

/**
 * Candidature de point relais en quatre étapes. L'identité vient de la session Yowyob One ID (aucun mot de passe ici) ;
 * la validation par un administrateur suit. Les horaires et les frais se règlent dans l'espace gestionnaire une fois le point approuvé.
 */
export default function ApplyWizard() {
  const t = useT()
  const { user, loading: authLoading } = useAuth()
  const work = useWorkContext()
  // Le rattachement du point : l'organisation et l'agence du jeton, relues à chaque changement de contexte.
  const attached = work.hasOrganization ? `${organizationLabel(work, user?.organizationId)} › ${work.hasAgency ? agencyLabel(work, user?.agencyId) : t('workspace.whole_org')}` : t('workcontext.none')
  const [step, setStep] = useState<Step>('business')
  const [dir, setDir] = useState(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [touched, setTouched] = useState(false)
  const [form, setForm] = useState<Form>({
    firstName: '', lastName: '', phone: '', email: '', businessName: '', type: 'shop',
    country: 'Cameroun', region: '', city: '', address: '', lieuDit: '', ...YAOUNDE,
    capacity: '20', length: '', width: '', height: '', unit: 'cm',
  })
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }))

  // Identité de la session : préremplie, modifiable (le téléphone et l'adresse e-mail servent à vous joindre).
  useEffect(() => {
    if (!user) return
    setForm((f) => ({ ...f, firstName: f.firstName || user.firstName || '', lastName: f.lastName || user.lastName || '', phone: f.phone || user.phone || '', email: f.email || realEmail(user.email)}))
  }, [user])

  const index = STEPS.indexOf(step)
  const missing = (s: Step): string[] => {
    if (s === 'business') return (['firstName', 'lastName', 'phone', 'email', 'businessName'] as const).filter((k) => !form[k].trim())
    if (s === 'place') return (['address', 'city', 'country'] as const).filter((k) => !form[k].trim())
    if (s === 'storage') return Number.isInteger(Number(form.capacity)) && Number(form.capacity) >= 1 && Number(form.capacity) <= 10000 ? [] : ['capacity']
    return []
  }
  const go = (to: Step) => {
    setDir(STEPS.indexOf(to) > index ? 1 : -1)
    setStep(to)
    setTouched(false)
    setError(null)
  }
  const next = () => {
    setTouched(true)
    if (missing(step).length) return
    go(STEPS[index + 1])
  }
  const err = (k: string) => (touched && missing(step).includes(k) ? t('apply.required') : undefined)

  // Ce que le lieu choisi remplit (adresse, ville, quartier ou région) n'écrase jamais ce que la personne a tapé ; un autre
  // lieu choisi ensuite remplace ce qui avait été posé automatiquement.
  const auto = useRef<Record<string, string>>({})
  function fillPlace(next: { address?: string; city?: string; region?: string }) {
    const r = fillFrom({ address: form.address, city: form.city, region: form.region }, auto.current, next)
    auto.current = r.auto
    if (Object.keys(r.values).length) setForm((f) => ({ ...f, ...r.values }))
  }
  async function pickPlace(p: { label: string; address?: string; lat: number; lon: number }) {
    setForm((f) => ({ ...f, latitude: p.lat, longitude: p.lon }))
    const short = parseAddress(p.address)
    fillPlace({ address: p.address || p.label, city: short.city, region: short.quarter ?? short.region })
    // L'adresse complète du point (quartier, commune) complète la ville et le quartier ; l'adresse choisie reste celle du lieu.
    const found = await reverseGeocode(p.lat, p.lon)
    const full = parseAddress(found?.address)
    if (full.city || full.quarter || full.region) fillPlace({ city: full.city, region: full.quarter ?? full.region })
  }
  async function dropPin(lat: number, lon: number) {
    set('latitude', lat); set('longitude', lon)
    const found = await reverseGeocode(lat, lon)
    if (found?.address) {
      const parts = parseAddress(found.address)
      fillPlace({ address: found.address, city: parts.city, region: parts.quarter ?? parts.region })
    }
  }

  async function submit() {
    setBusy(true)
    setError(null)
    try {
      await axios.post('/api/relay-points/apply', {
        manager: { firstName: form.firstName.trim(), lastName: form.lastName.trim(), phone: form.phone.trim(), email: form.email.trim() },
        businessName: form.businessName.trim(), type: form.type,
        country: form.country.trim(), region: form.region.trim() || form.city.trim(), city: form.city.trim(), address: form.address.trim(), lieuDit: form.lieuDit.trim(),
        latitude: form.latitude, longitude: form.longitude, capacity: Number(form.capacity), handlingFee: 0,
        storageLength: form.length ? Number(form.length) : undefined, storageWidth: form.width ? Number(form.width) : undefined, storageHeight: form.height ? Number(form.height) : undefined,
        storageDimensionUnit: form.unit,
      })
      setDone(true)
    } catch (e) {
      // L'erreur reste dans la fenêtre, les saisies sont conservées : on peut corriger et renvoyer.
      setError(errorText(e, t('apply.error')))
    } finally {
      setBusy(false)
    }
  }

  if (authLoading) return <div className="skeleton h-64 w-full rounded-xl" aria-busy />
  if (!user) {
    return (
      <Panel title={t('apply.signin.title')}>
        <p className="text-[14px] leading-relaxed text-mute">{t('apply.signin.text')}</p>
        <Link href="/login?next=/relay-points/postuler" className={cn(buttonVariants(), 'mt-5')}><LogIn />{t('apply.signin.cta')}</Link>
      </Panel>
    )
  }
  if (done) {
    return (
      <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.45, ease: EASE }} className="rounded-2xl border border-ok/30 bg-panel p-8 text-center">
        <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 16, delay: 0.15 }} className="mx-auto grid size-14 place-items-center rounded-full bg-ok/10 text-ok"><Check size={28} aria-hidden /></motion.span>
        <h2 className="mt-5 font-serif text-[30px] leading-tight text-ink">{t('apply.done.title')}</h2>
        <p className="mx-auto mt-2 max-w-md text-[14px] leading-relaxed text-mute">{t('apply.done.text')}</p>
        {work.hasOrganization && <p className="mx-auto mt-3 max-w-md text-[13px] font-medium text-ink" data-testid="apply-done-context">{t('apply.done.context', { context: attached })}</p>}
        <Link href="/rp-manager" className={cn(buttonVariants(), 'mt-6')}>{t('apply.done.cta')}<ArrowRight /></Link>
      </motion.div>
    )
  }

  return (
    <div>
      {!user.agencyId && (
        <div className="mb-6"><Notice tone="info" title={t('console.need.title')} action={<ConsoleLink />}>{t('console.need.text')}</Notice></div>
      )}
      {work.sso && (
        <section className="mb-6" aria-label={t('apply.context.title')} data-testid="apply-context">
          <p className="mb-2 text-[12px] font-medium uppercase tracking-[0.12em] text-faint">{t('apply.context.title')}</p>
          <WorkContextBadge variant="panel" />
          <p className="mt-2 text-[12.5px] leading-relaxed text-mute">{t('apply.context.text')}</p>
          {work.hasOrganization && !work.hasAgency && <div className="mt-3"><Notice tone="warn">{t('apply.context.no_agency')}</Notice></div>}
        </section>
      )}
      <ol className="mb-6 grid grid-cols-4 gap-2" aria-label={t('apply.steps')}>
        {STEPS.map((s, i) => (
          <li key={s}>
            <div className="h-1 overflow-hidden rounded-full bg-hair"><motion.span className="block h-full rounded-full bg-accent" initial={false} animate={{ width: i <= index ? '100%' : '0%' }} transition={{ duration: 0.45, ease: EASE }} /></div>
            <p aria-current={i === index ? 'step' : undefined} className={cn('mt-2 text-[12px] font-medium', i === index ? 'text-ink' : 'text-faint')}>{i + 1}. {t(`apply.step.${s}`)}</p>
          </li>
        ))}
      </ol>

      <div className="overflow-hidden rounded-xl border border-line bg-panel">
        <AnimatePresence mode="wait" initial={false} custom={dir}>
          <motion.div key={step} custom={dir} initial={{ opacity: 0, x: 28 * dir }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -28 * dir }} transition={{ duration: 0.28, ease: EASE }} className="p-5 sm:p-7">
            {step === 'business' && (
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label={t('apply.first_name')} required error={err('firstName')}><Input value={form.firstName} onChange={(e) => set('firstName', e.target.value)} autoComplete="given-name" /></Field>
                <Field label={t('apply.last_name')} required error={err('lastName')}><Input value={form.lastName} onChange={(e) => set('lastName', e.target.value)} autoComplete="family-name" /></Field>
                <Field label={t('apply.phone')} required error={err('phone')}><Input value={form.phone} onChange={(e) => set('phone', e.target.value)} inputMode="tel" autoComplete="tel" /></Field>
                <Field label={t('apply.email')} required error={err('email')}><Input value={form.email} onChange={(e) => set('email', e.target.value)} type="email" autoComplete="email" /></Field>
                <Field label={t('apply.business_name')} required error={err('businessName')} className="sm:col-span-2"><Input value={form.businessName} onChange={(e) => set('businessName', e.target.value)} /></Field>
                <fieldset className="sm:col-span-2">
                  <legend className="mb-2 text-[13px] font-medium text-ink">{t('apply.type')}</legend>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {TYPES.map(({ id, icon: Icon }) => (
                      <button key={id} type="button" aria-pressed={form.type === id} onClick={() => set('type', id)} className={cn('relative flex items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-[13.5px] transition-colors', form.type === id ? 'border-accent/60 bg-accent-soft/60 text-ink' : 'border-line text-mute hover:border-faint/50')}>
                        <Icon size={16} aria-hidden />{t(`apply.type.${id}`)}
                      </button>
                    ))}
                  </div>
                </fieldset>
              </div>
            )}

            {step === 'place' && (
              <div className="space-y-5">
                <div>
                  <p className="mb-2 text-[13px] font-medium text-ink">{t('apply.search')}</p>
                  <PlaceSearch onPick={pickPlace} near={{ lat: form.latitude, lon: form.longitude }} />
                  <p className="mt-1.5 text-[12.5px] text-mute">{t('apply.search_hint')}</p>
                </div>
                <div className="overflow-hidden rounded-xl border border-line">
                  <MapView center={{ latitude: form.latitude, longitude: form.longitude }} zoom={15} markers={[{ latitude: form.latitude, longitude: form.longitude, label: form.businessName || t('apply.pin') }]} onMapClick={dropPin} className="h-[300px] w-full" />
                </div>
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field label={t('apply.address')} required error={err('address')} className="sm:col-span-2"><Input value={form.address} onChange={(e) => set('address', e.target.value)} autoComplete="street-address" /></Field>
                  <Field label={t('apply.landmark')} hint={t('apply.landmark_hint')}><Input value={form.lieuDit} onChange={(e) => set('lieuDit', e.target.value)} /></Field>
                  <Field label={t('apply.region')}><Input value={form.region} onChange={(e) => set('region', e.target.value)} /></Field>
                  <Field label={t('apply.city')} required error={err('city')}><Input value={form.city} onChange={(e) => set('city', e.target.value)} autoComplete="address-level2" /></Field>
                  <Field label={t('apply.country')} required error={err('country')}><Input value={form.country} onChange={(e) => set('country', e.target.value)} autoComplete="country-name" /></Field>
                </div>
              </div>
            )}

            {step === 'storage' && (
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label={t('apply.capacity')} required hint={t('apply.capacity_hint')} error={err('capacity')} className="sm:col-span-2"><Input type="number" min={1} inputMode="numeric" value={form.capacity} onChange={(e) => set('capacity', e.target.value)} /></Field>
                <div className="sm:col-span-2">
                  <p className="mb-2 text-[13px] font-medium text-ink">{t('apply.dims')}</p>
                  <div className="grid grid-cols-4 gap-3">
                    <Input aria-label={t('apply.length')} placeholder={t('apply.length')} type="number" min={0} value={form.length} onChange={(e) => set('length', e.target.value)} />
                    <Input aria-label={t('apply.width')} placeholder={t('apply.width')} type="number" min={0} value={form.width} onChange={(e) => set('width', e.target.value)} />
                    <Input aria-label={t('apply.height')} placeholder={t('apply.height')} type="number" min={0} value={form.height} onChange={(e) => set('height', e.target.value)} />
                    <select aria-label={t('apply.unit')} value={form.unit} onChange={(e) => set('unit', e.target.value as 'cm' | 'm')} className="h-9 rounded-lg border border-border bg-card px-3 text-[14px]"><option value="cm">cm</option><option value="m">m</option></select>
                  </div>
                  <p className="mt-1.5 text-[12.5px] text-mute">{t('apply.dims_hint')}</p>
                </div>
                <div className="sm:col-span-2"><Notice tone="info">{t('apply.later')}</Notice></div>
              </div>
            )}

            {step === 'review' && (
              <div className="space-y-4">
                <dl className="grid grid-cols-[minmax(110px,160px)_1fr] gap-x-5 gap-y-3 text-[14px]">
                  {([
                    ['apply.business_name', form.businessName], ['apply.type', t(`apply.type.${form.type}`)], ['apply.contact', `${form.firstName} ${form.lastName} · ${form.phone} · ${form.email}`],
                    ['apply.address', `${form.address}${form.lieuDit ? ` (${form.lieuDit})` : ''}, ${form.city}, ${form.country}`], ['apply.capacity', form.capacity],
                    ...(work.sso ? [['apply.attached', attached] as const] : []),
                  ] as const).map(([k, v]) => (<div key={k} className="contents"><dt className="text-faint">{t(k)}</dt><dd className="min-w-0 break-words text-ink">{v}</dd></div>))}
                </dl>
                <Notice tone="info">{t('apply.review_note')}</Notice>
                {error && <Notice tone="bad" title={t('apply.error_title')} action={<Button variant="outline" size="sm" onClick={submit} loading={busy}>{t('apply.retry')}</Button>}>{error}</Notice>}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
        <div className="flex items-center justify-between gap-3 border-t border-hair bg-sunken/40 px-5 py-4 sm:px-7">
          <Button variant="ghost" onClick={() => go(STEPS[index - 1])} disabled={index === 0 || busy}><ArrowLeft />{t('apply.back')}</Button>
          {step === 'review' ? (
            <Button onClick={submit} loading={busy}>{busy ? t('apply.sending') : t('apply.submit')}</Button>
          ) : (
            <Button onClick={next}>{t('apply.next')}<ArrowRight /></Button>
          )}
        </div>
      </div>
    </div>
  )
}
