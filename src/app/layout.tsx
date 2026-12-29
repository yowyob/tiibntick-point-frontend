import { ServiceWorkerRegistration } from "@/components/shell/ServiceWorkerRegistration"
import type { Metadata } from 'next'
//import { Analytics } from '@vercel/analytics/next'
import '@/app/globals.css'
import { Instrument_Sans, Instrument_Serif, JetBrains_Mono } from 'next/font/google'
import { MotionProvider } from '@/components/motion/primitives'
import { SlowLoader } from '@/components/ui/slow-loader'

// Polices de la console TiiBnTick (les mêmes que Go et Entry), auto-hébergées au build : aucun appel à Google à l'exécution.
const sans = Instrument_Sans({ subsets: ['latin'], variable: '--font-sans-ui', display: 'swap' })
const serif = Instrument_Serif({ subsets: ['latin'], weight: '400', style: ['normal', 'italic'], variable: '--font-serif-ui', display: 'swap' })
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono-ui', display: 'swap' })
import { ThemeProvider } from '@/components/theme-provider'
import { AuthProvider } from '@/context/AuthContext'
import { AccountProvider } from '@/context/AccountContext'
import { ProfilePhotoProvider } from '@/context/ProfilePhotoContext'
import { cookies } from 'next/headers'
import ThemeCookieSync from '@/components/theme-cookie-sync'
import { Toaster } from '@/components/ui/toaster'
import { I18nProvider } from '@/context/I18nContext'
import { requestLanguage, serverTranslator } from '@/i18n/server'

export async function generateMetadata(): Promise<Metadata> {
  const t = await serverTranslator()
  return { title: t('meta.title'), description: t('meta.description'), icons: {
    icon: [
      { url: '/brand/favicon.ico', sizes: 'any' },
      { url: '/brand/icon-32.png', type: 'image/png', sizes: '32x32' },
      { url: '/brand/icon-192.png', type: 'image/png', sizes: '192x192' },
    ],
    apple: '/brand/icon-180.png',
  }, }
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  // Read theme cookie on the server to keep SSR class consistent
  // Support both API shapes: cookies may be a function (cookies()) or an object (cookies)
  const cookieStore: any = typeof cookies === 'function' ? await cookies() : cookies;
  let themeCookie = 'light';
  try {
    const getter = cookieStore?.get; // could be function
    const raw = typeof getter === 'function' ? getter.call(cookieStore, 'theme') : cookieStore?.get?.('theme');
    if (raw) {
      // raw can be string or { value }
      themeCookie = typeof raw === 'string' ? raw : (raw?.value ?? 'light');
    }
  } catch (e) {
    // fallback
    themeCookie = 'light';
  }

  const language = await requestLanguage()

  return (
    <html lang={language} suppressHydrationWarning className={`${sans.variable} ${serif.variable} ${mono.variable} ${themeCookie === 'dark' ? 'dark' : 'light'}`} style={{ colorScheme: themeCookie as any }}>
      <body className={`font-sans antialiased`}>
        <ThemeProvider attribute="class">
          <MotionProvider>
            <AuthProvider>
              <I18nProvider initialLanguage={language}>
                <AccountProvider>
                <ProfilePhotoProvider>
                {children}
                {/* Client component that keeps the cookie in sync when theme changes */}
                <ThemeCookieSync />
                <Toaster />
                <ServiceWorkerRegistration />
                <SlowLoader />
                </ProfilePhotoProvider>
                </AccountProvider>
              </I18nProvider>
            </AuthProvider>
          </MotionProvider>
        </ThemeProvider>
        {/* <Analytics /> */}
      </body>
    </html>
  )
}
