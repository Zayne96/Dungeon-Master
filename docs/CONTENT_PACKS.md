# Content packs

A content pack is a JSON file that adds or replaces races, classes, backgrounds and items. Import it from the app's **Library** page. Imported packs are stored only on your device (later: in your private campaign server) and are never committed to this repo.

Start from [`examples/content-packs/example-homebrew.json`](../examples/content-packs/example-homebrew.json).

## Top level

```json
{
  "format": "dnd-digital-pack",
  "formatVersion": 1,
  "id": "my-homebrew",
  "name": "My Homebrew",
  "version": "0.1.0",
  "author": "optional",
  "license": "optional",
  "attribution": "optional, shown on the credits page",
  "races": [],
  "classes": [],
  "backgrounds": [],
  "items": []
}
```

- `id` values are lowercase-kebab-case (pack ids may also contain dots).
- Packs load in order: built-in SRD, built-in Originals, then your imports. **A later entry with the same id replaces the earlier one**, so you can override any SRD entry with a fuller version. The Library lists every override.
- Abilities: `str dex con int wis cha`. Skills use camelCase (`sleightOfHand`, `animalHandling`).
- Damage types: `acid bludgeoning cold fire force lightning necrotic piercing poison psychic radiant slashing thunder`.

## Entries

The authoritative schema is [`packages/content/src/schema.ts`](../packages/content/src/schema.ts). Summary:

**Race:** `id, name, summary, size ("Small"|"Medium"), speed, abilityBonuses {dex: 2}, abilityChoice? {count, amount, exclude?}, darkvision?, languages[], extraLanguages?, skillProficiencies?, skillChoices? {count, from?}, weaponProficiencies? (item ids), armorProficiencies?, resistances?, ignoresArmorSpeedPenalty?, hpPerLevel?, traits [{name, description}]`

**Class:** `id, name, summary, hitDie (6|8|10|12), primaryAbilities[], savingThrows [2], armorProficiencies ("light"|"medium"|"heavy"|"shield")[], weaponProficiencies ("simple"|"martial"|item id)[], toolProficiencies?, skillChoices {count, from: skill[] | "any"}, spellcasting? {ability, progression: "full"|"half"|"pact"}, unarmoredDefense? (ability), unarmoredDefenseAllowsShield?, subclassLevel, subclassName, subclasses [{id, name, summary}], features [{level, name, description}], equipmentKits [{id, label, items [{item, qty?}]}]`

**Background:** `id, name, summary, skillProficiencies[], toolProficiencies?, extraLanguages?, equipment [{item, qty?}], gold, feature {name, description}, suggestedTraits?`

**Item:** one of

- `{type: "weapon", id, name, category: "simple"|"martial", range: "melee"|"ranged", damage: "1d8", damageType, properties[], versatileDamage?, rangeFt? [normal, long]}`
- `{type: "armor", id, name, category: "light"|"medium"|"heavy"|"shield", ac, dexCap?, strengthRequirement?, stealthDisadvantage?}`
- `{type: "gear", id, name, description?}`

All items accept optional `cost`, `weight`, `description`.

## Coming later

Spells, monsters, conditions, maps, images (portraits, token art) and campaign modules will be added to the format as their milestones land. The `formatVersion` will bump when that happens, and older packs will keep loading.
