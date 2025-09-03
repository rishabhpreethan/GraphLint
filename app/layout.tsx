import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import Image from 'next/image'
import './globals.css'
import ThemeToggle from '../components/ThemeToggle'
import Logo from '../Graphlintlogo.png'

const inter = Inter({ subsets: ['latin'] })

export const metadata: Metadata = {
  title: 'GraphLint',
  description: 'GraphLint — Intelligent code review powered by AI and static analysis',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const noFlash = `(() => { try { var s = localStorage.getItem('theme'); var p = window.matchMedia('(prefers-color-scheme: dark)').matches; var d = s ? s === 'dark' : p; if (d) document.documentElement.classList.add('dark'); } catch(e) {} })();`
  return (
    <html lang="en">
      <head>
        <script dangerouslySetInnerHTML={{ __html: noFlash }} />
        {/* Favicon from imported logo */}
        <link rel="icon" href={(Logo as any).src || (Logo as unknown as string)} type="image/png" sizes="any" />
      </head>
      <body className={inter.className}>
        <div className="w-full border-b border-gray-200 dark:border-gray-800 bg-white/70 dark:bg-black/30 backdrop-blur pixel-card rounded-none">
          <div className="mx-auto max-w-5xl px-4 py-3 flex items-center justify-between">
            <Image src={Logo} alt="GraphLint" width={32} height={32} className="rounded invert dark:invert-0" />
            <ThemeToggle />
          </div>
        </div>
        <main className="mx-auto max-w-5xl px-4 py-6">
          {children}
        </main>
      </body>
    </html>
  )
}
