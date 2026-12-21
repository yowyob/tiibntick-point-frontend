'use client'

import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, ChevronRight, Pause, Play } from 'lucide-react'
import { useEffect, useState } from 'react'

import { EASE, Reveal } from '@/components/motion/primitives'
import { Status, type Tone } from '@/components/ui/status'
import { useT } from '@/context/I18nContext'
import { cn } from '@/lib/utils'
import { Block } from './parts'

/**
 * Les trois entités du produit et les états par lesquels elles passent : le colis au point relais, la candidature du
 * commerce, le point lui-même. Chaque onglet rejoue sa machine d'états ; un clic sur un état s'y arrête.
 */
type Entity = { id: 'parcel' | 'application' | 'point'; states: Array<{ key: string; tone: Tone }> }

const ENTITIES: Entity[] = [
  { id: 'parcel', states: [{ key: 'IN_TRANSIT', tone: 'info' }, { key: 'AT_HUB', tone: 'warn' }, { key: 'PICKED_UP_FROM_HUB', tone: 'ok' }] },
  { id: 'application', states: [{ key: 'PENDING', tone: 'warn' }, { key: 'APPROVED', tone: 'ok' }, { key: 'SUSPENDED', tone: 'warn' }] },
  { id: 'point', states: [{ key: 'OPEN', tone: 'ok' }, { key: 'PAUSED', tone: 'neutral' }, { key: 'FULL', tone: 'bad' }] },
]

export function Journey() {
  const t = useT()
  const [entity, setEntity] = useState<Entity['id']>('parcel')
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(true)
  const current = ENTITIES.find((e) => e.id === entity)!

  useEffect(() => {
    if (!playing) return
    const id = setInterval(() => setIndex((n) => (n + 1) % current.states.length), 2800)
    return () => clearInterval(id)
  }, [playing, current])

  const state = current.states[index]
  return (
    <Block id="cycle" badge={t('landing.journey.badge')} title={t('landing.journey.title')} intro={t('landing.journey.intro')} tinted>
      <Reveal>
        <div className="rounded-2xl border border-line bg-panel p-5 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div role="tablist" aria-label={t('landing.journey.badge')} className="relative flex rounded-xl border border-line bg-sunken p-1">
              {ENTITIES.map((e) => (
                <button
                  key={e.id}
                  role="tab"
                  aria-selected={entity === e.id}
                  onClick={() => { setEntity(e.id); setIndex(0) }}
                  className={cn('relative rounded-lg px-4 py-2 text-[13.5px] font-medium transition-colors', entity === e.id ? 'text-ink' : 'text-mute hover:text-ink')}
                >
                  {entity === e.id && <motion.span layoutId="journey-tab" className="absolute inset-0 rounded-lg border border-line bg-panel shadow-sm" transition={{ type: 'spring', stiffness: 400, damping: 34 }} />}
                  <span className="relative">{t(`landing.journey.entity.${e.id}`)}</span>
                </button>
              ))}
            </div>
            <button type="button" onClick={() => setPlaying((p) => !p)} className="inline-flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-[13px] text-mute transition-colors hover:text-ink">
              {playing ? <Pause size={14} aria-hidden /> : <Play size={14} aria-hidden />}
              {playing ? t('landing.journey.pause') : t('landing.journey.play')}
            </button>
          </div>

          <div className="mt-8 grid gap-8 lg:grid-cols-[1.2fr_1fr] lg:items-center">
            <ol className="flex flex-wrap items-center gap-2 sm:gap-3">
              {current.states.map((s, i) => (
                <li key={`${entity}-${s.key}`} className="flex items-center gap-2 sm:gap-3">
                  <button
                    type="button"
                    onClick={() => { setIndex(i); setPlaying(false) }}
                    aria-current={i === index ? 'step' : undefined}
                    className={cn('relative rounded-xl border px-4 py-3 text-left transition-colors', i === index ? 'border-accent/50 bg-accent-soft/60' : i < index ? 'border-ok/30 bg-ok/[0.04]' : 'border-line bg-paper hover:border-faint/50')}
                  >
                    {i === index && <motion.span layoutId="journey-pulse" className="absolute -inset-px rounded-xl ring-2 ring-accent/40" transition={{ type: 'spring', stiffness: 380, damping: 30 }} />}
                    <span className="relative flex items-center gap-2">
                      {i < index ? <CheckCircle2 size={15} className="text-ok" aria-hidden /> : <span className="grid size-4 place-items-center rounded-full border border-line font-mono text-[10px] text-faint">{i + 1}</span>}
                      <Status value={s.key} tone={s.tone} label={t(`landing.journey.${entity}.${s.key}`)} />
                    </span>
                  </button>
                  {i < current.states.length - 1 && <ChevronRight size={16} className="text-faint" aria-hidden />}
                </li>
              ))}
            </ol>

            <div className="min-h-[132px] rounded-xl border border-hair bg-paper/70 p-5">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={`${entity}-${state.key}`} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.32, ease: EASE }}>
                  <p className="text-[11.5px] font-medium uppercase tracking-[0.14em] text-faint">{t('landing.journey.what_happens')}</p>
                  <p className="mt-2 font-serif text-[24px] leading-tight text-ink">{t(`landing.journey.${entity}.${state.key}`)}</p>
                  <p className="mt-2 text-[14px] leading-relaxed text-mute">{t(`landing.journey.${entity}.${state.key}_text`)}</p>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </Reveal>
    </Block>
  )
}
