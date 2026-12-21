import type { Metadata, Viewport } from "next";
import { Fredoka, Nunito, Pixelify_Sans } from "next/font/google";
import { Attribution } from "@/components/Attribution";
import { SiteMusic } from "@/components/SiteMusic";
import "./globals.css";

const display = Fredoka({ variable: "--font-fredoka", subsets: ["latin"], weight: ["500", "600", "700"] });
const body = Nunito({ variable: "--font-nunito", subsets: ["latin"] });
// Chunky pixel type for the arena, to match the pixel-art sprites.
const pixel = Pixelify_Sans({ variable: "--font-pixelify", subsets: ["latin"], weight: ["400", "500", "600", "700"] });

export const metadata: Metadata = {
  title: "PokéParty: Pokémon trivia with friends",
  description: "Take turns naming Pokémon, moves, Gym Leaders and more. Don't repeat, don't run out of time.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  // Keep the layout viewport stable; GameView follows visualViewport so the input stays above the keyboard.
  interactiveWidget: "resizes-visual",
  themeColor: "#2a2660",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${pixel.variable} h-dvh antialiased`}>
      <body className="flex min-h-dvh flex-col font-sans">
        <SiteMusic />
        {/* A faded neon Pokémon city behind the home, lobby and results screens (the arena covers it). */}
        <div aria-hidden className="city-backdrop" />
        <main className="mx-auto flex w-full max-w-xl flex-1 flex-col px-4 pb-36 pt-[max(1rem,env(safe-area-inset-top))] sm:pt-8">
          {children}
        </main>
        <footer className="mx-auto w-full max-w-xl px-4 pb-[max(9rem,env(safe-area-inset-bottom))] text-center text-[10px] leading-tight text-cream/45">
          <Attribution />
        </footer>
      </body>
    </html>
  );
}
