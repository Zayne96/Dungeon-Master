import {
  ABILITIES,
  abilityModifier,
  addScores,
  type Ability,
  type AbilityScores,
} from "./abilities.js";
import { proficiencyBonus, assertLevel } from "./progression.js";
import { SKILLS, SKILL_ABILITY, type Skill } from "./skills.js";
import type {
  Armor,
  ClassDef,
  ClassFeature,
  Id,
  Race,
  Ruleset,
  Trait,
  Weapon,
  Background,
} from "./model.js";
import type { DamageType } from "./hitpoints.js";

/** The persisted, player-chosen part of a character. Everything else is derived. */
export interface Character {
  id: Id;
  name: string;
  level: number;
  raceId: Id;
  classId: Id;
  subclassId?: Id;
  backgroundId: Id;
  abilityMethod: "standard" | "pointBuy" | "rolled" | "manual";
  /** Scores before racial bonuses. */
  baseScores: AbilityScores;
  /** Player-chosen racial bonuses (e.g. half-elf +1/+1). */
  chosenAbilityBonuses?: Partial<AbilityScores>;
  /** Skills picked from class (and race, where the race offers a choice). */
  chosenSkills: Skill[];
  equipment: InventoryEntry[];
  gold: number;
  alignment?: string;
  /** Max HP rolls for levels 2+ (level 1 is always max). Missing entries use the fixed average. */
  hpRolls?: number[];
  hp?: { current: number; temp: number };
  xp?: number;
  token?: TokenStyle;
  details?: Partial<
    Record<"appearance" | "personality" | "ideals" | "bonds" | "flaws" | "backstory", string>
  >;
  createdAt?: string;
}

export interface InventoryEntry {
  item: Id;
  qty: number;
  equipped?: boolean;
}

export interface TokenStyle {
  sigil: string;
  color: string;
  frame: "gilded" | "iron" | "bone" | "verdant";
}

export interface SheetAttack {
  name: string;
  itemId: Id;
  attackBonus: number;
  damage: string;
  damageType: DamageType;
  versatileDamage?: string;
  ability: Ability;
  proficient: boolean;
  range: string;
  properties: string[];
}

export interface CharacterSheet {
  character: Character;
  race: Race;
  class: ClassDef;
  background: Background;
  level: number;
  proficiencyBonus: number;
  scores: AbilityScores;
  modifiers: AbilityScores;
  savingThrows: Record<Ability, { modifier: number; proficient: boolean }>;
  skills: Record<Skill, { modifier: number; proficient: boolean; ability: Ability }>;
  passivePerception: number;
  initiative: number;
  speed: number;
  armorClass: { value: number; breakdown: string };
  maxHp: number;
  hitDice: string;
  attacks: SheetAttack[];
  spellcasting?: { ability: Ability; saveDc: number; attackBonus: number };
  features: (ClassFeature | (Trait & { level?: number; origin: string }))[];
  proficiencies: { armor: string[]; weapons: string[]; tools: string[]; languages: string[] };
  warnings: string[];
}

export class RulesetLookupError extends Error {}

function need<T>(map: Record<Id, T>, id: Id, what: string): T {
  const v = map[id];
  if (!v) throw new RulesetLookupError(`unknown ${what}: ${id}`);
  return v;
}

export function finalScores(c: Character, race: Race): AbilityScores {
  return addScores(c.baseScores, race.abilityBonuses, c.chosenAbilityBonuses ?? {});
}

export function maxHitPoints(
  level: number,
  hitDie: number,
  conMod: number,
  extraPerLevel = 0,
  rolls: number[] = [],
): number {
  assertLevel(level);
  const fixed = hitDie / 2 + 1;
  let hp = hitDie + conMod + extraPerLevel;
  for (let l = 2; l <= level; l++) {
    const r = rolls[l - 2] ?? fixed;
    hp += Math.max(1, r + conMod) + extraPerLevel;
  }
  return Math.max(1, hp);
}

export function computeArmorClass(
  equipped: { armor?: Armor; shield?: Armor },
  mods: AbilityScores,
  klass?: Pick<ClassDef, "unarmoredDefense" | "unarmoredDefenseAllowsShield">,
): { value: number; breakdown: string } {
  const shieldBonus = equipped.shield ? equipped.shield.ac : 0;
  const shieldText = equipped.shield ? ` + ${shieldBonus} shield` : "";
  if (equipped.armor) {
    const a = equipped.armor;
    const dex = a.dexCap === undefined ? mods.dex : Math.min(mods.dex, a.dexCap);
    const dexText = a.dexCap === 0 ? "" : ` + ${dex} DEX`;
    return {
      value: a.ac + dex + shieldBonus,
      breakdown: `${a.ac} ${a.name}${dexText}${shieldText}`,
    };
  }
  const options = [{ value: 10 + mods.dex, breakdown: `10 + ${mods.dex} DEX` }];
  if (klass?.unarmoredDefense && (!equipped.shield || klass.unarmoredDefenseAllowsShield)) {
    const extra = mods[klass.unarmoredDefense];
    options.push({
      value: 10 + mods.dex + extra,
      breakdown: `10 + ${mods.dex} DEX + ${extra} ${klass.unarmoredDefense.toUpperCase()} (Unarmored Defense)`,
    });
  }
  const best = options.reduce((a, b) => (b.value > a.value ? b : a));
  return { value: best.value + shieldBonus, breakdown: best.breakdown + shieldText };
}

