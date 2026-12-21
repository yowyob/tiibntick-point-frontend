'use client'

import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, BellRing, Boxes, Clock, Coins, FileCheck2, KeyRound, MapPinned, Network, Pill, ScanLine, ShieldCheck, ShoppingBag, Store, Tent, Truck, UserCheck, Wallet, Plus } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'

import { CountUp, EASE, Reveal, Spotlight, Stagger, StaggerItem } from '@/components/motion/primitives'
import { buttonVariants } from '@/components/ui/button'
import { useI18n, useT } from '@/context/I18nContext'
import { cn } from '@/lib/utils'
import { Block, Concepts, WRAP } from './parts'

/** Défilement doux des types de commerces qui peuvent devenir point relais. */
export function Marquee() {
  const t = useT()
  const items = [
    [ShoppingBag, 'landing.types.shop'], [Pill, 'landing.types.pharmacy'], [Tent, 'landing.types.kiosk'], [Store, 'landing.types.agency'],
  ] as const
  const row = [...items, ...items, ...items, ...items]
  return (
    <div className="overflow-hidden border-y border-hair bg-panel/60 py-4" aria-label={t('landing.types.label')}>
      <div className="marquee-track flex w-max gap-12">
        {row.map(([Icon, key], i) => (
          <span key={i} aria-hidden={i >= items.length} className="inline-flex items-center gap-3 text-[14px] text-mute"><Icon size={17} className="text-accent-strong" aria-hidden />{t(key)}<span className="ml-9 size-1 rounded-full bg-line" aria-hidden /></span>
        ))}
      </div>
    </div>
  )
}

/** Du dossier au premier colis : trois étapes reliées par un trait qui se dessine au défilement. */
export function How() {
  const t = useT()
  const steps = [
    { icon: FileCheck2, k: 'apply' }, { icon: ShieldCheck, k: 'review' }, { icon: Boxes, k: 'receive' },
  ] as const
  return (
    <Block id="how" badge={t('landing.how.badge')} title={t('landing.how.title')} intro={t('landing.how.intro')}>
      <div className="relative">
        <motion.span aria-hidden className="absolute left-0 top-[26px] hidden h-px w-full origin-left bg-gradient-to-r from-accent via-line to-transparent md:block" initial={{ scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true }} transition={{ duration: 1.2, ease: EASE }} />
        <Stagger className="relative grid gap-8 md:grid-cols-3">
          {steps.map(({ icon: Icon, k }, i) => (
            <StaggerItem key={k}>
              <div className="relative">
                <span className="relative z-10 grid size-[52px] place-items-center rounded-2xl border border-accent/40 bg-accent-soft text-accent-strong shadow-sm"><Icon size={22} aria-hidden /></span>
                <p className="mt-5 font-mono text-[12px] text-faint tnum">0{i + 1}</p>
                <h3 className="mt-1 text-[19px] font-semibold text-ink">{t(`landing.how.${k}.title`)}</h3>
                <p className="mt-2 max-w-sm text-[14.5px] leading-relaxed text-mute">{t(`landing.how.${k}.text`)}</p>
              </div>
            </StaggerItem>
          ))}
        </Stagger>
      </div>
    </Block>
  )
}

/** Ce que le gestionnaire pilote au quotidien. */
export function Control() {
  const t = useT()
  return (
    <Block id="control" badge={t('landing.control.badge')} title={t('landing.control.title')} intro={t('landing.control.intro')} tinted>
      <Concepts cols={4} items={[
        { icon: ScanLine, title: t('landing.control.deposit.title'), text: t('landing.control.deposit.text') },
        { icon: KeyRound, title: t('landing.control.pickup.title'), text: t('landing.control.pickup.text') },
        { icon: Boxes, title: t('landing.control.stock.title'), text: t('landing.control.stock.text') },
        { icon: Clock, title: t('landing.control.hours.title'), text: t('landing.control.hours.text') },
        { icon: Truck, title: t('landing.control.expected.title'), text: t('landing.control.expected.text') },
        { icon: BellRing, title: t('landing.control.pause.title'), text: t('landing.control.pause.text') },
        { icon: MapPinned, title: t('landing.control.map.title'), text: t('landing.control.map.text') },
        { icon: Wallet, title: t('landing.control.fees.title'), text: t('landing.control.fees.text') },
      ]} />
    </Block>
  )
}

