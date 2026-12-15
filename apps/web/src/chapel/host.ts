import { type CharacterSheet } from "@dnd/rules-engine";
import { parseReply, view, type Game } from "./game";
export async function consult(
  game: Game,
  sheet: CharacterSheet,
  input: string,
  signal: AbortSignal,
) {
  const { state, choices, items } = view(game);
  const result = await fetch("./dm", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      hero: { name: sheet.character.name, profession: sheet.class.name, level: sheet.level, items },
      scene: state.scene?.description,
      clues: state.journal.slice(-10),
      history: state.story.slice(-10).map(({ speaker, text }) => ({ speaker, text })),
      options: choices.map((c) => c.label),
      input,
    }),
    signal,
  });
  if (!result.ok) throw Error("No local DM available.");
  return parseReply(await result.json(), choices.length);
}
