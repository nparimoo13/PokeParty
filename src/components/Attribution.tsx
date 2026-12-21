/** Data attribution and disclaimer. One copy, in the site footer (the arena overlay hides it). */
export function Attribution({ className = "" }: { className?: string }) {
  return (
    <p className={className}>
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
      ). Night lofi mix via{" "}
      <a className="underline" href="https://www.youtube.com/watch?v=cIZhlFIyJ_Y" target="_blank" rel="noreferrer">
        HITO on YouTube
      </a>
      ; fallback beds by{" "}
      <a className="underline" href="https://opengameart.org/content/lofi-compilation" target="_blank" rel="noreferrer">
        TAD
      </a>{" "}
      and{" "}
      <a className="underline" href="https://opengameart.org/content/chill-lofi-inspired" target="_blank" rel="noreferrer">
        omfgdude
      </a>{" "}
      (CC0 / CC-BY 4.0). Pokémon is © Nintendo, Creatures Inc. and GAME FREAK inc. Not affiliated.
    </p>
  );
}
