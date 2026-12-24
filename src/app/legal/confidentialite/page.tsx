import type { Metadata } from 'next'
import { serverTranslator } from '@/i18n/server'
import PrivacyContent from './content'

export async function generateMetadata(): Promise<Metadata> {
  const t = await serverTranslator()
  return {
    title: t('legal.privacy.meta_title'),
    description: t('legal.privacy.meta_description'),
  }
}

export default function PrivacyPage() {
  return <PrivacyContent />
}
