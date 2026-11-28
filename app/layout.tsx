import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'SECTOR 3 | F1 Multi-Era Grand Prix Simulator',
  description:
    'Production-grade browser-based F1 racing simulator with 240Hz Pacejka physics, 6 iconic F1 eras, 28 circuits, procedural Web Audio synthesis, and scalable WebGL2 graphics.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="bg-f1-dark text-white antialiased">{children}</body>
    </html>
  );
}
