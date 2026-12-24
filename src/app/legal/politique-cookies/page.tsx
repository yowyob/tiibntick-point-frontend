import type { Metadata } from 'next'
import { serverTranslator } from '@/i18n/server'
import CookiesContent from './content'

export async function generateMetadata(): Promise<Metadata> {
  const t = await serverTranslator()
  return {
    title: t('legal.cookies.meta_title'),
    description: t('legal.cookies.meta_description'),
  }
}

export default function CookiesPage() {
  return <CookiesContent />
}
