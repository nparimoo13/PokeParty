/** Data attribution and disclaimer. Shown in the page footer, and inside the full-screen game view. */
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
      ). Pokémon is © Nintendo, Creatures Inc. and GAME FREAK inc. Not affiliated.
    </p>
  );
}
