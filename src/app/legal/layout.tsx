import type { Metadata } from 'next'
import { LegalShell } from '@/components/legal/LegalShell'
import { serverTranslator } from '@/i18n/server'

export function generateMetadata(): Metadata {
  const t = serverTranslator()
  return { title: t('legal.layout.meta_title'), description: t('legal.layout.meta_description') }
}

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return <LegalShell>{children}</LegalShell>
}