export function isWeaponProficient(w: Weapon, klass: ClassDef, race?: Race): boolean {
  const list = [...klass.weaponProficiencies, ...(race?.weaponProficiencies ?? [])];
  return list.includes(w.category) || list.includes(w.id);
}

export function weaponAttack(
  w: Weapon,
  mods: AbilityScores,
  prof: number,
  proficient: boolean,
): SheetAttack {
  let ability: Ability = w.range === "ranged" ? "dex" : "str";
  if (w.properties.includes("finesse")) ability = mods.dex > mods.str ? "dex" : "str";
  const mod = mods[ability];
  const bonus = mod + (proficient ? prof : 0);
  const withMod = (dice: string) => (mod === 0 ? dice : `${dice}${mod > 0 ? "+" : ""}${mod}`);
  const range = w.rangeFt
    ? `${w.rangeFt[0]}/${w.rangeFt[1]} ft`
    : w.properties.includes("reach")
      ? "10 ft"
      : "5 ft";
  const attack: SheetAttack = {
    name: w.name,
    itemId: w.id,
    attackBonus: bonus,
    damage: withMod(w.damage),
    damageType: w.damageType,
    ability,
    proficient,
    range,
    properties: w.properties,
  };
  if (w.versatileDamage) attack.versatileDamage = withMod(w.versatileDamage);
  return attack;
}

export function deriveSheet(c: Character, rules: Ruleset): CharacterSheet {
  assertLevel(c.level);
  const race = need(rules.races, c.raceId, "race");
  const klass = need(rules.classes, c.classId, "class");
  const background = need(rules.backgrounds, c.backgroundId, "background");
  const warnings: string[] = [];

  const scores = finalScores(c, race);
  const modifiers = Object.fromEntries(
    ABILITIES.map((a) => [a, abilityModifier(scores[a])]),
  ) as AbilityScores;
  const pb = proficiencyBonus(c.level);

  const savingThrows = Object.fromEntries(
    ABILITIES.map((a) => {
      const proficient = klass.savingThrows.includes(a);
      return [a, { proficient, modifier: modifiers[a] + (proficient ? pb : 0) }];
    }),
  ) as CharacterSheet["savingThrows"];

  const proficientSkills = new Set<Skill>([
    ...background.skillProficiencies,
    ...(race.skillProficiencies ?? []),
    ...c.chosenSkills,
  ]);
  const skills = Object.fromEntries(
    SKILLS.map((s) => {
      const ability = SKILL_ABILITY[s];
      const proficient = proficientSkills.has(s);
      return [s, { ability, proficient, modifier: modifiers[ability] + (proficient ? pb : 0) }];
    }),
  ) as CharacterSheet["skills"];

  // Equipment
  const equippedItems = c.equipment
    .filter((e) => e.equipped)
    .map((e) => rules.items[e.item])
    .filter((i): i is NonNullable<typeof i> => {
      return Boolean(i);
    });
  for (const e of c.equipment)
    if (!rules.items[e.item]) warnings.push(`Unknown item "${e.item}" ignored`);
  const armors = equippedItems.filter((i): i is Armor => i.type === "armor");
  const armor = armors.find((a) => a.category !== "shield");
  const shield = armors.find((a) => a.category === "shield");
  if (
    armor &&
    !klass.armorProficiencies.includes(armor.category) &&
    !race.armorProficiencies?.includes(armor.category)
  )
    warnings.push(
      `Not proficient with ${armor.name}: disadvantage on STR/DEX rolls and no spellcasting`,
    );
  const tooWeak = Boolean(armor?.strengthRequirement && scores.str < armor.strengthRequirement);
  if (tooWeak && !race.ignoresArmorSpeedPenalty)
    warnings.push(`${armor!.name} needs STR ${armor!.strengthRequirement}: speed reduced by 10 ft`);
  const armorClass = computeArmorClass({ armor, shield }, modifiers, klass);

  let speed = race.speed;
  if (tooWeak && !race.ignoresArmorSpeedPenalty) speed -= 10;

  const weapons = c.equipment
    .map((e) => rules.items[e.item])
    .filter((i): i is Weapon => i?.type === "weapon");
  const seen = new Set<Id>();
  const attacks = weapons
    .filter((w) => (seen.has(w.id) ? false : (seen.add(w.id), true)))
    .map((w) => weaponAttack(w, modifiers, pb, isWeaponProficient(w, klass, race)));

  const maxHp = maxHitPoints(c.level, klass.hitDie, modifiers.con, race.hpPerLevel ?? 0, c.hpRolls);

  const spellcasting = klass.spellcasting && {
    ability: klass.spellcasting.ability,
    saveDc: 8 + pb + modifiers[klass.spellcasting.ability],
    attackBonus: pb + modifiers[klass.spellcasting.ability],
  };

  const features = [
    ...race.traits.map((t) => ({ ...t, origin: race.name })),
    ...klass.features.filter((f) => f.level <= c.level).map((f) => ({ ...f, origin: klass.name })),
    { ...background.feature, origin: background.name },
  ];

  const weaponProfs = [...klass.weaponProficiencies, ...(race.weaponProficiencies ?? [])].map(
    (w) =>
      w === "simple"
        ? "Simple weapons"
        : w === "martial"
          ? "Martial weapons"
          : (rules.items[w]?.name ?? w),
  );
  const armorProfs = [
    ...new Set([...klass.armorProficiencies, ...(race.armorProficiencies ?? [])]),
  ].map((a) => (a === "shield" ? "Shields" : `${a[0]!.toUpperCase()}${a.slice(1)} armor`));

  return {
    character: c,
    race,
    class: klass,
    background,
    level: c.level,
    proficiencyBonus: pb,
    scores,
    modifiers,
    savingThrows,
    skills,
    passivePerception: 10 + skills.perception.modifier,
    initiative: modifiers.dex,
    speed,
    armorClass,
    maxHp,
    hitDice: `${c.level}d${klass.hitDie}`,
    attacks,
    ...(spellcasting ? { spellcasting } : {}),
    features,
    proficiencies: {
      armor: armorProfs,
      weapons: [...new Set(weaponProfs)],
      tools: [...(klass.toolProficiencies ?? []), ...(background.toolProficiencies ?? [])],
      languages: race.languages,
    },
    warnings,
  };
}

