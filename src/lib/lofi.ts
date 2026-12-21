/** Royalty-free lofi beds. Original game-town chill, not Pokémon OST. */

export type LofiTrack = {
  src: string;
  title: string;
  artist: string;
  license: "CC0" | "CC-BY 4.0";
  page: string;
};

export const LOFI_TRACKS: LofiTrack[] = [
  {
    src: "/music/rainy-city.mp3",
    title: "Rainy City",
    artist: "TAD",
    license: "CC-BY 4.0",
    page: "https://opengameart.org/content/rainy-city",
  },
  {
    src: "/music/rainy-forest.mp3",
    title: "Rainy Forest",
    artist: "TAD",
    license: "CC0",
    page: "https://opengameart.org/content/lofi-compilation",
  },
  {
    src: "/music/morning-rain.mp3",
    title: "Morning rain",
    artist: "TAD",
    license: "CC0",
    page: "https://opengameart.org/content/lofi-compilation",
  },
  {
    src: "/music/cat-caffe.mp3",
    title: "Cat caffe",
    artist: "TAD",
    license: "CC0",
    page: "https://opengameart.org/content/lofi-compilation",
  },
  {
    src: "/music/florist.mp3",
    title: "Florist",
    artist: "TAD",
    license: "CC0",
    page: "https://opengameart.org/content/lofi-compilation",
  },
  {
    src: "/music/chill-lofi.mp3",
    title: "Chill lofi inspired",
    artist: "omfgdude",
    license: "CC0",
    page: "https://opengameart.org/content/chill-lofi-inspired",
  },
];

export function nextLofiIndex(current: number, delta = 1) {
  const n = LOFI_TRACKS.length;
  return ((current + delta) % n + n) % n;
}
