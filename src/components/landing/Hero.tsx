'use client'

import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, BadgeCheck, ChevronsDown, KeyRound, PackageCheck, ScanLine, Store, Truck } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'

import { Depth, DepthScene, EASE, Float, Parallax } from '@/components/motion/primitives'
import { Occupancy, ParcelStatusBadge, RelayStatusBadge } from '@/components/relay/RelayStatusBadge'
import { buttonVariants } from '@/components/ui/button'
import { RelayPointStatusBackend, type ParcelHubStatus } from '@/types/relayPoint'
import { useT } from '@/context/I18nContext'
import { cn } from '@/lib/utils'
import { WRAP } from './parts'

/** Fond du héros : quadrillage en fondu, halos qui dérivent lentement, décalés au défilement. */
function Backdrop() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <div
        className="absolute inset-0 opacity-70 [mask-image:radial-gradient(ellipse_80%_70%_at_50%_30%,#000_35%,transparent_100%)]"
        style={{ backgroundImage: 'linear-gradient(var(--hair) 1px, transparent 1px), linear-gradient(90deg, var(--hair) 1px, transparent 1px)', backgroundSize: '56px 56px' }}
      />
      <Parallax distance={160} className="absolute -left-40 -top-40 size-[640px]">
        <motion.div className="size-full rounded-full blur-[110px]" style={{ background: 'color-mix(in oklab, var(--accent) 30%, transparent)' }} animate={{ x: [0, 70, 0], y: [0, 50, 0], scale: [1, 1.15, 1] }} transition={{ duration: 16, repeat: Infinity, ease: 'easeInOut' }} />
      </Parallax>
      <Parallax distance={90} className="absolute -right-32 top-24 size-[560px]">
        <motion.div className="size-full rounded-full blur-[120px]" style={{ background: 'color-mix(in oklab, var(--info) 22%, transparent)' }} animate={{ x: [0, -60, 0], y: [0, 70, 0], scale: [1, 1.1, 1] }} transition={{ duration: 19, repeat: Infinity, ease: 'easeInOut' }} />
      </Parallax>
      <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-paper to-transparent" />
    </div>
  )
}

/** Le cycle d'un colis au point relais, rejoué en boucle : en route → déposé par le livreur → remis au destinataire. */
const CYCLE: ParcelHubStatus[] = ['IN_TRANSIT', 'AT_HUB', 'PICKED_UP_FROM_HUB']

function useCycle(ms = 3200) {
  const [i, setI] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setI((n) => (n + 1) % CYCLE.length), ms)
    return () => clearInterval(id)
  }, [ms])
  return i
}

