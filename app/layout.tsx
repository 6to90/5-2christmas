import './globals.css'
import type { Metadata, Viewport } from 'next'

export const metadata: Metadata = { title: 'CHRISTMAS MULTIVERSE · 은하수반' }
export const viewport: Viewport = { width: 'device-width', initialScale: 1 }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  )
}
