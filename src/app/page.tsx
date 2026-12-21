'use client'

import { motion, useMotionValueEvent, useScroll } from 'framer-motion'
import { ArrowUp } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'

import { LanguageSwitcher } from '@/components/LanguageSwitcher'
import { Hero } from '@/components/landing/Hero'
import { Journey } from '@/components/landing/Journey'
import { WRAP } from '@/components/landing/parts'
import { Account, Control, Cta, Faq, Fees, How, Marquee } from '@/components/landing/Sections'
import { ScrollProgress } from '@/components/motion/primitives'
import { ThemeToggle } from '@/components/theme-toggle'
import { Brand } from '@/components/ui/brand'
import { buttonVariants } from '@/components/ui/button'
import { useAuth } from '@/context/AuthContext'
import { useT } from '@/context/I18nContext'
import { cn } from '@/lib/utils'

const NAV = [
  ['cycle', 'landing.nav.cycle'],
  ['how', 'landing.nav.how'],
  ['control', 'landing.nav.control'],
  ['fees', 'landing.nav.fees'],
  ['faq', 'landing.nav.faq'],
] as const

/** Repère la section visible pour mettre le lien du menu en évidence. */
function useActiveSection() {
  const [active, setActive] = useState<string>('')
  useEffect(() => {
    const seen = new Map<string, number>()
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting ? e.intersectionRatio : 0)
        const best = [...seen.entries()].sort((a, b) => b[1] - a[1])[0]
        setActive(best && best[1] > 0 ? best[0] : '')
      },
      { rootMargin: '-30% 0px -55% 0px', threshold: [0, 0.1, 0.4, 0.8] },
    )
    NAV.forEach(([id]) => { const el = document.getElementById(id); if (el) io.observe(el) })
    return () => io.disconnect()
  }, [])
  return active
}

export default function Landing() {
  const t = useT()
  const { user } = useAuth()
  const active = useActiveSection()
  const { scrollY } = useScroll()
  const [scrolled, setScrolled] = useState(false)
  useMotionValueEvent(scrollY, 'change', (y) => setScrolled(y > 24))

  return (
    <div className="min-h-screen bg-paper">
      <ScrollProgress />
      <header className={cn('sticky top-0 z-40 border-b backdrop-blur transition-[background-color,border-color,box-shadow] duration-300', scrolled ? 'border-line bg-paper/90 shadow-[0_8px_30px_-18px_rgb(var(--scrim)/0.35)]' : 'border-transparent bg-paper/60')}>
        <div className={cn(WRAP, 'flex h-14 items-center gap-3')}>
          <Link href="/" aria-label={t('landing.nav.home')}><Brand tag={t('brand.tag')} /></Link>
          <nav aria-label={t('landing.nav.label')} className="ml-4 hidden items-center gap-0.5 lg:flex">
            {NAV.map(([id, key]) => (
              <a key={id} href={`#${id}`} aria-current={active === id ? 'true' : undefined} className={cn('relative whitespace-nowrap rounded-md px-3 py-1.5 text-[13.5px] transition-colors hover:bg-sunken hover:text-ink', active === id ? 'text-ink' : 'text-mute')}>
                {t(key)}
                {active === id && <motion.span layoutId="nav-active" className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-accent" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1.5">
            <Link href="/relay-points" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'hidden md:inline-flex')}>{t('landing.nav.find')}</Link>
            <LanguageSwitcher />
            <ThemeToggle />
            {user ? (
              <Link href="/rp-manager" className={cn(buttonVariants({ size: 'sm' }))}>{t('landing.nav.space')}</Link>
            ) : (
              <>
                <Link href="/login" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'hidden sm:inline-flex')}>{t('landing.nav.login')}</Link>
                <Link href="/relay-points/postuler" className={cn(buttonVariants({ size: 'sm' }), 'hidden sm:inline-flex')}>{t('landing.nav.apply')}</Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        <Hero />
        <Marquee />
        <Journey />
        <How />
        <Control />
        <Fees />
        <Account />
        <Faq />
        <Cta />
      </main>

      <footer className="border-t border-line bg-sunken/50">
        <div className={cn(WRAP, 'flex flex-wrap items-center justify-between gap-6 py-10')}>
          <div>
            <Brand tag={t('brand.tag')} />
            <p className="mt-3 max-w-xs text-[13px] leading-relaxed text-mute">{t('landing.footer.text')}</p>
          </div>
          <nav aria-label={t('landing.footer.legal')} className="flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-mute">
            <Link href="/legal/mentions-legales" className="hover:text-ink">{t('landing.footer.mentions')}</Link>
            <Link href="/legal/confidentialite" className="hover:text-ink">{t('landing.footer.privacy')}</Link>
            <Link href="/legal/conditions-generales" className="hover:text-ink">{t('landing.footer.terms')}</Link>
            <Link href="/legal/politique-cookies" className="hover:text-ink">{t('landing.footer.cookies')}</Link>
          </nav>
          <a href="#top" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }) }} className="inline-flex items-center gap-2 text-[13px] text-mute hover:text-ink"><ArrowUp size={14} aria-hidden />{t('landing.footer.top')}</a>
        </div>
      </footer>
    </div>
  )
}