/** Un point relais « vivant » : le colis change d'état, la jauge de stock suit, le code de retrait se saisit. */
function RelayScene() {
  const t = useT()
  const step = useCycle()
  const status = CYCLE[step]
  const load = status === 'AT_HUB' ? 12 : 11
  return (
    <DepthScene className="mx-auto w-full max-w-[640px] lg:max-w-none">
      <div role="img" aria-label={t('landing.scene.label')} className="relative aspect-[4/3.2] w-full">
        <div className="absolute inset-0 overflow-hidden rounded-3xl border border-line bg-panel/85 p-5 shadow-[0_40px_120px_-40px_color-mix(in_oklab,var(--accent)_45%,transparent)] backdrop-blur sm:p-7">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-xl border border-line bg-sunken text-accent-strong"><Store size={20} aria-hidden /></span>
              <div>
                <p className="text-[15px] font-semibold text-ink">{t('landing.scene.point_name')}</p>
                <p className="text-[12.5px] text-mute">{t('landing.scene.point_place')}</p>
              </div>
            </div>
            <RelayStatusBadge status={RelayPointStatusBackend.APPROVED} />
          </div>

          <div className="mt-6 rounded-xl border border-hair bg-paper/70 p-4">
            <div className="flex items-center justify-between text-[11.5px] font-medium uppercase tracking-[0.12em] text-faint">
              {t('landing.scene.stock')}
              <span className="rounded border border-line px-1.5 py-0.5 normal-case tracking-normal text-mute">{t('landing.scene.example')}</span>
            </div>
            <Occupancy currentLoad={load} capacity={40} className="mt-3" />
          </div>

          <div className="mt-4 rounded-xl border border-line bg-panel p-4">
            <div className="flex items-center justify-between gap-3">
              <span className="font-mono text-[15px] font-semibold tracking-wide text-ink tnum">TNT-4821</span>
              <ParcelStatusBadge status={status} />
            </div>
            <div className="mt-4 min-h-[44px]">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={status} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.3, ease: EASE }} className="flex items-center gap-3 text-[13px] text-mute">
                  {status === 'IN_TRANSIT' && (<><Truck size={18} className="text-info" aria-hidden />{t('landing.scene.step_transit')}</>)}
                  {status === 'AT_HUB' && (<><ScanLine size={18} className="text-warn" aria-hidden />{t('landing.scene.step_deposit')}</>)}
                  {status === 'PICKED_UP_FROM_HUB' && (
                    <>
                      <KeyRound size={18} className="text-ok" aria-hidden />
                      <span className="flex items-center gap-1.5" aria-hidden>
                        {Array.from({ length: 6 }).map((_, k) => (
                          <motion.span key={k} initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.15 + k * 0.12, type: 'spring', stiffness: 420, damping: 18 }} className="grid size-6 place-items-center rounded-md border border-ok/40 bg-ok/10 font-mono text-[12px] text-ok">•</motion.span>
                        ))}
                      </span>
                      <span className="sr-only">{t('landing.scene.step_pickup')}</span>
                    </>
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          <ol className="mt-4 flex items-center gap-2" aria-hidden>
            {CYCLE.map((s, k) => (
              <li key={s} className="h-1 flex-1 overflow-hidden rounded-full bg-hair">
                <motion.span className="block h-full rounded-full bg-accent" initial={false} animate={{ width: k <= step ? '100%' : '0%' }} transition={{ duration: 0.5, ease: EASE }} />
              </li>
            ))}
          </ol>
        </div>

        <Depth z={100} className="absolute -left-3 bottom-8 sm:-left-8">
          <Float amplitude={9} duration={6.5}>
            <div className="flex w-[220px] items-center gap-3 rounded-xl border border-line bg-panel/95 p-3.5 shadow-xl backdrop-blur">
              <span className="grid size-9 place-items-center rounded-lg bg-accent-soft text-accent-strong"><PackageCheck size={18} aria-hidden /></span>
              <div className="text-[12.5px] leading-snug"><p className="font-medium text-ink">{t('landing.scene.fee_title')}</p><p className="text-mute">{t('landing.scene.fee_text')}</p></div>
            </div>
          </Float>
        </Depth>
        <Depth z={150} className="absolute right-[10%] top-[-18px]">
          <Float amplitude={7} duration={5.2} delay={0.4}>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-info/30 bg-panel px-3 py-1.5 text-[12px] font-medium text-info shadow-lg"><BadgeCheck size={14} aria-hidden />{t('landing.scene.verified')}</span>
          </Float>
        </Depth>
      </div>
    </DepthScene>
  )
}

export function Hero() {
  const t = useT()
  return (
    <section className="relative isolate overflow-hidden">
      <Backdrop />
      <div className={cn(WRAP, 'relative grid min-h-[calc(100svh-3.5rem)] items-center gap-12 py-14 sm:py-20 lg:grid-cols-[1.02fr_1fr] lg:gap-10 xl:gap-20')}>
        <div>
          <p className="rise inline-flex items-center gap-2 rounded-full border border-line bg-panel/70 px-3 py-1 text-[12px] font-medium uppercase tracking-[0.14em] text-mute backdrop-blur">
            <span className="size-1.5 rounded-full bg-accent" />{t('landing.hero.eyebrow')}
          </p>
          <h1 className="rise mt-5 font-serif text-[46px] leading-[1.02] tracking-[-0.015em] text-ink sm:text-[72px] xl:text-[92px]">
            {t('landing.hero.title_a')}{' '}
            <em className="relative whitespace-nowrap bg-gradient-to-r from-accent-strong to-accent bg-clip-text pr-1 text-transparent">{t('landing.hero.title_b')}</em>
          </h1>
          <p className="rise mt-6 max-w-xl text-[17px] leading-relaxed text-mute xl:text-[19px]">{t('landing.hero.text')}</p>
          <div className="rise mt-9 flex flex-wrap gap-3">
            <Link href="/relay-points/postuler" className={cn(buttonVariants({ size: 'lg' }), 'group h-12 px-6 text-[15px]')}>
              {t('landing.hero.apply')}
              <ArrowRight className="transition-transform duration-300 group-hover:translate-x-1" />
            </Link>
            <Link href="/relay-points" className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'h-12 bg-panel/60 px-6 text-[15px] backdrop-blur')}>{t('landing.hero.find')}</Link>
          </div>
          <p className="rise mt-4 text-[13px] text-mute">{t('landing.hero.note')}</p>
        </div>
        <RelayScene />
      </div>
      <a href="#cycle" className="absolute bottom-5 left-1/2 hidden -translate-x-1/2 flex-col items-center gap-1 text-[11.5px] uppercase tracking-[0.16em] text-faint transition-colors hover:text-ink lg:flex">
        {t('landing.hero.scroll')}
        <motion.span animate={{ y: [0, 6, 0] }} transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}><ChevronsDown size={16} aria-hidden /></motion.span>
      </a>
    </section>
  )
}
