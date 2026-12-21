import type { Metadata } from 'next'
import { serverTranslator } from '@/i18n/server'
import PrivacyContent from './content'

export function generateMetadata(): Metadata {
  const t = serverTranslator()
  return {
    title: t('legal.privacy.meta_title'),
    description: t('legal.privacy.meta_description'),
  }
}

export default function PrivacyPage() {
  return <PrivacyContent />
}
