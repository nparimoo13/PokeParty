import type { Metadata, Viewport } from "next";
import { Fredoka, Nunito, Pixelify_Sans } from "next/font/google";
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
  themeColor: "#2a2660",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${pixel.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <main className="mx-auto flex w-full max-w-xl flex-1 flex-col px-4 pb-4 pt-4 sm:pt-8">{children}</main>
        <footer className="mx-auto w-full max-w-xl px-4 pb-5 text-center text-[11px] leading-relaxed text-cream/45">
          Fan-made, non-commercial. Pokémon data from{" "}
          <a className="underline" href="https://pokeapi.co" target="_blank" rel="noreferrer">
            PokéAPI
          </a>
          ; character, place and group data from{" "}
          <a className="underline" href="https://bulbapedia.bulbagarden.net" target="_blank" rel="noreferrer">
            Bulbapedia
          </a>{" "}
          (
          <a className="underline" href="https://creativecommons.org/licenses/by-nc-sa/2.5/" target="_blank" rel="noreferrer">
            CC BY-NC-SA 2.5
          </a>
          ). Pokémon is © Nintendo, Creatures Inc. and GAME FREAK inc. Not affiliated.
        </footer>
      </body>
    </html>
  );
}