/** Les frais que le point fixe lui-même : un exemple chiffré qui se calcule en direct. */
export function Fees() {
  const t = useT()
  const { language } = useI18n()
  const money = (n: number) => `${n.toLocaleString(language)} FCFA`
  const [days, setDays] = useState(5)
  const handling = 500, perDay = 100, grace = 2, penalty = 150
  const late = Math.max(days - grace, 0)
  const total = handling + days * perDay + late * penalty
  return (
    <Block id="fees" badge={t('landing.fees.badge')} title={t('landing.fees.title')} intro={t('landing.fees.intro')}>
      <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
        <Reveal>
          <Spotlight className="h-full" lift={0}>
            <div className="p-6 sm:p-8">
              <p className="inline-flex items-center gap-2 text-[11.5px] font-medium uppercase tracking-[0.14em] text-faint"><Coins size={14} aria-hidden />{t('landing.fees.sim')}</p>
              <label htmlFor="fee-days" className="mt-5 block text-[14px] text-ink">{t('landing.fees.days', { n: days })}</label>
              <input id="fee-days" type="range" min={0} max={14} value={days} onChange={(e) => setDays(Number(e.target.value))} className="mt-3 w-full accent-[var(--accent)]" />
              <dl className="mt-6 space-y-3 text-[14px]">
                {([['landing.fees.handling', handling], ['landing.fees.storage', days * perDay], ['landing.fees.late', late * penalty]] as const).map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between border-b border-hair pb-2"><dt className="text-mute">{t(k)}</dt><dd className="tnum text-ink">{money(v)}</dd></div>
                ))}
                <div className="flex items-end justify-between pt-1"><dt className="font-medium text-ink">{t('landing.fees.total')}</dt>
                  <dd className="font-serif text-[34px] leading-none text-accent-strong tnum"><CountUp key={total} to={total} format={money} /></dd></div>
              </dl>
              <p className="mt-5 text-[12.5px] leading-relaxed text-faint">{t('landing.fees.disclaimer', { grace })}</p>
            </div>
          </Spotlight>
        </Reveal>
        <Stagger className="grid gap-4 sm:grid-cols-2">
          {(['handling', 'storage', 'grace', 'late'] as const).map((k) => (
            <StaggerItem key={k}>
              <div className="h-full rounded-xl border border-line bg-panel p-5">
                <h3 className="text-[15.5px] font-semibold text-ink">{t(`landing.fees.card.${k}.title`)}</h3>
                <p className="mt-2 text-[13.5px] leading-relaxed text-mute">{t(`landing.fees.card.${k}.text`)}</p>
              </div>
            </StaggerItem>
          ))}
        </Stagger>
      </div>
    </Block>
  )
}

/** Un compte, plusieurs points, tous les espaces TiiBnTick. */
export function Account() {
  const t = useT()
  return (
    <Block id="account" badge={t('landing.account.badge')} title={t('landing.account.title')} intro={t('landing.account.intro')} tinted>
      <Concepts items={[
        { icon: UserCheck, title: t('landing.account.sso.title'), text: t('landing.account.sso.text') },
        { icon: Network, title: t('landing.account.network.title'), text: t('landing.account.network.text') },
        { icon: ShieldCheck, title: t('landing.account.safe.title'), text: t('landing.account.safe.text') },
      ]} />
    </Block>
  )
}

export function Faq() {
  const t = useT()
  const [open, setOpen] = useState<string | null>('q1')
  return (
    <Block id="faq" badge={t('landing.faq.badge')} title={t('landing.faq.title')}>
      <div className="mx-auto max-w-3xl divide-y divide-hair rounded-2xl border border-line bg-panel">
        {(['q1', 'q2', 'q3', 'q4', 'q5'] as const).map((q) => (
          <div key={q}>
            <button type="button" aria-expanded={open === q} onClick={() => setOpen(open === q ? null : q)} className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-[15px] font-medium text-ink">
              {t(`landing.faq.${q}`)}
              <motion.span animate={{ rotate: open === q ? 45 : 0 }} transition={{ duration: 0.25 }} className="text-accent-strong"><Plus size={18} aria-hidden /></motion.span>
            </button>
            <AnimatePresence initial={false}>
              {open === q && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: EASE }} className="overflow-hidden">
                  <p className="px-5 pb-5 text-[14.5px] leading-relaxed text-mute">{t(`landing.faq.${q}_a`)}</p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ))}
      </div>
    </Block>
  )
}

export function Cta() {
  const t = useT()
  return (
    <section className="relative overflow-hidden border-t border-hair py-24 sm:py-32">
      <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_60%_80%_at_50%_100%,color-mix(in_oklab,var(--accent)_16%,transparent),transparent)]" />
      <div className={cn(WRAP, 'text-center')}>
        <Reveal><h2 className="mx-auto max-w-3xl font-serif text-[40px] leading-[1.04] tracking-[-0.01em] text-ink sm:text-[64px]">{t('landing.cta.title')}</h2></Reveal>
        <Reveal delay={0.1}><p className="mx-auto mt-5 max-w-xl text-[16px] leading-relaxed text-mute">{t('landing.cta.text')}</p></Reveal>
        <Reveal delay={0.2}>
          <div className="mt-9 flex flex-wrap justify-center gap-3">
            <Link href="/relay-points/postuler" className={cn(buttonVariants({ size: 'lg' }), 'group h-12 px-7 text-[15px]')}>{t('landing.hero.apply')}<ArrowRight className="transition-transform duration-300 group-hover:translate-x-1" /></Link>
            <Link href="/login" className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'h-12 px-7 text-[15px]')}>{t('landing.cta.login')}</Link>
          </div>
        </Reveal>
      </div>
    </section>
  )
}
