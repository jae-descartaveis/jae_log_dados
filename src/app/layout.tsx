import type { Metadata } from 'next';
import { Source_Code_Pro, Source_Sans_3 } from 'next/font/google';
import { SessaoDaAba } from '@/components/comum/SessaoDaAba';
import './globals.css';

const sans = Source_Sans_3({ subsets: ['latin'], weight: ['400', '600', '700'], variable: '--font-source-sans' });
const mono = Source_Code_Pro({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-source-code' });

export const metadata: Metadata = {
  title: 'Sistemas de Logística JAE',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${sans.variable} ${mono.variable}`}>
      <body>
        <SessaoDaAba />
        {children}
      </body>
    </html>
  );
}
