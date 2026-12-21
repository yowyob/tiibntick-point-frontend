'use client'

import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

import { Reveal, Spotlight, Stagger, StaggerItem } from '@/components/motion/primitives'
import { cn } from '@/lib/utils'

/** Largeur de page : suit l'écran jusqu'aux très grands moniteurs, avec des marges qui grandissent (comme Go). */
export const WRAP = 'mx-auto w-full max-w-[1760px] px-5 sm:px-8 xl:px-14 2xl:px-20'

/** Une section de la page : pastille, grand titre en serif, introduction, contenu. */
export function Block({ id, badge, title, intro, tinted, children }: { id?: string; badge: string; title: string; intro?: ReactNode; tinted?: boolean; children: ReactNode }) {
  return (
    <section id={id} className={cn('relative scroll-mt-16 py-20 sm:py-28', tinted && 'border-y border-hair bg-sunken/50')}>
      <div className={WRAP}>
        <div className="grid items-end gap-6 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
          <Reveal>
            <p className="inline-flex items-center gap-2 text-[11.5px] font-medium uppercase tracking-[0.16em] text-faint"><span className="h-px w-8 bg-accent" />{badge}</p>
            <h2 className="mt-3 font-serif text-[36px] leading-[1.05] tracking-[-0.01em] text-ink sm:text-[52px] xl:text-[60px]">{title}</h2>
          </Reveal>
          {intro && <Reveal delay={0.1}><p className="text-[15.5px] leading-relaxed text-mute xl:text-[17px] [&_strong]:font-semibold [&_strong]:text-ink">{intro}</p></Reveal>}
        </div>
        <div className="mt-12 space-y-10 sm:mt-16 sm:space-y-14">{children}</div>
      </div>
    </section>
  )
}

/** Trois (ou quatre) cartes à halo : une icône, un titre, un texte. */
export function Concepts({ items, cols = 3 }: { items: Array<{ icon: LucideIcon; title: string; text: string }>; cols?: 3 | 4 }) {
  return (
    <Stagger className={cn('grid gap-4 xl:gap-6', cols === 4 ? 'sm:grid-cols-2 xl:grid-cols-4' : 'md:grid-cols-3')}>
      {items.map(({ icon: Icon, title, text }, i) => (
        <StaggerItem key={title}>
          <Spotlight className="h-full">
            <div className="p-6 xl:p-8">
              <div className="flex items-center justify-between">
                <span className="flex size-11 items-center justify-center rounded-xl border border-line bg-sunken text-mute transition-colors duration-300 group-hover/spot:border-accent/40 group-hover/spot:bg-accent-soft group-hover/spot:text-accent-strong"><Icon size={20} aria-hidden /></span>
                <span className="font-mono text-[12px] text-faint tnum">0{i + 1}</span>
              </div>
              <h3 className="mt-5 text-[17px] font-semibold text-ink">{title}</h3>
              <p className="mt-2 text-[14px] leading-relaxed text-mute">{text}</p>
            </div>
          </Spotlight>
        </StaggerItem>
      ))}
    </Stagger>
  )
}