/** Validates a character's choices against its ruleset. Empty array = legal. */
export function validateCharacter(c: Character, rules: Ruleset): string[] {
  const errs: string[] = [];
  const race = rules.races[c.raceId];
  const klass = rules.classes[c.classId];
  const bg = rules.backgrounds[c.backgroundId];
  if (!c.name.trim()) errs.push("Your hero needs a name");
  if (!race) errs.push(`Unknown race ${c.raceId}`);
  if (!klass) errs.push(`Unknown class ${c.classId}`);
  if (!bg) errs.push(`Unknown background ${c.backgroundId}`);
  try {
    assertLevel(c.level);
  } catch (e) {
    errs.push((e as Error).message);
  }
  for (const a of ABILITIES) {
    const v = c.baseScores[a];
    if (!Number.isInteger(v) || v < 3 || v > 20)
      errs.push(`${a.toUpperCase()} base score ${v} is out of range`);
  }
  if (race?.abilityChoice) {
    const chosen = Object.entries(c.chosenAbilityBonuses ?? {}).filter(([, v]) => v);
    if (chosen.length !== race.abilityChoice.count)
      errs.push(
        `${race.name} gets +${race.abilityChoice.amount} to ${race.abilityChoice.count} abilities of your choice`,
      );
    for (const [a, v] of chosen) {
      if (v !== race.abilityChoice.amount)
        errs.push(`Bonus to ${a.toUpperCase()} must be +${race.abilityChoice.amount}`);
      if (race.abilityChoice.exclude?.includes(a as Ability))
        errs.push(`${race.name} cannot raise ${a.toUpperCase()} this way`);
    }
  } else if (c.chosenAbilityBonuses && Object.values(c.chosenAbilityBonuses).some(Boolean)) {
    errs.push(`${race?.name ?? "This race"} has no free ability bonuses`);
  }
  if (klass && bg && race) {
    const fixed = new Set<Skill>([...bg.skillProficiencies, ...(race.skillProficiencies ?? [])]);
    const allowedRace = race.skillChoices?.count ?? 0;
    const needed = klass.skillChoices.count + allowedRace;
    const unique = new Set(c.chosenSkills);
    if (unique.size !== c.chosenSkills.length) errs.push("Each skill can only be chosen once");
    for (const s of c.chosenSkills)
      if (fixed.has(s)) errs.push(`You already know ${s} from your race or background`);
    if (c.chosenSkills.length !== needed)
      errs.push(`Choose ${needed} skills (chosen ${c.chosenSkills.length})`);
    const classPool = klass.skillChoices.from === "any" ? null : new Set(klass.skillChoices.from);
    if (classPool) {
      const outside = c.chosenSkills.filter((s) => !classPool.has(s));
      const racePool = race.skillChoices?.from ? new Set(race.skillChoices.from) : null;
      const raceOk =
        outside.length <= allowedRace && outside.every((s) => !racePool || racePool.has(s));
      if (!raceOk) errs.push(`Skills not offered by ${klass.name}: ${outside.join(", ")}`);
    }
  }
  return errs;
}
