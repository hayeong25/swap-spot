import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@fontsource-variable/noto-sans-kr';
import './globals.css';

export const metadata: Metadata = {
  title: 'Swap Spot - 실시간 환율 모니터',
  description: '11개 주요 통화의 환율, 일별 매매기준율, 환전 타이밍과 하락 확률을 보여줍니다.',
  icons: { icon: { url: '/swap-spot.png', type: 'image/png', sizes: '96x96' } },
};
export const viewport: Viewport = { themeColor: '#eaf0f5' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="ko"><body>{children}</body></html>;
}
