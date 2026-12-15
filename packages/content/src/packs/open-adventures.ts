import type { ContentPackInput } from "../schema.js";

/**
 * Openly licensed adventures by other authors, adapted to run in D&D Digital.
 * Both are CC BY-SA 4.0: this file (and only this file) is shared under the
 * same licence. Credits are shown in the Library and the lobby.
 * Sources: packages/content/open-adventures/.
 */

const sc = (str: number, dex: number, con: number, int: number, wis: number, cha: number) => ({
  str,
  dex,
  con,
  int,
  wis,
  cha,
});

/** Stat blocks from Science of Frost (CC BY-SA 4.0), converted to this app's format. */
const monsters: NonNullable<ContentPackInput["monsters"]> = [
  {
    id: "frostbound-sentinel",
    name: "Frostbound Sentinel",
    size: "Large",
    type: "elemental",
    alignment: "neutral",
    ac: 18,
    acNote: "natural armour",
    hp: "16d10+32",
    speed: "30 ft, fly 60 ft (hover)",
    scores: sc(18, 14, 15, 10, 14, 12),
    savingThrows: { dex: 5, con: 5 },
    skills: { perception: 6 },
    resistances: ["cold"],
    immunities: ["poison"],
    conditionImmunities: ["poisoned"],
    senses: "darkvision 120 ft, passive Perception 16",
    languages: "Primordial",
    cr: "8",
    summary: "An ethereal guardian of living ice with glowing eyes.",
    traits: [
      {
        name: "Legendary Resistance (3/day)",
        description: "If it fails a saving throw, it can choose to succeed instead.",
      },
      {
        name: "Legendary Actions (3)",
        description:
          "At the end of another creature's turn: Frost Nova (15 ft burst, DC 15 DEX save or 4d6 cold and restrained for 1 round, half on a save), Blizzard Step (teleport 30 ft), or Shielding Frost (resistance to all damage until its next turn).",
      },
    ],
    actions: [
      { name: "Multiattack", description: "Two longsword attacks or two ice shard attacks." },
      {
        name: "Longsword",
        attackBonus: 7,
        damage: "2d8+4",
        damageType: "slashing",
        reach: "10 ft",
        description: "Plus 7 (2d6) cold damage.",
      },
      {
        name: "Ice Shard",
        attackBonus: 5,
        damage: "2d6+4",
        damageType: "cold",
        reach: "range 60 ft",
      },
      {
        name: "Chilling Aura",
        recharge: "5-6",
        damage: "4d6",
        damageType: "cold",
        save: { ability: "con", dc: 14, onSave: "half" },
        description: "15 ft radius; creatures starting their turn in it save or take the damage.",
      },
    ],
  },
  {
    id: "draven-blackthorn",
    name: "Draven Blackthorn",
    size: "Medium",
    type: "humanoid (tiefling)",
    alignment: "neutral evil",
    ac: 17,
    hp: "20d10+90",
    speed: "30 ft",
    scores: sc(12, 16, 14, 20, 12, 18),
    savingThrows: { wis: 6, cha: 9 },
    skills: { arcana: 12, history: 12, insight: 6, investigation: 12 },
    resistances: ["fire"],
    immunities: ["poison"],
    conditionImmunities: ["poisoned"],
    senses: "darkvision 120 ft, passive Perception 11",
    languages: "Common, Infernal, Abyssal",
    cr: "17",
    summary:
      "A tiefling warlock-scientist wreathed in shadow. Very strong as written: lower his hit points and drop his highest spells for a party under level 11.",
    traits: [
      {
        name: "Spellcasting",
        description:
          "Spell save DC 17, +9 to hit. Armor of Agathys, Hex, Hold Person, Counterspell, Fireball, Dimension Door, Cone of Cold, Dominate Person and more.",
      },
      {
        name: "Fiendish Resilience",
        description: "Resistance to damage from spells and magical effects.",
      },
      {
        name: "Aura of Shadows",
        description: "Half cover against ranged attacks and spells; advantage on Stealth.",
      },
      {
        name: "Legendary Resistance (3/day)",
        description: "If he fails a saving throw, he can choose to succeed instead.",
      },
      {
        name: "Legendary Actions (3)",
        description:
          "Eldritch Blast, Teleport 60 ft, or Warlock's Curse (bonus damage against one cursed creature for 1 minute).",
      },
    ],
    actions: [
      {
        name: "Eldritch Blast",
        attackBonus: 9,
        damage: "1d10+4",
        damageType: "force",
        reach: "range 120 ft",
        description: "Can push the target 10 ft.",
      },
      { name: "Shadow Blade", attackBonus: 9, damage: "3d8", damageType: "psychic" },
    ],
  },
];

