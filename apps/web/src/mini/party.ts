import { type Ruleset, type Skill } from "@dnd/rules-engine";
import {
  draftToCharacter,
  emptyDraft,
  suggestedSlots,
  defaultToken,
} from "../screens/creator-logic";
import { newId, characterStore } from "../state/stores";
export const guild = [
  { name: "Seren", role: "paladin", paint: "#b82b32", skills: ["athletics", "persuasion"] },
  { name: "Thorn", role: "ranger", paint: "#247761", skills: ["nature", "survival", "stealth"] },
  { name: "Ilya", role: "wizard", paint: "#3c60ae", skills: ["arcana", "history"] },
];
export function recruit(rules: Ruleset) {
  const party = guild.map(({ name, role, paint, skills }) => {
    const base = emptyDraft();
    const c = draftToCharacter(
      {
        ...base,
        name,
        classId: role,
        raceId: "human",
        backgroundId: "acolyte",
        chosenSkills: skills as Skill[],
        slots: suggestedSlots(base.pool, rules.classes[role]!),
        token: { ...defaultToken(role), color: paint },
      },
      rules,
      newId(),
    );
    return c;
  });
  characterStore.set((all) => [...all, ...party]);
  return party;
}
