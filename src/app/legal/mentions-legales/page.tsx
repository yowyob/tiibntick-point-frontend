import type { Metadata } from 'next'
import { serverTranslator } from '@/i18n/server'
import MentionsLegalesContent from './content'

export async function generateMetadata(): Promise<Metadata> {
  const t = await serverTranslator()
  return {
    title: t('legal.mentions_legales.meta_title'),
    description: t('legal.mentions_legales.meta_description'),
  }
}

export default function MentionsLegalesPage() {
  return <MentionsLegalesContent />
}