export const openAdventuresPack: ContentPackInput = {
  format: "dnd-digital-pack",
  formatVersion: 1,
  id: "open-adventures",
  name: "Open adventures",
  version: "1.0.0",
  license: "CC BY-SA 4.0",
  attribution:
    "Aid the Elderly, copyright 2024 Tino Didriksen (tinodidriksen.com), CC BY-SA 4.0. Science of Frost by oelburk (github.com/oelburk/dnd-one-shots), CC BY-SA 4.0. Adapted for D&D Digital.",
  description: "Free one-shot adventures shared under Creative Commons, ready for the DM to run.",
  monsters,
  campaigns: [
    {
      id: "aid-the-elderly",
      title: "Aid the Elderly",
      summary:
        "A little old lady needs help with a spring cleaning ritual and feeding her cats. Her house is bigger on the inside, time runs strangely on its upper floors, and a white cat in the attic seems desperate to say something. A one-session mystery for one or more characters, with no combat expected.",
      levels: "any (1-20)",
      tone: "Cosy mystery with a sinister undertow",
      credit:
        "Aid the Elderly, copyright 2024 Tino Didriksen (https://tinodidriksen.com/), from https://github.com/TinoDidriksen/dnd. Licensed CC BY-SA 4.0. Adapted for D&D Digital: split into chapters, scenes and NPC notes added; the original text is kept.",
      license: "CC BY-SA 4.0",
      hooks: [
        "In a tavern, a little old lady asks for strong, kind folk to help with her spring cleaning and her cats, and offers fair coin.",
        "A notice on the market board: 'Help wanted for one day. Chores, cats, tea. Ask at the narrow house with the blue door.'",
      ],
      npcs: [
        {
          name: "Elara",
          role: "The old lady (secretly Archmage Lady Elara Timell)",
          description:
            "Small, bright-eyed, fond of colours and tea. Polite, a little hurried. Never gives her full name, title or the ritual's purpose until it is done.",
          wants: "The chores done today, by helpers who don't understand what they are doing.",
        },
        {
          name: "The white cat",
          role: "The bound demon in the attic",
          description:
            "A white cat that stares too long. Its speech is mangled Primordial; it answers yes or no questions with a raised paw, truthfully but twisting where it can.",
          wants: "To be set free and claim Elara's soul.",
        },
        {
          name: "Haston",
          role: "Butcher's son at the market",
          description: "New behind the counter, sells false kraken meat to 'tourists'.",
        },
        {
          name: "Frimtol",
          role: "Haston's father, the butcher",
          description:
            "Old trader who knows exactly who Lady Elara is and is mortified by his son.",
        },
        {
          name: "The florist",
          role: "Market stallholder",
          description: "Tries to pass off dyed dahlias and dandelions as the real thing.",
        },
        {
          name: "The monk",
          role: "Incense maker near the market",
          description: "Calm and skilled; notices if flowers are a different colour on the inside.",
        },
      ],
      chapters: [
        {
          title: "Tea with a little old lady",
          summary:
            "The party meets the old lady, enters her narrow townhouse (bigger on the inside) and hears the chores over tea.",
          goal: "Agree to help and learn the three chores.",
          scenes: [
            {
              title: "The narrow house",
              description:
                "A small one-storey townhouse boxed in by taller buildings. Inside: a cosy living room on the ground floor, where it is always noon, and stairs going both up and down.",
              map: "town",
              ambience: "town",
              npcs: ["Elara"],
              secrets: [
                "A white cat watches from the attic window (Perception DC 20 on arrival).",
                "Everyone's tea tastes different though it came from one pot.",
                "Spells other than Detect Magic are hard to cast in the tower (d20, 15+).",
              ],
              treasure: [],
            },
          ],
          text: "## Background\nHundreds of years ago during a great war in a battle going poorly, Archmage Lady Elara Timell made a desperate bargain with one of the primordial demons she had enslaved to fight at her side. She would live a full, long, and healthy life in exchange for her soul upon death. This let her overload her magic without fear of dying, thus winning the battle and eventually the war.\n\nAnd then she noticed a loophole in the contract: If she imprisoned the demon so that it could not claim her soul, she could live forever, in good health. She promptly did so. But the seal only lasts about a decade per casting, becoming weakest around the time where the stars align a certain way.\n\nElara has long since become a quiet force for good. She mostly keeps to herself, and her studies of the skies and other planes.\n\nA few renewal cycles back, the seal got so weak that the demon managed to curse Elara. From that point on, the seal can only be fully renewed by someone who doesn't know they are doing it. The more the person knows, the weaker the seal will be, meaning Elara herself cannot renew it at all. Thus, she enlists aid from taverns and passersby, in the guise of an old lady who needs help with a spring cleaning ritual and feeding her cats.\n\nThis time, the seal is weak enough that the demon can communicate a little, and play some simple tricks on Elara.\n\n## Running the Adventure\nElara will not reveal her full name, title, or occupation until it is relevant. Unless the characters specifically ask, don't even mention her name is Elara. She is merely an old lady who needs help, and she likes colours.\n\nElara will not reveal the true purpose of the ritual, even at the pain of death. Doing so would render the ritual moot, and the demon would break free and harvest her soul. She can be pressed to reveal snippets to make her case and make the party proceed, but the more she reveals, the weaker the final seal will be, requiring her to renew it much sooner than the normal decade. Only after the renewal is complete will she answer all questions.\n\nThe role of the DM is to make it ambiguous whether the players should help Elara or the demon. There are plenty of hints to make the players distrust Elara. On one hand, there is a little old lady who could answer all the questions but doesn't want to, and is in a bit of a rush to have the ritual completed, and on the other hand there is a demon that wants to break free but can't communicate properly.\n\nIf the characters attack Elara, her full mage robes and regalia will reveal itself and rebuff the attack. She won't be hostile at first, but instead ask what spurred them to attack her. If it was because of the demon, she will plead not to trust it, but instead trust her and finish the ritual. If the characters continue hostilities, Elara will defend herself as an appropriately levelled archmage, and she will be very disappointed in the characters. She cannot be killed through ordinary means while the demon remains bound, but she can be knocked unconscious.\n\nIt is more interesting if a key aspect of the demon is unknown to the players. This writeup uses Primordial aspect and language, but if the characters know Primordial then substitute it for something else.\n\nElara's house is bigger on the inside. It is in fact a small mage tower, with extradimensional space for multiple floors and a garden. Time also works slightly differently - at the ground floor it is always noon, and it gets later in the day the higher up you go, while still remaining the same time beyond the tower. Characters shouldn't notice this right away, but if they naturally comment on the peculiar behaviour, then inform them as needed.\n\nThe tower resists foreign magic. Anyone besides Elara trying to cast a spell other than *Detect Magic* must first roll a D20. On a 15 or above, the spell succeeds, but the caster can feel how difficult it was to cast. On a failure, the spell slot is expended but the spell won't cast. Any continuous effect will wear off after a very short while (e.g., Druid *Wild Shape* will dispel itself after a few minutes at most). Casting *Detect Magic* will privately reveal to the caster that everything around them is magic (walls, floor, furniture, everything), rendering the result both informative and worthless.\n\nCasting a spell using a higher spell slot will lower the difficulty by 5 for each level above (e.g. casting *Detect Evil and Good* using a level 2 slot is DC10), but the effect is capped at the lowest possible level.\n\nMagic items and creatures brought in from the outside are not inherently affected - it is not an anti-magic field - but using them to cast spells or cause effects is subject to the same resistance.\n\n### Items\n#### Amulet of Half Tongues (*Wondrous item, rare, 500 gp*)\nHold the amulet in both hands and name a language. For the next hour, the wearer of the amulet can talk in that language. Only talk, though. They cannot understand the language, but they can read texts in the language out loud and translate into the language, without consciously comprehending what they are saying. The language can be changed once the effect wears off.\n\n### Street View\nElara's home is a small one story townhouse (25 by 20 feet), tightly boxed in on all sides by taller buildings. She will invite the party in for tea (proceed to Ground Floor) while she lays out the chores she needs doing.\n\nWhen entering the first time, everyone rolls Perception (DC 20). If any succeed, privately tell that character that they notice a white cat looking down at them from the attic.\n\nIf asked, Elara will say that the white cat is one of her other cats, since all her cats can change colour. She likes colours, and especially things that can change colour.\n\n### Ground Floor\nThe entrance has stairs going both up and down. Elara invites the party into the living room and goes to the kitchen to make tea, which she comes back and offers everyone. She will not be offended if someone declines a cup. Everyone gets a different flavour, even though it was poured from the same teapot, but unless someone mentions it or rolls to detect poison, this is probably not noticed.\n\nElara will mostly stay on this floor in the living room, patiently waiting for the chores to be done.",
        },
        {
          title: "The chores",
          summary:
            "Feed the five cats with the right meats, arrange the coloured rocks and light candles on every floor, and place true flowers and incense before the cat statues. The market traders cheat; a rock and a statue are missing; each floor is later in the day.",
          goal: "Finish the three chores, or find out what is really going on.",
          scenes: [
            {
              title: "The market",
              description:
                "The butcher's shop (Haston and his father Frimtol), the florist, and a monk who makes incense.",
              map: "town",
              ambience: "town",
              npcs: ["Haston", "Frimtol", "The florist", "The monk"],
              secrets: [
                "The kraken meat is fake until Lady Elara's name is mentioned.",
                "The dahlias and dandelions are dyed (Insight DC 15).",
              ],
              treasure: [],
            },
            {
              title: "The tower floors",
              description:
                "Cats' room and cages on the first floor; bedrooms on the second; an arboretum on the third; an orrery and telescope on the fourth. Rocks, candles and cat statues on each floor. The light outside grows later as you climb.",
              map: "dungeon",
              ambience: "silence",
              npcs: ["Elara"],
              secrets: [
                "Fed cats shimmer with magic (Perception DC 15).",
                "Each ritual step leaves the helper more tired and the air colder.",
                "One rock and the third-floor statue are missing.",
                "Scrolls under the eastern bed are magical (Arcana DC 15).",
                "The telescope points at a once-a-decade star alignment.",
                "A hidden hatch on the fourth floor leads up to the attic (Investigation DC 20).",
              ],
              treasure: [],
            },
          ],
          text: "## Background\nHundreds of years ago during a great war in a battle going poorly, Archmage Lady Elara Timell made a desperate bargain with one of the primordial demons she had enslaved to fight at her side. She would live a full, long, and healthy life in exchange for her soul upon death. This let her overload her magic without fear of dying, thus winning the battle and eventually the war.\n\nAnd then she noticed a loophole in the contract: If she imprisoned the demon so that it could not claim her soul, she could live forever, in good health. She promptly did so. But the seal only lasts about a decade per casting, becoming weakest around the time where the stars align a certain way.\n\nElara has long since become a quiet force for good. She mostly keeps to herself, and her studies of the skies and other planes.\n\nA few renewal cycles back, the seal got so weak that the demon managed to curse Elara. From that point on, the seal can only be fully renewed by someone who doesn't know they are doing it. The more the person knows, the weaker the seal will be, meaning Elara herself cannot renew it at all. Thus, she enlists aid from taverns and passersby, in the guise of an old lady who needs help with a spring cleaning ritual and feeding her cats.\n\nThis time, the seal is weak enough that the demon can communicate a little, and play some simple tricks on Elara.\n\n## Running the Adventure\nElara will not reveal her full name, title, or occupation until it is relevant. Unless the characters specifically ask, don't even mention her name is Elara. She is merely an old lady who needs help, and she likes colours.\n\nElara will not reveal the true purpose of the ritual, even at the pain of death. Doing so would render the ritual moot, and the demon would break free and harvest her soul. She can be pressed to reveal snippets to make her case and make the party proceed, but the more she reveals, the weaker the final seal will be, requiring her to renew it much sooner than the normal decade. Only after the renewal is complete will she answer all questions.\n\nThe role of the DM is to make it ambiguous whether the players should help Elara or the demon. There are plenty of hints to make the players distrust Elara. On one hand, there is a little old lady who could answer all the questions but doesn't want to, and is in a bit of a rush to have the ritual completed, and on the other hand there is a demon that wants to break free but can't communicate properly.\n\nIf the characters attack Elara, her full mage robes and regalia will reveal itself and rebuff the attack. She won't be hostile at first, but instead ask what spurred them to attack her. If it was because of the demon, she will plead not to trust it, but instead trust her and finish the ritual. If the characters continue hostilities, Elara will defend herself as an appropriately levelled archmage, and she will be very disappointed in the characters. She cannot be killed through ordinary means while the demon remains bound, but she can be knocked unconscious.\n\nIt is more interesting if a key aspect of the demon is unknown to the players. This writeup uses Primordial aspect and language, but if the characters know Primordial then substitute it for something else.\n\nElara's house is bigger on the inside. It is in fact a small mage tower, with extradimensional space for multiple floors and a garden. Time also works slightly differently - at the ground floor it is always noon, and it gets later in the day the higher up you go, while still remaining the same time beyond the tower. Characters shouldn't notice this right away, but if they naturally comment on the peculiar behaviour, then inform them as needed.\n\nThe tower resists foreign magic. Anyone besides Elara trying to cast a spell other than *Detect Magic* must first roll a D20. On a 15 or above, the spell succeeds, but the caster can feel how difficult it was to cast. On a failure, the spell slot is expended but the spell won't cast. Any continuous effect will wear off after a very short while (e.g., Druid *Wild Shape* will dispel itself after a few minutes at most). Casting *Detect Magic* will privately reveal to the caster that everything around them is magic (walls, floor, furniture, everything), rendering the result both informative and worthless.\n\nCasting a spell using a higher spell slot will lower the difficulty by 5 for each level above (e.g. casting *Detect Evil and Good* using a level 2 slot is DC10), but the effect is capped at the lowest possible level.\n\nMagic items and creatures brought in from the outside are not inherently affected - it is not an anti-magic field - but using them to cast spells or cause effects is subject to the same resistance.\n\n## Chores for Elara\nThe chores that Elara wants done are:\n\n### 1) Feed the cats\nThere are five cats in her back garden hiding from the noon sun under the shade of a tree, and they need food. The party must go to the market to a specific shop and buy beef, chicken, deer, and kraken meat. Elara will ask if anyone can read Infernal or Abyssal, and if not then she shrugs it off and says she can write down the name for comparison. She will also provide a purse to pay for it all.\n\nThe shopkeeper, Haston, will sell the party false kraken meat. It is highly unlikely anyone will have the skill to detect this. When returning to Elara, she will ask if it's genuine, and taste a tiny morsel to determine that it is not. She will ask who sold them this meat, because \"*I've been a good customer for years, and they should know better!*\". When told that Haston was the shopkeeper, she will say \"*Oh! I supposed it was a matter of time before the son took over. It has been a decade after all. Well then, go back and ask for genuine kraken meat. And I don't like to do this, but if they keep being obstinate then tell them Elara sent you.*\". This might be the first time Elara's name comes up.\n\nHaston will mutter something about \"*…you tourists don't know the real stuff from this anyway…*\" and if pushed will say that yes, they do have real kraken meat, but it is reserved for important clients. Haston doesn't know who Elara is, but the commotion will attract the attention of his father, Frimtol, in the back rooms who will come out and ask what the ruckus is about, and repeat that kraken meat is reserved for respectable clients. As soon as Frimtol hears Elara mentioned, he will shush Haston and say \"*My deepest apologies! You should have said so right away. Agents of Lady Elara will of course have the finest kraken meat. It's been so long, I simply forgot to inform my son of this standing arrangement, back when he took over running the day to day business.*\". Elara will confirm this is genuine meat.\n\nThe actual feeding of the cats involves getting them to their individual cages on the first floor, since they are rather competitive about food. And they should stay in the cages for a while after. There is a ladder leaning against the house so that the cats can climb to the first floor window. Luring them up there involves an Animal Handling (DC 15) roll per cat. Failure means that cat will be scared of the character and run off to hide in the bushes. Another character can then try Animal Handling (DC 10) to lure it close enough, and Dexterity (DC 15) to catch it.\n\nAfter every successful feeding, that character rolls Perception (DC 15). For every success, they notice that the fed cat shimmers with increasingly strong magic.\n\nShould a cat die or become too injured to eat, the sealing ritual will fail, unless Elara can persuade the party to go to an exotic pet store and find a suitable replacement - but it should be difficult to do so in time.\n\n### 2) Arrange rocks and light candles\nEvery above-ground floor has a collection of coloured rocks (ground, first, second, and third floor) and some candles (those floors, plus fourth floor). Elara says she was something of a geologist in her early days, and she would like the rocks arranged in the way that they catch the morning light best, and then light the candles after each arrangement. The rocks are green basalt, blue obsidian, red gabbro, orange scoria, and white rhyolite, but unless the characters know anything about rocks, only mention the colours.\n\nThose who do ask or know rocks will be able to tell these are igneous rocks that are not normally these colours. Elara will simply say she likes colours.\n\nThe first floor's rocks are strewn across the floor. The cats must have been playing with them. One of the rocks is missing. If asked, Elara will mutter under her breath (Perception DC 15) \"*…that little trickster…*\" and ask to complete everything else first, because maybe the rock will be on one of the other floors. If everything else is done, she will reluctantly ask the characters to check the sub-basement, but not to touch anything else down there.\n\nWith every successful arrangement and candle lighting, that character rolls Perception (DC 15). For every success, they notice they are getting more tired. For each lighting, all their stats are temporarily reduced, but in a way they won't notice and isn't lethal, and they will be restored when the ritual is complete (or fails).\n\nShould a rock become damaged or broken, the sealing ritual will fail, unless Elara can persuade the party to go out to buy and cut a replacement - but it should be difficult to do so in time. The candles are trivially replaceable.\n\n### 3) Place Flowers and Incense\nElara wants an arrangement of flowers, and incense made from said flowers, placed in front of each statue of a cat on the upper floors (first, second, third). The flowers she wants are blue dandelions, red lotuses, purple roses, black dahlias, and green tulips. If the characters don't have these, Elara will provide them with enough money to buy them. And if the characters can't craft incense themselves, Elara will also provide money for that.\n\nThe florist at the market will try to pass off dyed dahlias and dandelions as the real thing, which the characters can notice (Insight DC 15). The florist doesn't know how to craft incense, but will direct the characters to a nearby monk. If the monk is given dyed flowers to work with, she will remark that they are a different colour on the inside. If the characters are crafting the incense themselves, they can similarly easily notice this.\n\nThe statue on the third floor is missing. If asked, Elara will be surprised and initially won't believe it. Upon seeing the truth for herself, she will mutter under her breath (Perception DC 15) \"*…I waited too long…*\" and ask to complete everything else first, because maybe the statue will be on one of the other floors. If everything else is done, she will reluctantly ask the characters to check the sub-basement, but not to touch anything else down there.\n\nWith every successful arrangement of flowers and lit incense, that character rolls Perception (DC 15). For every success, they notice the surroundings getting colder.\n\nShould a statue become damaged or broken, the sealing ritual will fail, unless Elara can persuade the party to go out and have a replacement made - but it should be difficult to do so in time.\n\n### Basement\nThe stairs descend into an open basement. There is a lifetime's worth of assorted items, carefully sorted onto shelves, into bookcases, crates, and barrels.\n\nThere is a crate of unused candles. The characters may also be able (Investigation DC25) to find replacements for cages or coloured rocks down here, should any be lost or damaged.\n\nUnder some bundles of cloth in the north-eastern corner, there is a hidden hatch (Investigation DC20) to the sub-basement.\n\n### First Floor\nThe first time the characters ascend to the first floor, they roll Perception (DC25). If any succeed, privately tell that player that they notice it is darker outside the window - looks to be sometime in the afternoon.\n\nThe hallway has stairs going up and down. At the end of the hallway is a wooden statue of a cat, sitting on an ornate rug. There is a window behind it. Next to the stairs, there is a door leading to the cats' room.\n\nThe cats' room has five lockable cages, a few bones from a previous meal, an armchair, some rugs, and several windows. Under the western window is a cupboard with a coloured rock on top, flanked by candles. Three other rocks are scattered across the floor.\n\n### Second Floor\nThe first time the characters ascend to the second floor, they roll Perception (DC25). If any succeed, privately tell that player that they notice it is darker outside the window - looks to be sometime in the early evening.\n\nThe hallway has stairs going up and down. At the end of the hallway is a wooden statue of a cat, sitting on an ornate rug. There is a window behind it. The hallway has two doors leading to bedrooms.\n\nThe western bedroom has an unmade single-person bed, a gaudy rug, and two wardrobe cabinets. Under the western window is a cupboard with five coloured rocks on top, flanked by candles.\n\nThe eastern bedroom has a made two-person bed and a wardrobe cabinet. Under the eastern window is a cupboard with five coloured rocks on top, flanked by candles. An Investigation check (DC15) will reveal scrolls tucked under the bed. An Arcana or Religion check (DC15) will reveal they are magical, but not written in any language of magic the characters know.\n\n### Third Floor\nThe first time the characters ascend to the third floor, they roll Perception (DC25). If any succeed, privately tell that player that they notice it is darker outside the window - looks to be sometime in the late evening.\n\nThe hallway has stairs going up and down. At the end of the hallway is an ornate rug, but the statue is missing. There is a window behind it. Next to the stairs, there is a door leading to the arboretum.\n\nThe arboretum has lots of flowers and plants. Under the north window is a cupboard with two coloured rocks on top, flanked by candles. An Investigation check (DC10) will let the characters find the remaining rocks amongst the plants. A Nature check (DC10) will reveal that the flowers growing here are the same ones Elara asked for for the ritual. If asked about this, Elara will say she doesn't want to damage her own flowers.\n\n### Fourth Floor\nThe first time the characters ascend to the fourth floor, they roll Perception (DC25). If any succeed, privately tell that player that they notice it is darker outside the window - looks to be midnight. On a 10 or higher, that character also notices that this is not an attic, despite there being no way to go up further - this also lowers Investigation check to DC10.\n\nThe stairs exit to an open room. At the centre is an orrery on a rug. Around it are bookshelves, a globe, and a comfy chair. Under the western window is a cupboard with five candles on top. At the eastern windows is a telescope. A ladder is leaning against the south-east corner. If asked about it, Elara will say the ladder is for reaching the top of the bookshelves.\n\nLooking through the telescope will show a clear dark night sky with lots of stars, and an Arcana or Religion check (DC15) will reveal that the telescope is pointing at a specific alignment of stars that only happens about once per decade. If asked about this, Elara will state she studies the stars.\n\nAn Investigation check (DC20) will reveal a hidden hatch in the ceiling, leading to the attic. It is locked, and can be picked with Thieves' Tools (Dexterity check DC15) or brute forced with a Strength check (DC15).",
        },
        {
          title: "What hides above and below",
          summary:
            "The missing pieces lie in the sub-basement beside a portal to the Abyss, and the white cat in the attic can answer yes or no questions. The party must decide whom to trust.",
          goal: "Recover the missing rock and statue, and choose between Elara and the cat.",
          scenes: [
            {
              title: "The sub-basement",
              description:
                "Magic circles in many colours, a wall of tomes, three suits of armour, and a shimmering portal in the western wall. The missing statue sits before the bookcase with the coloured rock on top.",
              map: "dungeon",
              ambience: "dungeon",
              npcs: [],
              secrets: [
                "The portal leads to the Abyss (Arcana DC 20). Touching it deals 1d6+2 psychic damage.",
                "The armour gently stops anyone approaching the portal.",
              ],
              treasure: ["The missing cat statue", "The missing coloured rock"],
            },
            {
              title: "The attic",
              description:
                "A white cat sits in the middle of a room with black windows on all sides, yet the room is lit as if by daylight.",
              map: "none",
              ambience: "silence",
              npcs: ["The white cat"],
              secrets: [
                "The cat is the bound demon; it answers yes/no truthfully but twists where it can.",
                "A nearly invisible magic circle covers the floor (Investigation DC 25).",
              ],
              treasure: [],
            },
          ],
          text: "## Background\nHundreds of years ago during a great war in a battle going poorly, Archmage Lady Elara Timell made a desperate bargain with one of the primordial demons she had enslaved to fight at her side. She would live a full, long, and healthy life in exchange for her soul upon death. This let her overload her magic without fear of dying, thus winning the battle and eventually the war.\n\nAnd then she noticed a loophole in the contract: If she imprisoned the demon so that it could not claim her soul, she could live forever, in good health. She promptly did so. But the seal only lasts about a decade per casting, becoming weakest around the time where the stars align a certain way.\n\nElara has long since become a quiet force for good. She mostly keeps to herself, and her studies of the skies and other planes.\n\nA few renewal cycles back, the seal got so weak that the demon managed to curse Elara. From that point on, the seal can only be fully renewed by someone who doesn't know they are doing it. The more the person knows, the weaker the seal will be, meaning Elara herself cannot renew it at all. Thus, she enlists aid from taverns and passersby, in the guise of an old lady who needs help with a spring cleaning ritual and feeding her cats.\n\nThis time, the seal is weak enough that the demon can communicate a little, and play some simple tricks on Elara.\n\n## Running the Adventure\nElara will not reveal her full name, title, or occupation until it is relevant. Unless the characters specifically ask, don't even mention her name is Elara. She is merely an old lady who needs help, and she likes colours.\n\nElara will not reveal the true purpose of the ritual, even at the pain of death. Doing so would render the ritual moot, and the demon would break free and harvest her soul. She can be pressed to reveal snippets to make her case and make the party proceed, but the more she reveals, the weaker the final seal will be, requiring her to renew it much sooner than the normal decade. Only after the renewal is complete will she answer all questions.\n\nThe role of the DM is to make it ambiguous whether the players should help Elara or the demon. There are plenty of hints to make the players distrust Elara. On one hand, there is a little old lady who could answer all the questions but doesn't want to, and is in a bit of a rush to have the ritual completed, and on the other hand there is a demon that wants to break free but can't communicate properly.\n\nIf the characters attack Elara, her full mage robes and regalia will reveal itself and rebuff the attack. She won't be hostile at first, but instead ask what spurred them to attack her. If it was because of the demon, she will plead not to trust it, but instead trust her and finish the ritual. If the characters continue hostilities, Elara will defend herself as an appropriately levelled archmage, and she will be very disappointed in the characters. She cannot be killed through ordinary means while the demon remains bound, but she can be knocked unconscious.\n\nIt is more interesting if a key aspect of the demon is unknown to the players. This writeup uses Primordial aspect and language, but if the characters know Primordial then substitute it for something else.\n\nElara's house is bigger on the inside. It is in fact a small mage tower, with extradimensional space for multiple floors and a garden. Time also works slightly differently - at the ground floor it is always noon, and it gets later in the day the higher up you go, while still remaining the same time beyond the tower. Characters shouldn't notice this right away, but if they naturally comment on the peculiar behaviour, then inform them as needed.\n\nThe tower resists foreign magic. Anyone besides Elara trying to cast a spell other than *Detect Magic* must first roll a D20. On a 15 or above, the spell succeeds, but the caster can feel how difficult it was to cast. On a failure, the spell slot is expended but the spell won't cast. Any continuous effect will wear off after a very short while (e.g., Druid *Wild Shape* will dispel itself after a few minutes at most). Casting *Detect Magic* will privately reveal to the caster that everything around them is magic (walls, floor, furniture, everything), rendering the result both informative and worthless.\n\nCasting a spell using a higher spell slot will lower the difficulty by 5 for each level above (e.g. casting *Detect Evil and Good* using a level 2 slot is DC10), but the effect is capped at the lowest possible level.\n\nMagic items and creatures brought in from the outside are not inherently affected - it is not an anti-magic field - but using them to cast spells or cause effects is subject to the same resistance.\n\n### Sub-basement\nThe stairs descend into an open room. There are several magic circles of various sizes and colours drawn across the floor. In the south-western part of the room the whole wall is a bookcase with tomes and scrolls. There are three suits of armour along the walls - two are next to the stairs, and one is next to a shimmering part of the western wall.\n\nIn front of the bookcase sits a wooden cat statue, and on top of it is a coloured rock. The statue is not very heavy and can easily be lifted up the stairs to the third floor where it belongs.\n\nThe shimmering wall can be identified (Arcana DC10) as an interplanar portal. If the character succeeded at DC20, they will also identify that this portal goes to The Abyss. Trying to go near it or pass through it will result in the armour next to it to reach out and gently prevent passage. The armour can be overcome with a Dexterity or Strength check (DC20). Touching the portal will incur 1d6+2 Psychic damage and push the character back 10 feet. If the character persists and actually passes through, then they will end up in a random location in The Abyss and likely be lost forever.\n\nIf Elara is asked about any of the magical contents of the sub-basement, she will admit to being a dabbler in magic: \"*Oh that. It's merely a hobby I've taken up in my later years, and had a surprising amount of success with. Why, just last year I was invited to observe the city's mage council deliberations! And aren't magic circles just the prettiest colours?*\"\n\n### Attic\nWhen the characters enter the attic, they'll immediately notice a white cat in the middle of the room, staring at them. They'll also notice there are windows on all four sides of the room, and it is pitch black outside them. Despite this, the room is lit as if natural light is coming in.\n\nTrying to talk to the cat, whether with *Speak with Animals* or not, will result in the cat talking back at them, but in something that doesn't quite sound like language. An Arcana or Religion check (DC15) will reveal this to be an indeterminate interplanar language. At DC20 it is revealed to be Primordial, but mangled in a way that makes it unintelligible.\n\nThe cat is in fact the same demon Elara bound hundreds of years ago. It can understand everything said to it, but the seal is preventing its answers from being heard. The characters can communicate with the cat in the form of **yes** or **no** questions, which it can answer by raising one paw or the other. The seal and the nature of the kind of demon it is, compels the demon to answer questions truthfully, even if the answer would be detrimental to itself. Even so, the demon wants to be freed and can twist a few answers to that end - such as questions directly related to its own true nature. The demon can answer almost anything about the tower, Elara, and itself, if players can formulate the questions in terms of yes and no. If the demon doesn't know or wants to evade, it will **shrug**.\n\nExample questions and answers:\n- Is Elara keeping you here against your will?\n**Yes**\n- Is the ritual keeping you here?\n**No** (*the seal that results from it is, but not the ritual itself*)\n- Would it be a good idea to destroy a piece of the ritual?\n**No** (*it would not be a Good aligned action to do so*)\n- Will the ritual strengthen Elara?\n**No and Yes** (*indirectly, since being sealed is keeping her healthy*)\n- Should we kill Elara?\n**No** (*that would void the contract and save her soul*)\n- Will Elara notice if we mess up the ritual on purpose?\n**Yes** (*the completion of the ritual is a powerful spell that everyone within the tower will notice happening*)\n- Are you a demon?\n**Shrug** (*the demon will evade answering this*)\n\nThe seal is weak enough that the demon is able to change shape, but only to other harmless ones. Doing so is taxing and takes a long time, during which the true nature of the demon is easily noticeable.\n\nThe seal is also weak enough for the demon to teleport a few items inside the tower. It is responsible for moving the missing statue and coloured rock to the sub-basement, to hopefully force Elara to reveal details about the ritual to her helpers.\n\nBut the seal is strong enough that there is no way to bring the demon beyond this room.\n\nAn Investigation check (DC25) will reveal a nearly invisible magic circle, drawn on the floor in a colour that is almost indistinguishable from the floor itself.",
        },
        {
          title: "The final poems",
          summary:
            "Elara asks one character to read three poems, in Elvish, Draconic and Primordial, lending the Amulet of Half Tongues. The poems are binding spells. The ritual completes, or the seal breaks.",
          goal: "Read the poems and complete the ritual, or break it.",
          scenes: [
            {
              title: "The reading",
              description:
                "Back in the noon-lit living room, Elara hands over a book of poems and her amulet.",
              map: "none",
              ambience: "silence",
              npcs: ["Elara"],
              secrets: ["The poems are disguised binding spells (Arcana or Religion DC 20)."],
              treasure: ["Amulet of Half Tongues (if Elara is pleased)"],
            },
          ],
          text: "## Background\nHundreds of years ago during a great war in a battle going poorly, Archmage Lady Elara Timell made a desperate bargain with one of the primordial demons she had enslaved to fight at her side. She would live a full, long, and healthy life in exchange for her soul upon death. This let her overload her magic without fear of dying, thus winning the battle and eventually the war.\n\nAnd then she noticed a loophole in the contract: If she imprisoned the demon so that it could not claim her soul, she could live forever, in good health. She promptly did so. But the seal only lasts about a decade per casting, becoming weakest around the time where the stars align a certain way.\n\nElara has long since become a quiet force for good. She mostly keeps to herself, and her studies of the skies and other planes.\n\nA few renewal cycles back, the seal got so weak that the demon managed to curse Elara. From that point on, the seal can only be fully renewed by someone who doesn't know they are doing it. The more the person knows, the weaker the seal will be, meaning Elara herself cannot renew it at all. Thus, she enlists aid from taverns and passersby, in the guise of an old lady who needs help with a spring cleaning ritual and feeding her cats.\n\nThis time, the seal is weak enough that the demon can communicate a little, and play some simple tricks on Elara.\n\n## Running the Adventure\nElara will not reveal her full name, title, or occupation until it is relevant. Unless the characters specifically ask, don't even mention her name is Elara. She is merely an old lady who needs help, and she likes colours.\n\nElara will not reveal the true purpose of the ritual, even at the pain of death. Doing so would render the ritual moot, and the demon would break free and harvest her soul. She can be pressed to reveal snippets to make her case and make the party proceed, but the more she reveals, the weaker the final seal will be, requiring her to renew it much sooner than the normal decade. Only after the renewal is complete will she answer all questions.\n\nThe role of the DM is to make it ambiguous whether the players should help Elara or the demon. There are plenty of hints to make the players distrust Elara. On one hand, there is a little old lady who could answer all the questions but doesn't want to, and is in a bit of a rush to have the ritual completed, and on the other hand there is a demon that wants to break free but can't communicate properly.\n\nIf the characters attack Elara, her full mage robes and regalia will reveal itself and rebuff the attack. She won't be hostile at first, but instead ask what spurred them to attack her. If it was because of the demon, she will plead not to trust it, but instead trust her and finish the ritual. If the characters continue hostilities, Elara will defend herself as an appropriately levelled archmage, and she will be very disappointed in the characters. She cannot be killed through ordinary means while the demon remains bound, but she can be knocked unconscious.\n\nIt is more interesting if a key aspect of the demon is unknown to the players. This writeup uses Primordial aspect and language, but if the characters know Primordial then substitute it for something else.\n\nElara's house is bigger on the inside. It is in fact a small mage tower, with extradimensional space for multiple floors and a garden. Time also works slightly differently - at the ground floor it is always noon, and it gets later in the day the higher up you go, while still remaining the same time beyond the tower. Characters shouldn't notice this right away, but if they naturally comment on the peculiar behaviour, then inform them as needed.\n\nThe tower resists foreign magic. Anyone besides Elara trying to cast a spell other than *Detect Magic* must first roll a D20. On a 15 or above, the spell succeeds, but the caster can feel how difficult it was to cast. On a failure, the spell slot is expended but the spell won't cast. Any continuous effect will wear off after a very short while (e.g., Druid *Wild Shape* will dispel itself after a few minutes at most). Casting *Detect Magic* will privately reveal to the caster that everything around them is magic (walls, floor, furniture, everything), rendering the result both informative and worthless.\n\nCasting a spell using a higher spell slot will lower the difficulty by 5 for each level above (e.g. casting *Detect Evil and Good* using a level 2 slot is DC10), but the effect is capped at the lowest possible level.\n\nMagic items and creatures brought in from the outside are not inherently affected - it is not an anti-magic field - but using them to cast spells or cause effects is subject to the same resistance.\n\n### The Final Chore\nOnce those three chores are done, Elara will say there is a final little piece. She will ask one of the characters to read poems from a book. One poem in Elvish, one in Draconic, and one in Primordial.\n\nOf the poems that the characters understand, they will see they are very good and evocative, with strong imagery. An Arcana or Religion check (DC20) will reveal the poems are cleverly disguised powerful spells of binding, with the evocative language actually evoking the magic of the sealing ritual.\n\nIf the characters don't speak some of the languages - and it is highly unlikely they will speak Primordial - then Elara will lend them an Amulet of Half Tongues. She will hold it in both hands and speak the name of the language, then hang it around the neck of the one reading the poems for them to read out loud. Elara can change the language of the amulet as often as she likes.\n\nProceed to *Conclusion*.\n\n### Items\n#### Amulet of Half Tongues (*Wondrous item, rare, 500 gp*)\nHold the amulet in both hands and name a language. For the next hour, the wearer of the amulet can talk in that language. Only talk, though. They cannot understand the language, but they can read texts in the language out loud and translate into the language, without consciously comprehending what they are saying. The language can be changed once the effect wears off.\n\n## Conclusion\n### Failure\nIf any of the ritual pieces is permanently damaged and cannot be replaced within a day, the ritual fails and the seal is broken. The demon will be released, kill Elara, claim her soul, and retreat to The Abyss. It has had quite enough of the prime material plane for a while, and will instead delight in tormenting Elara for many years.\n\nSame outcome if the characters break the seal on purpose.\n\n### Success\nOnce the final poem is recited, the ritual completes and the sealing spell triggers, flushing the tower with strong magic that fully restores the characters. If Elara is not unhappy with the characters, she will give them the Amulet of Half Tongues as a reward - she has time to make another.\n\nThe strength of the new seal depends on how much information the characters were told or figured out. At best it will last the full decade, and at worst only a year. But the characters cannot help at the next cycle, as they now know too much.",
        },
      ],
    },
    {
      id: "science-of-frost",
      title: "Science of Frost",
      summary:
        "An eternal winter grips the town of Shurgaard. The party gathers rumours, crosses the Frozen Forest past two Frostbound Sentinels, braves the traps and puzzles of the Frost Cave, and steps through a portal to the laboratory of Draven Blackthorn, a tiefling warlock-scientist who holds the weather-controlling Frostbound Relic.",
      levels: "5-10 (scale the final foe)",
      tone: "Classic frozen quest with puzzles and boss fight",
      credit:
        "Science of Frost, by oelburk, from https://github.com/oelburk/dnd-one-shots. Licensed CC BY-SA 4.0. Adapted for D&D Digital: split into chapters, scenes and NPC notes added, stat blocks converted; the original text is kept. Maps and images from the original are not included.",
      license: "CC BY-SA 4.0",
      hooks: [
        "The party arrives in snowbound Shurgaard and is asked by Elder Thora Iceheart and Captain Bjorn Chilltounge to end the winter.",
        "A personal tie: a loved one sickened by the endless cold, or a strange link to the artifact.",
      ],
      npcs: [
        {
          name: "Elder Thora Iceheart",
          role: "Leader of Shurgaard",
          description:
            "Snow-white hair, piercing blue eyes, warm furs; regal yet gentle, older than she looks. Wise, patient, believes in unity.",
          wants: "Her people safe and the winter ended.",
        },
        {
          name: "Captain Bjorn Chilltounge",
          role: "Captain of the militia",
          description:
            "Tall, blue-scaled, frost on his skin, armour with ice patterns. Brave, stoic, gruff, fiercely loyal.",
          wants: "Action against whatever threatens the town.",
        },
        {
          name: "Agnes",
          role: "Farmer",
          description: "Worried; her crops failed in the cold.",
        },
        {
          name: "Lars",
          role: "Hunter",
          description: "Tells of aggressive wildlife driven down from the mountains.",
        },
        {
          name: "Ingrid",
          role: "Young herbalist",
          description: "Has noticed plant species vanishing in the frost.",
        },
        {
          name: "Olaf",
          role: "Fisherman",
          description: "Laments the frozen lake.",
        },
        {
          name: "Draven Blackthorn",
          role: "Tiefling warlock-scientist",
          description:
            "A mad scientist in a lab on a parallel realm, wreathed in dark energy, holding the Frostbound Relic.",
          wants: "Control of the weather, and the world's cold obedience.",
        },
      ],
      chapters: [
        {
          title: "Shurgaard under snow",
          summary:
            "The party arrives in the frozen town, meets Elder Thora and Captain Bjorn, and gathers rumours from the townsfolk.",
          goal: "Learn of the ice shard, the icy creatures and the ancient cave, and set out.",
          scenes: [
            {
              title: "Shurgaard",
              description:
                "A snow-covered town of icicle-hung buildings: main square, tavern, market and town hall. Townsfolk bundled in furs; food is scarce and the lake frozen.",
              map: "town",
              ambience: "town",
              npcs: [
                "Elder Thora Iceheart",
                "Captain Bjorn Chilltounge",
                "Agnes",
                "Lars",
                "Ingrid",
                "Olaf",
              ],
              secrets: [
                "A mysterious ice shard has appeared on a nearby peak.",
                "Icy creatures roam the outskirts.",
                "An ancient cave in the mountains is said to be the source of the curse.",
              ],
              treasure: [],
            },
          ],
          text: "# Introduction\n\n## Phase 1\n\n**Key Objectives**\n\n1. Introduce the players to the town of Shurgaard and its inhabitants.\n2. Provide hooks and motivations for the players to embark on the adventure.\n3. Establish the presence of the eternal winter and its effects on Shurgaard.\n\n4. Offer opportunities for the players to gather information and clues about the frozen forest and its mysteries.\n\n**Detailed Explanation**\n\n1. Arrival in Shurgaard: \n        1. Describe the players' arrival in the snow-covered town of Shurgaard. Paint a vivid picture of the frozen landscape, with buildings covered in icicles and townsfolk bundled up in thick furs. \n        2. Introduce the players to the town's central locations, such as the main square, the tavern, the local marketplace, and the town hall.\n2. Townsfolk and Rumors:\n        1. Populate Frostholm with a variety of NPCs, each with their own unique personalities and stories. Include the town mayor, a local tavern owner, a seasoned hunter, and a wise elder. \n        2. Encourage the players to interact with the townsfolk and engage in conversations. These interactions can reveal rumors, legends, and hints about the frozen forest, the eternal winter, and the artifact that controls it. \n        3. NPCs can provide quests or tasks that motivate the players to venture into the frozen forest and unravel its mysteries.\n3. Observing the Effects of the Eternal Winter:\n        1. Describe the effects of the eternal winter on Shurgaard. Mention the constant snowfall, icy winds, and freezing temperatures that have gripped the town. \n        2. Highlight the struggles faced by the townsfolk due to the prolonged winter, such as scarcity of resources, increased dangers from predators, and the urgent need for a solution. \n        3. Show the players the physical signs of the eternal winter, such as frozen lakes, snow-covered trees, and frost-covered structures.\n4. Clues and Legends:\n        1. Scatter clues and hints throughout Shurgaard that allude to the frozen forest and the artifact. These can be in the form of ancient texts, whispered legends, or mysterious symbols etched into the town's architecture. \n        2. Offer opportunities for the players to investigate and gather information from local libraries, wise elders, or even a hidden shrine dedicated to a long-forgotten deity associated with the winter.\n5. Personal Motivations:\n        1. Encourage the players to establish personal motivations for their characters, such as seeking a cure for a loved one affected by the eternal winter, uncovering their own mysterious connection to the artifact, or desiring to bring balance back to nature. \n        2. Allow the players to interact with each other and share their character backstories, fostering a sense of camaraderie and shared purpose.\n\n## Elder Thora Iceheart\n\n**Description**:\n\nElder Thora is an elderly woman with snow-white hair and piercing blue eyes that seem to reflect the icy landscape. She is dressed in warm furs and carries herself with a regal yet gentle demeanor. While not looking particular old, you can see in her battle worn face that shes been in this mortal realm far longer than most.\n\n**Role**:\n\nElder Thora is the wise and respected leader of Shurgaard. She possesses deep knowledge of the town's history and its connection to the surrounding snowy mountains. Her main concern is the well-being of the townsfolk and finding a solution to the prolonged winter.\n\n**Personality**:\n\nWise, compassionate, and determined. Elder Thora is patient and calm in her decision-making, but her resolve is unwavering when it comes to protecting her people. She values cooperation and diplomacy and believes in the power of unity to overcome challenges.\n\n## Captain Bjorn Chilltounge\n\n**Description:**\n\nCaptain Bjorn is a rugged and imposing figure, standing tall with a muscular build. He sports a thick blue scaly skin that seems perpetually covered in frost and wears a suit of sturdy armor adorned with ice-like patterns. His voice carries authority and confidence.\n\n**Role:**\n\nCaptain Bjorn is the leader of Shurgaard's militia and acts as a protector of the town. He has exceptional combat skills and extensive knowledge of the surrounding snowy wilderness. He is responsible for maintaining the town's defenses and ensuring the safety of the townsfolk.\n\n**Personality:**\n\nBrave, stoic, and fiercely loyal. Captain Bjorn is a man of action, always ready to face any threat head-on. He believes in leading by example and inspires others with his dedication and fearlessness. He can be gruff at times, but his commitment to Shurgaard and its people is unwavering.\n\n**Plot**\n\n- The adventurers arrive in Shurgaard, a town struggling under the weight of a perpetual winter.\n- They meet with the town's leaders who explain the dire situation and seek the party's help.\n        - Elder Thora Iceheart\n        - Captain Bjorn Chilltounge\n\n# Investigating Shurgaard\n\n**Plot**\n\n- The party explores the town, speaking with townsfolk and gathering information.\n- They learn about strange occurrences, such as sightings of icy creatures and the appearance of a mysterious ice shard.\n\n**NPCs**\n\n- Agnes, a worried farmer whose crops have failed due to the cold.\n- Lars, a hunter who shares tales of aggressive and elusive wildlife driven down from the mountains.\n- Ingrid, a young herbalist who has noticed the disappearance of certain plant species due to the frost.\n- Olaf, a fisherman who laments the freezing of the nearby lake, making it impossible to catch fish.\n\nThrough conversations and investigation, the party learns about several potential leads to follow:\n\n- The appearance of a mysterious ice shard on a nearby peak, said to possess powerful magical properties.\n- Sightings of icy creatures roaming the outskirts of town, indicating a possible connection to the extended winter.\n- Rumors of an ancient cave hidden in the mountains, believed to be the source of the winter's curse.",
        },
        {
          title: "The Frozen Forest",
          summary:
            "A treacherous trek through snow and blizzard, past hungry winter wolves, ending at the cave entrance guarded by two Frostbound Sentinels.",
          goal: "Reach the cave entrance alive.",
          scenes: [
            {
              title: "Through the trees",
              description:
                "Thickets, snow-laden branches, hidden crevices, frozen rivers and blinding snow. Survival and Nature checks find the safe path.",
              map: "wilderness",
              ambience: "storm",
              npcs: [],
              encounters: [
                {
                  monsterId: "winter-wolf",
                  count: 2,
                  note: "Feeding on a deer carcass; can be fought or avoided.",
                },
              ],
              secrets: ["Old tracks hint at a shortcut."],
              treasure: [],
            },
            {
              title: "The sentinels' clearing",
              description:
                "Two ethereal Frostbound Sentinels with glowing eyes stand before the cave entrance, the air bitterly cold.",
              map: "wilderness",
              ambience: "battle",
              npcs: [],
              encounters: [
                {
                  monsterId: "frostbound-sentinel",
                  count: 2,
                },
              ],
              secrets: ["Ancient runes mark the half-buried cave entrance."],
              treasure: [],
            },
          ],
          text: "# The Frozen Forest\n\n**Plot**\n\nThe party embarks on a journey through a dense, snowy forest towards an ancient cave rumored to be the source of the winter's curse.\n\nThey face natural hazards like icy terrain, blizzards, and dangerous creatures that have been driven closer to town due to the cold.\n\n## Phase 1\n\n**Navigation and Hazards:**\n\nThe party must navigate through the Frozen Forest, facing various natural hazards and challenges along the way.\n\nThe forest is filled with thickets, snow-covered branches, and hidden crevices, making progress slow and treacherous.\n\nThey may encounter freezing temperatures, icy winds, and slippery terrain that tests their survival skills and endurance.\n\n**Wildlife Encounters:**\n\nAs the party moves deeper into the Frozen Forest, they encounter elusive and aggressive wildlife that has been driven closer to town due to the prolonged winter. The creatures, such as snow wolves or frost bears, are hungry and desperate, posing a threat to the party. The adventurers must decide whether to engage in combat, find alternative solutions, or use their survival skills to evade the creatures.\n\nExample: The party sees a group of wolfs howling and eating the scraps of a long gone deer. They can choose to fight the pack head on or get around them by other means\n\n## Phase 2 - This is the way\n\n**Tracking the Way:**\n\nThe party may come across tracks or signs left by previous explorers or the creatures themselves, providing clues or possible shortcuts through the forest.\n\nSkill checks, such as Survival or Nature, can help them discern the safest path or identify potential dangers ahead.\n\n**Environmental Challenges:**\n\nThe Frozen Forest presents various environmental challenges that the party must overcome to progress. They may encounter frozen rivers or lakes that require finding a safe crossing, or heavy snowfall that obscures their vision and makes navigation difficult. The adventurers might need to solve puzzles, find hidden pathways, or make use of their resources and abilities to overcome these challenges.\n\n## Phase 3 - The Entrance\n\n**Encounters with Guardian Creatures:**\n\nAs the party delves deeper into the Frozen Forest, they may encounter powerful guardian creatures that protect the forest's secrets.\n\nThese creatures could be ancient and mystical beings, such as an ice nymph or a guardian spirit, or even corrupted entities affected by the frost.\n\nThe party must engage in combat or find alternative ways to negotiate with or bypass these guardians, potentially gaining their assistance or knowledge.\n\n# Frostbound Sentinels Encounter\n\n## Encounter\n\n**Setup**\n\nAs the party approaches the entrance of the Frozen Forest, they come  face to face with the two formidable Frostbound Sentinels. The ethereal  beings stand tall, their glowing eyes fixed upon the intruders. The air  around them is bitterly cold, and the party can feel the chill seeping  into their bones. The battle to gain access to the cave entrance begins!\n\n**Enemies:**\n\n- 2 Frostbound Sentinels (See stat block)\n\n**Allies:**\n\n- None\n\n**Terrain:**\n\n- The encounter takes place in a clearing near the entrance of the Frozen Forest, with snow-covered ground and tall, ancient trees.\n- The area provides a mix of open spaces and cover, allowing for tactical movement and positioning.\n\n**Round-by-Round Breakdown:**\n\nRound 1:\n\n- Initiative is rolled.\n- The Frostbound Sentinels take their turn. They activate their Chilling Aura, filling the area around them with frigid energy, requiring Constitution saving throws from the party.\n- The party begins to position themselves and plan their strategy.\n\nRound 2:\n\n- The Frostbound Sentinels make their multiattacks, engaging the party with their longswords or launching ice shard attacks.\n- The party members focus on dealing damage while trying to avoid the chilling aura and finding cover when necessary.\n\nRound 3:\n\n- The Frostbound Sentinels use their Legendary Action to activate Frost Nova, releasing a burst of frigid energy that damages and potentially restrains the party.\n- The party adapts their tactics, using crowd control spells or abilities to mitigate the effects of Frost Nova and focusing their attacks on one Sentinel at a time.\n\nRound 4:\n\n- The Frostbound Sentinels continue their assault with multiattacks, aiming to wear down the party's defenses.\n- The party may use their class abilities and spells strategically, targeting vulnerabilities or utilizing area-of-effect spells to damage both Sentinels simultaneously.\n\nRound 5:\n\n- The Frostbound Sentinels use their Legendary Action to teleport or activate Shielding Frost to protect themselves.\n- The party members coordinate their attacks, concentrating their firepower on the Sentinel with the lowest hit points or exploiting openings created by the Sentinels' actions.\n\nRound 6:\n\n- The Frostbound Sentinels adjust their tactics based on the battle situation, using their abilities and legendary actions strategically.\n- The party employs healing spells, protective buffs, and other support abilities to maintain their stamina and increase their survivability.\n\nRound 7:\n\n- The Frostbound Sentinels focus their attacks on weakened party members or attempt to disrupt spellcasters with their ice shards.\n- The party may employ hit-and-run tactics, kiting the Sentinels while unleashing powerful attacks and avoiding the chilling aura.\n\nRound 8:\n\n- The party emerges victorious, with both Frostbound Sentinels shattered into icy fragments. The path to the Frozen Forest is finally open, and a sense of triumph fills the air.\n\nRewards:\n\n- The party gains experience points for defeating the Frostbound Sentinels, proving their strength and resilience.\n- They may find valuable treasures within the remains of the Sentinels or discover clues that deepen the mystery of the Frozen Forest.\n\n## Frostbound Sentinel\n\nLarge elemental, neutral\n\n**Armor Class:** 18 (natural armor) \n\n**Hit Points:** 120 (16d10 + 32) \n\n**Speed:** 30 ft., fly 60 ft. (hover)\n\n**STR:** 18 (+4) \n\n**DEX:** 14 (+2) \n\n**CON:** 15 (+2) \n\n**INT:** 10 (+0) \n\n**WIS:** 14 (+2) \n\n**CHA:** 12 (+1)\n\n**Saving Throws:** Dex +5, Con +5 Skills: Perception +6 \n\n**Damage Resistances:** Cold \n\n**Damage Immunities:** Poison \n\n**Condition Immunities:** Exhaustion, Poisoned \n\n**Senses:** Darkvision 120 ft., passive Perception 16 Languages: Primordial\n\n**Actions:**\n\n- Multiattack: The Frostbound Sentinel makes two longsword attacks or two ranged ice shard attacks.\n- Longsword: Melee Weapon Attack: +7 to hit, reach 10 ft., one target. Hit: 14 (2d8 + 4) slashing damage plus 7 (2d6) cold damage.\n- Ice Shard: Ranged Spell Attack: +5 to hit, range 60 ft., one target. Hit: 11 (2d6 + 4) cold damage.\n- Chilling Aura (Recharge 5-6): The Frostbound Sentinel emits a chilling aura in a 15-foot radius. Each creature that starts its turn in the aura must make a DC 14 Constitution saving throw or take 14 (4d6) cold damage. On a successful save, the creature takes half damage.\n\n**Legendary Resistance (3/day):** \n\nIf the Frostbound Sentinel fails a saving throw, it can choose to succeed instead.\n\n**Legendary Actions (3/day):** \n\nThe Frostbound Sentinel can take three legendary actions, choosing from the options below. Only one legendary action option can be used at a time and only at the end of another creature's turn. The Frostbound Sentinel regains spent legendary actions at the start of its turn.\n\n- Frost Nova: The Frostbound Sentinel releases a burst of frigid energy, affecting all creatures within a 15-foot radius. Each affected creature must make a DC 15 Dexterity saving throw or take 14 (4d6) cold damage and be restrained for 1 round. On a successful save, the creature takes half damage and is not restrained.\n- Blizzard Step: The Frostbound Sentinel teleports up to 30 feet to an unoccupied space it can see.\n- Shielding Frost: The Frostbound Sentinel generates a protective barrier of ice, granting itself resistance to all damage until the start of its next turn.\n\n**Discovery of the Cave Entrance:**\n\nAfter a challenging journey through the Frozen Forest, the party eventually discovers the entrance to the ancient cave rumored to be the source of the winter's curse. The entrance could be partially concealed by snow or marked by ancient runes, indicating that they are on the right track.",
        },
        {
          title: "The Frost Cave",
          summary:
            "Traps, the Icy Chasm of crumbling platforms, frozen guardians, a chilling labyrinth and the Frozen Key door, ending at a newly conjured portal.",
          goal: "Open the frozen door and step through the portal.",
          scenes: [
            {
              title: "The Icy Chasm",
              description:
                "A chasm over freezing water crossed by ice platforms that crumble once the first is stepped on.",
              map: "cave",
              ambience: "dungeon",
              npcs: [],
              secrets: ["Discoloured platforms last longer."],
              treasure: [],
            },
            {
              title: "Frozen guardians and the labyrinth",
              description:
                "Icy constructs guard a maze of tunnels with murals of the cave's history.",
              map: "cave",
              ambience: "dungeon",
              npcs: [],
              encounters: [
                {
                  monsterId: "skeleton",
                  count: 3,
                  note: "Stand-ins for frozen guardians; describe them as ice-rimed constructs.",
                },
              ],
              secrets: ["Murals reveal the frost's origin."],
              treasure: ["A frozen key"],
            },
            {
              title: "The Frozen Key door",
              description:
                "A massive frozen door and four pedestals: snowflake, mountain peak, frozen tree, ice crystal. Frost trails show the order.",
              map: "cave",
              ambience: "silence",
              npcs: [],
              secrets: ["Touch the pedestals in the order the frost trails meet on the door."],
              treasure: [],
            },
          ],
          text: "# The Frost Cave\n\n**Overall plot:**\n\n- The adventurers enter the ancient cave, encountering icy traps and puzzles that guard the inner sanctum.\n- They solve riddles or overcome challenges to progress deeper into the cave.\n\n**Intro**:\n\n- The party enters the Frost Cave, a vast and frigid cavern that lies hidden within the snowy mountains.\n\n- The air is icy, and faint echoes reverberate through the chamber as they step deeper into the unknown.\n\n- The cave is filled with shimmering ice formations, stalactites, and frost-covered walls that glisten in the party's light sources.\n\n- The temperature drops even further within the cave, making it essential for the party to stay bundled up and protected from the cold.\n\n## Phase 1 - It's a TRAP!?\n\n- As the party progresses through the Frost Cave, they encounter a series of traps and puzzles left behind by the cave's original inhabitants.\n- Traps could include pressure plates triggering icy spikes or frozen snares, while puzzles might involve deciphering ancient inscriptions or manipulating frozen mechanisms.\n- The adventurers must rely on their perception, investigation, and problem-solving skills to bypass these obstacles safely.\n\n# The Icy Chasm Trap\n\n**Description:** \n\nAs the party progresses through the Frost Cave, they come across a narrow icy chasm that stretches across the path they need to traverse. The chasm is too wide to jump across, and the depths below are filled with freezing water.\n\n1. Crumbling Ice Platforms:The party notices a series of ice platforms, each large enough to support one person, positioned at irregular intervals across the chasm.\n\nHowever, as the adventurers step onto the first platform, they notice it start to crack beneath their weight.\n\n2. Activation Mechanism:The trap is activated when the first platform is stepped upon. The mechanism causes the ice platforms to begin crumbling one by one, slowly receding into the chasm.\n\n3. Timing and Precision:The party must work together and time their movements precisely to cross the chasm safely.\n\nEach party member can only occupy a platform for a limited time before it crumbles away. The timing may vary for each platform, making coordination essential.\n\n4. Party Cooperation:The party must strategize and communicate effectively to coordinate their movements.\n\nThey can use skills like Perception or Insight to gauge the timing of the platforms or work out a pattern to cross.\n\n5. Environmental Clues:The environment may provide clues to help the party cross the chasm.\n\nFor example, they might notice slight discolorations or cracks on certain platforms that indicate a longer lifespan before crumbling.\n\n6. Consequences of Failure:If a party member falls into the freezing water below, they suffer damage from the icy plunge and potentially encounter icy creatures or other hazards.\n\nThe party can attempt a rescue or devise an alternative plan to retrieve their fallen comrade.\n\n7. Reward and Progression:Upon successfully crossing the chasm, the party reaches a secure platform on the other side, leading them to the puzzle or the next phase of their journey within the Frost Cave.\n\n## Phase 2 - Frozen Guardians\n\n- The Frost Cave is guarded by frozen creatures or animated icy constructs that serve as protectors of the ancient secrets within.\n- These guardians, such as ice golems or frost elementals, present formidable challenges to the party.\n- The adventurers must engage in combat or find alternative methods, such as melting the ice or using fire-based magic, to overcome these guardians.\n\n## Phase 3 - The Chilling Labyrinth\n\n**Icy Labyrinths:**\n\n- The Frost Cave consists of a complex network of tunnels, chambers, and interconnected passages.\n- The party must navigate through these icy labyrinths, making choices at intersections and facing dead ends or hidden shortcuts.\n- They may need to create maps, solve riddles, or follow clues to ensure they stay on the correct path toward their ultimate goal.\n\n**Chilling Discoveries:**\n\n- Along the way, the party uncovers remnants of the cave's history and its connection to the prolonged winter.\n- They may find ancient artifacts, inscriptions, or murals that shed light on the origins of the frost elemental or reveal rituals for appeasing its power.\n- These discoveries deepen the party's understanding of the challenges they face and provide potential solutions to resolve the winter's curse.\n\n# The Frozen Key Puzzle\n\n**Description:** \n\nThe party enters a chamber with a massive frozen door blocking their path. The door has a keyhole, but the key itself is missing. However, there are four frozen pedestals in the room, each with a different symbol carved into the ice. A riddle is etched onto a nearby stone tablet:\n\nRiddle: \"In the depths of ice, where secrets lie, Seek the symbols to make the key comply. Four pedestals stand, each with a mark, Align them true, to banish the dark. Watch for the signs, the frost's embrace, To find the order, reveal the chase.\"\n\n**Solution:**\n\n1. The party must examine the symbols on the pedestals. Let's say the symbols are a snowflake, a mountain peak, a frozen tree, and an ice crystal.\n2. Upon closer inspection, the party notices faint trails of frost emanating from each symbol. These trails lead to a particular spot on the frozen door.\n3. The order in which the pedestals need to be activated corresponds to the order in which the frost trails intersect on the door. The party needs to recreate this pattern to unlock the door.\n4. The party must touch or interact with each pedestal in the correct order according to the intersecting frost trails. For example, if the intersecting pattern goes from snowflake, then mountain peak, then frozen tree, and finally the ice crystal, the party should touch the pedestals in that specific order.\n5. When the correct order is followed, the pedestals emit a faint glow, and the ice on the door begins to melt away, revealing the keyhole.\n6. The party can now proceed by inserting the key they found elsewhere in the adventure into the unlocked door, granting them access to the next area of the Frost Cave.\n\n## Phase 4 - Enter the Portal\n\nConfronting the mad scientist:\n\nAt the heart of the Frost Cave, the party encounters newly built/conjured portal — the portal will lead them to the mad scientist lab on a parallell realm.\n\nThe lab where the confrontation takes place is adorned with crystalline ice formations and an oppressive cold that radiates from the device which holds the crystal.\n\nThe battle against the mad scientist is a climactic encounter, where the party must use their skills, teamwork, and magical abilities to defeat the tiefling and restore balance to the land.",
        },
        {
          title: "The laboratory",
          summary:
            "Through the portal: Draven Blackthorn's lab of bubbling vats and a swirling vortex. Defeat or spare him, then master the Frostbound Relic to end the winter, and return to a feast.",
          goal: "Stop Draven and restore the seasons with the Relic.",
          scenes: [
            {
              title: "Draven's laboratory",
              description:
                "Crystalline ice, bubbling vats, arcane apparatus and a vortex of dark energy that pulses necrotic waves.",
              map: "dungeon",
              ambience: "battle",
              npcs: ["Draven Blackthorn"],
              encounters: [
                {
                  monsterId: "draven-blackthorn",
                  count: 1,
                },
              ],
              secrets: ["Sparing Draven makes the Relic easy to control."],
              treasure: ["Spell scrolls", "The Frostbound Relic"],
            },
            {
              title: "The Frostbound Relic",
              description:
                "A crystal sphere with rotating rings of seasonal symbols. Turn them to spring, summer, autumn, winter.",
              map: "none",
              ambience: "silence",
              npcs: [],
              secrets: ["Wrong attempts release a surge of frostbite."],
              treasure: [],
            },
            {
              title: "The feast in Shurgaard",
              description: "The thaw begins; the town celebrates its heroes.",
              map: "town",
              ambience: "tavern",
              npcs: ["Elder Thora Iceheart", "Captain Bjorn Chilltounge"],
              secrets: [],
              treasure: ["The town's reward"],
            },
          ],
          text: "# The Lab\n\n## The Final Encounter\n\n**Setup:**\n\nThe party finally reaches the inner sanctum of Draven Blackthorn's laboratory, a chamber filled with bubbling vats of mysterious liquids and arcane apparatuses. Draven stands at the center, surrounded by a swirling vortex of dark energy. As the party enters, he turns to face them, a wicked smile curling on his lips. The battle for Frostholm's fate begins!\n\n**Enemy:**\n\n- Draven Blackthorn, Tiefling Warlock Scientist (Use the stat block provided earlier)\n\n**Allies:**\n\n- None\n\n**Terrain:**\n\n- The laboratory chamber is filled with various obstacles such as bubbling vats, tables, and experimental apparatuses, providing cover and strategic opportunities for both sides.\n- The swirling vortex of dark energy at the center of the room periodically releases waves of necrotic energy, dealing damage to anyone caught in its path.\n\n**Round-by-Round Breakdown**\n\nRound 1:\n\n- Initiative is rolled.\n- Draven Blackthorn takes his turn, activating his Fiendish Resilience and casts Armor of Agathys, enveloping himself in frosty protective magic.\n- The party begins positioning themselves and assessing the situation.\n\nRound 2:\n\n- Draven Blackthorn takes his turn, summoning a shadow blade and attacking the nearest party member.\n- The party focuses on avoiding the swirling vortex of dark energy while launching their own attacks and spells against Draven.\n\nRound 3:\n\n- Draven Blackthorn takes his turn, using his Eldritch Blast to strike multiple party members.\n- The party employs various strategies, such as flanking Draven or attempting to disrupt his concentration with spells like Silence or Counterspell.\n\nRound 4:\n\n- Draven Blackthorn uses his Legendary Action to teleport to a different part of the chamber, creating distance and repositioning himself strategically.\n- The party members may start utilizing their class abilities, such as the rogue's Sneak Attack or the cleric's healing spells, to gain an advantage.\n\nRound 5:\n\n- Draven Blackthorn takes his turn, unleashing his more potent spells like Cone of Cold or Dominate Person, testing the party's resilience.\n- The party focuses their attacks and spellcasting on Draven, attempting to deplete his hit points quickly while avoiding his devastating spells.\n\nRound 6:\n\n- Draven Blackthorn uses his Legendary Resistance to succeed on a saving throw against a powerful disabling spell from the party.\n- The party may employ crowd control abilities or spells to hinder Draven's movements and limit his spellcasting options.\n\nRound 7:\n\n- Draven Blackthorn, sensing his imminent defeat, activates his Warlock's Curse on a party member, focusing his attacks on the cursed target.\n- The party unleashes their strongest abilities, combining their efforts to bring down Draven once and for all.\n\nRound 8:\n\n- The party emerges victorious, with Draven Blackthorn collapsing to the ground, defeated. The swirling vortex of dark energy dissipates, and a sense of relief fills the chamber.\n\nRewards:\n\n- The party gains experience points for defeating Draven Blackthorn and saving Frostholm from his malevolent plans.\n- They may find valuable spell scrolls or magic items within the laboratory that can aid them in future adventures.\n\n## Draven Blackthorn\n\n**Tiefling Warlock Scientist**\n\n**Armor Class:** 17 (natural armor) \n\n**Hit Points:** 200 (20d10 + 90) \n\n**Speed:** 30 ft.\n\n**STR:** 12 (+1) \n\n**DEX:** 16 (+3) \n\n**CON:** 14 (+2) \n\n**INT:** 20 (+5)\n\n**WIS:** 12 (+1) \n\n**CHA:** 18 (+4)\n\n**Saving Throws:** Wis +6, Cha +9 \n\n**Skills:** Arcana +12, History +12, Insight +6, Investigation +12 \n\n**Damage Resistances:** Fire \n\n**Damage Immunities:** Poison \n\n**Condition Immunities:** Poisoned \n\n**Senses:** Darkvision 120 ft., passive Perception 11 \n\n**Languages:** Common, Infernal, Abyssal\n\n**Spellcasting:** \n\nDraven is a 20th-level spellcaster. His spellcasting ability is Charisma  (spell save DC 17, +9 to hit with spell attacks). He has the following warlock spell slots: \n\n1st level (4 slots): Armor of Agathys, Hex, Mage Armor\n\n2nd level (3 slots): Hold Person, Invisibility, Mirror Image\n\n3rd level (3 slots): Counterspell, Fireball, Hypnotic Pattern \n\n4th level (3 slots): Banishment, Dimension Door, Evard's Black Tentacles \n\n5th level (2 slots): Cone of Cold, Dominate Person \n\n6th level (1 slot): Circle of Death, Globe of Invulnerability\n\n7th level (1 slot): Finger of Death, Plane Shift\n\n8th level (1 slot): Feeblemind, Power Word Stun\n\n9th level (1 slot): Meteor Swarm\n\n**Eldritch Invocations:** \n\nDraven has the following invocations: Agonizing Blast, Book of Ancient  Secrets, Devil's Sight, Eldritch Spear, Mask of Many Faces\n\n**Features:**\n\n- Dark One's Blessing: Whenever Draven reduces a creature to 0 hit points, he gains temporary hit points equal to his Charisma modifier plus his warlock level (maximum 20).\n- Fiendish Resilience: Draven has resistance to damage from spells and other magical effects.\n- Pact of the Tome: Draven has a Book of Shadows containing additional spells.\n- Otherworldly Leap: Draven's strength allows him to jump three times the normal distance.\n- Devil's Sight: Draven can see normally in darkness, both magical and nonmagical, to a distance of 120 feet.\n\n**Actions:**\n\n- Eldritch Blast: Ranged Spell Attack: +9 to hit, range 120 ft., one target. Hit: 10 (1d10 + 4) force damage.\n- Shadow Blade: Melee Weapon Attack: +9 to hit, reach 5 ft., one creature. Hit: 14 (3d8) psychic damage.\n\n**Legendary Actions (3/day):**\n\n1. Eldritch Blast: Draven uses his Eldritch Blast. This action follows the same rules as described in the initial stat block.\n2. Teleport: Draven magically teleports up to 60 feet to an unoccupied space he can see. This allows him to reposition himself strategically or escape from a dangerous situation.\n3. Warlock's Curse: Draven designates a creature he can see within 60 feet of him. The target is cursed for 1 minute, and Draven gains a bonus to damage rolls against the cursed target equal to his proficiency bonus.\n\n**Legendary Resistance (3/day):** \n\nIf Draven fails a saving throw, he can choose to succeed instead.\n\n**Aura of Shadows:** \n\nDraven is shrouded in an aura of darkness, granting him advantage on Dexterity (Stealth) checks and providing him with half cover (+2 bonus to AC and Dexterity saving throws) against ranged attacks and spells.\n\n**Shadow Step:** \n\nAs a bonus action, Draven can magically teleport up to 60 feet to an unoccupied space he can see that is in dim light or darkness.\n\n**Eldritch Invocations:** \n\nDraven has the following invocations in addition to those mentioned earlier:\n\n- Repelling Blast: When Draven hits a creature with Eldritch Blast, he can push the target up to 10 feet away from him in a straight line.\n- Sculptor of Flesh: Draven can cast the Polymorph spell once using a warlock spell slot. He regains the ability to do so after a long rest.\n\n# Restoring Balance\n\n- After defeating the mad scientist, the party discovers a magical artifact that controls the weather.\n- They learn how to use the artifact to restore balance, bringing an end to the unnatural winter and bringing hope back to Frostholm.\n\nIf the party killed the scientist they need to solve a puzzle to use the artifact\n\n**The Frostbound Relic Puzzle**\n\nDescription: As the players explore deeper into the Frozen Forest, they stumble upon a hidden chamber adorned with intricate ice carvings. In the center of the chamber rests a pedestal with a mystical artifact known as the Frostbound Relic. This artifact has the power to control the eternal winter. However, it is locked within a puzzle mechanism that must be solved to gain control over its power. The players must decipher the puzzle's clues and manipulate the relic to progress.\n\n**Puzzle Setup:** \n\nThe Frostbound Relic is depicted as an ornate crystal sphere suspended above the pedestal. It emits a soft, icy glow. The players notice that the sphere has several rotating rings, each engraved with different symbols and patterns. A set of clues is inscribed on a nearby wall, guiding the players towards the correct sequence of manipulations.\n\n**Clues:**\n\n1. \"In the realm of ice and snow, the seasons' dance you must bestow. Align the symbols, let the cycle unfold, to wield the power, brave and bold.\"\n2. \"Each symbol holds a meaning true, to the seasons they are linked, this is your clue. Summer, autumn, winter, spring, arrange them right, the balance they bring.\"\n\n**Puzzle Solution:** \n\nThe players must rotate the rings of the Frostbound Relic to align the symbols representing the four seasons in the correct order: spring, summer, autumn, winter. The solution corresponds to the natural cycle of seasons.\n\nTo manipulate the Frostbound Relic, the players must interact with the rotating rings. Each ring can be turned clockwise or counterclockwise. As they manipulate the rings, the symbols on each ring change, allowing them to align the symbols in the correct order.\n\n**Consequences of Incorrect Attempts:** \n\nIf the players make an incorrect attempt, the Frostbound Relic reacts, releasing a surge of icy energy that chills the chamber and causes temporary frostbite to those nearby. This serves as a warning and encourages the players to reconsider their approach.\n\n**Successful Completion:**\n\nOnce the players align the symbols correctly, the Frostbound Relic emits a soft, steady glow, and the surrounding chamber begins to warm. The eternal winter outside the chamber starts to recede slowly. The players have gained control over the artifact, allowing them to manipulate the intensity and duration of the winter within the Frozen Forest.\n\n**Reward:** \n\nControlling the Frostbound Relic grants the players the ability to bring temporary relief from the eternal winter, granting them advantages in the Frozen Forest or potential access to previously inaccessible areas. It also opens new possibilities for interaction with NPCs and reveals deeper secrets and quests related to the winter's origin.\n\nRemember, you can adjust the complexity and difficulty of the puzzle based on your players' preferences and the desired level of challenge. Offer hints or additional clues if needed, and reward the players' creativity and problem-solving skills.\n\nIf the party spared the mad scientist the artifact that controls the weather can be controlled much easier.\n\n# The Return\n\n- The adventurers make their way back to Shurgaard, where the townsfolk greet them with gratitude and relief.\n- The town celebrates their victory with a feast and offers the party a reward for their heroic efforts.",
        },
      ],
    },
  ],
};
