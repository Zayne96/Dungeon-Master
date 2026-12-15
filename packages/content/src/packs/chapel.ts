import type { Skill, Character } from "@dnd/rules-engine";

export const guest: Character = {
  id: "guest",
  name: "Elian Voss",
  level: 1,
  raceId: "human",
  classId: "rogue",
  backgroundId: "lamplighter",
  abilityMethod: "standard",
  baseScores: { str: 10, dex: 15, con: 12, int: 14, wis: 13, cha: 8 },
  chosenSkills: ["investigation", "acrobatics", "insight", "persuasion"],
  equipment: [],
  gold: 10,
  token: { frame: "gilded", color: "#783229", sigil: "moon" },
};

export type Trial = { skill: Skill; dc: number; pass: string; fail: string };
export type Choice = {
  label: string;
  to: string;
  icon: "door" | "bell" | "water" | "talk" | "eye" | "scroll" | "key" | "back" | "lantern";
  check?: Trial;
};
export type Place = "road" | "chapel" | "tower" | "water" | "vault";
export type Chapter = {
  title: string;
  place: Place;
  body: string;
  choices: Choice[];
  clue?: string;
  item?: string;
  spent?: string;
  finale?: boolean;
};
export const receipt = "Lamp oil receipt";
export const key = "Vesper key";
export const rubbing = "Brass rubbing";
export const name = "The Bell Under the Chapel";
const back: Choice = { label: "Return to the causeway", icon: "back", to: "road" };
const vault: Choice = { label: "Descend to the undercroft", icon: "lantern", to: "vault" };
const landing: Choice = { label: "Follow the waterline", icon: "water", to: "landing" };
const tower: Choice = { label: "Climb the bell tower", icon: "bell", to: "tower" };
const widow: Choice = { label: "Knock on the chapel door", icon: "door", to: "widow" };
const offer: Choice = { label: "Slip the receipt under the door", icon: "scroll", to: "gift" };
const sound: Choice = { label: "Sound the warning bell", icon: "bell", to: "ring" };
const ask: Choice = { label: "Ask who lives below", icon: "talk", to: "promise" };
const lift: Choice = {
  label: "Lift the iron sluice",
  icon: "key",
  to: "escape",
  check: { skill: "athletics", dc: 13, pass: "escape", fail: "jam" },
};
const trade: Choice = {
  label: "Offer to carry the next delivery",
  icon: "talk",
  to: "promise",
  check: { skill: "persuasion", dc: 12, pass: "promise", fail: "refusal" },
};
export const rooms: Record<string, Chapter> = {
  road: {
    title: "The Causeway",
    place: "road",
    body: "Each night at dusk, the chapel bell tolls across the lake. Five years ago, you watched them cut the rope.\n\nTonight the ferryman paid you to bring a receipt to the keeper’s widow. One barrel of lamp oil, delivered to a room that ought to be underwater.\n\nThe bell sounds. You feel it through the soles of your boots.",
    choices: [widow, tower, landing],
  },
  return: {
    title: "The Causeway",
    place: "road",
    body: "The lake has climbed another step. Across the water a lamplighter moves from window to window, pinching out each flame.",
    choices: [widow, tower, landing],
  },
  widow: {
    title: "The Chapel Door",
    place: "chapel",
    body: "A woman slides back the little brass grille. Behind her, a dozen damp coats hang from the choir rail. Most would fit a child.\n\n“Please,” she says, looking past you to the town. “Don’t let them see the light.”",
    choices: [offer, trade, back],
  },
  gift: {
    title: "A Crooked Hand",
    place: "chapel",
    spent: receipt,
    item: key,
    clue: "The ferryman is the widow’s son. His mother traded the oil receipt for a key to the cistern.",
    body: "“I’d know my son’s crooked E anywhere.” She touches the signature with her thumb and puts the receipt in her apron.\n\nA long key slides out under the door. “The little arch by the boat. Turn it twice. And if you hear them calling, answer.”",
    choices: [ask, landing, back],
  },
  welcome: {
    title: "The Widow",
    place: "chapel",
    body: "The widow holds the grille open. “I’ve still got my boy’s receipt. You’ve still got the key, I hope?”",
    choices: [ask, landing, back],
  },
  refusal: {
    title: "The Grille Shuts",
    place: "chapel",
    body: "“The last man who offered to help came back with the bailiff.”\n\nA corner of paper stirs in the draught under the door. She is still there, waiting.",
    choices: [offer, tower, landing],
  },
  promise: {
    title: "The Missing Names",
    place: "chapel",
    body: "“Six families struck off the parish rolls. Their houses went to pay the miller’s debts. I gave them the old cistern. Now he’s opened his spillway.”\n\nThe widow raises the flagstone beneath the font. A steep stair descends into the sound of running water.",
    clue: "Six families shelter beneath the chapel. The miller opened his spillway.",
    choices: [vault, back],
  },
  tower: {
    title: "The Belfry",
    place: "tower",
    body: "The rope ends in a tuft of hemp, high above your reach. A wren has nested in the hollow of the bell. She sleeps through the next stroke.\n\nOn the sill, a strip of brass bears three symbols worn almost smooth.",
    choices: [
      {
        label: "Take a rubbing of the brass",
        icon: "scroll",
        to: "cipher",
        check: { skill: "investigation", dc: 12, pass: "cipher", fail: "smear" },
      },
      { label: "Listen through the stone", icon: "eye", to: "listen" },
      back,
    ],
  },
  cipher: {
    title: "The Founder’s Mark",
    place: "tower",
    item: rubbing,
    clue: "Three strokes recall the ferry. The iron sluice opens with a counterweight.",
    body: "Charcoal finds the old grooves. Three little boats, each under a bell. Beside them a diagram shows how the sluice is balanced. One stone lifted out of its cradle would let the whole gate rise.\n\nBelow the sill you find the top of a service ladder.",
    choices: [vault, landing, back],
  },
  smear: {
    title: "A Stain of Soot",
    place: "tower",
    clue: "The rain spoiled the rubbing. A copper pipe runs from the belfry into the rock.",
    body: "A gust of rain turns the charcoal to paste. As you wipe it off, the sill hums against your palm. A copper pipe runs down through the floor.\n\nSomeone is tapping on it from below.",
    choices: [{ label: "Put an ear to the pipe", icon: "eye", to: "listen" }, landing, back],
  },
  listen: {
    title: "The Speaking Pipe",
    place: "tower",
    clue: "A child called up through the speaking pipe. The bell is below the waterline.",
    body: "“Mam? Are you coming?” A child’s voice, close enough to hear the catch in her breath.\n\n“Water’s at the lip of the bell.” She tells you how to unlatch the service ladder beneath the sill.",
    choices: [vault, back],
  },
  landing: {
    title: "The Landing",
    place: "water",
    body: "The ferryman’s skiff knocks gently against the arch. A chain vanishes into a keyhole. Black water laps at a chalk mark labelled WINTER HIGH.\n\nIt is midsummer.",
    choices: [
      { label: "Turn the vesper key twice", icon: "key", to: "unlocked" },
      {
        label: "Balance along the flooded ledge",
        icon: "water",
        to: "vault",
        check: { skill: "acrobatics", dc: 11, pass: "vault", fail: "fall" },
      },
      { label: "Search the skiff", icon: "eye", to: "boat" },
      back,
    ],
  },
  unlocked: {
    title: "The Water Gate",
    place: "water",
    body: "The first turn frees the chain. The second draws a footbridge out of the wall. On the far side, a girl in a man’s boots lifts a lantern.",
    clue: "The water gate is open. The bridge is down.",
    choices: [vault, back],
  },
  boat: {
    title: "The Ferryman’s Skiff",
    place: "water",
    clue: "The ferryman left a spare oar and a folded note. Three strokes call him home.",
    body: "A note is folded under the spare oar. “Three strokes, Mam. I’ll come, even if they’re watching.”\n\nThe oar fits a square socket in the stone. With a little leverage the grille opens just wide enough to squeeze through.",
    choices: [vault, back],
  },
  fall: {
    title: "Cold Water",
    place: "water",
    clue: "A girl pulled you to safety through a gap beside the gate.",
    body: "Your heel slips. For a moment the lanterns swim beneath you. A small hand catches your collar and hauls you through a gap beside the gate.\n\n“You’re too big to be doing that,” says a girl in a man’s boots.",
    choices: [vault],
  },
  vault: {
    title: "The Undercroft",
    place: "vault",
    clue: "A float strikes a second bell as the lake rises. Six families need a way out.",
    body: "A bronze bell hangs mouth down in the rising water. A cork float lifts its clapper with each swell. Beyond it, six families stand on the last dry benches.\n\n“Ring it loud enough and the ferry will come,” says the girl. “So will the men who put us here.”",
    choices: [
      { label: "Signal the ferryman in three strokes", icon: "bell", to: "ferry" },
      { label: "Release the stone counterweight", icon: "key", to: "escape" },
      lift,
      sound,
      { label: "Lead them up the widow’s stair", icon: "lantern", to: "stair" },
    ],
  },
  jam: {
    title: "The Bent Handle",
    place: "vault",
    body: "The handle bends in your grip. A stone drops out of the wall and the gate rises a hand’s breadth before it sticks. The smallest children could fit. Their parents could not.\n\nThe girl holds out the clapper.",
    choices: [sound, { label: "Send the children through first", icon: "water", to: "children" }],
  },
  ring: {
    title: "All the Lamps of Town",
    place: "vault",
    finale: true,
    body: "The first boat carries the ferryman. The second carries the bailiff. Then comes a third, and a fourth. By the time the bailiff puts a foot on the landing, half the parish is there to ask him where their neighbours have been.\n\nAt dawn, the widow hangs the wet coats on the churchyard fence in full view of the town.",
    choices: [],
  },
  ferry: {
    title: "Three Strokes",
    place: "water",
    finale: true,
    body: "Two quick notes and a third that goes on trembling in the hull. The ferryman rows out of the fog without a lamp. He makes six crossings. You spend the last one holding a sleeping girl’s boots.\n\nYears later a parcel arrives. Inside is a pair of boots, just your size.",
    choices: [],
  },
  stair: {
    title: "The Morning Choir",
    place: "chapel",
    finale: true,
    body: "The widow counts heads as they climb. At matins, six families are sitting in the pews they used to rent. When the clerk starts reading the names of the dead, a man in the back row clears his throat.\n\n“Present,” he says.",
    choices: [],
  },
  children: {
    title: "The Long Way Round",
    place: "water",
    finale: true,
    body: "The children swim out into the reeds. You wait in the dark with their parents. When the gate finally lifts, a dozen small hands are pulling on a rope from the other side.\n\nThe girl takes her boots back. “Now we’re even.”",
    choices: [],
  },
  escape: {
    title: "An Empty Cistern",
    place: "vault",
    finale: true,
    body: "The gate goes up with a sound like a cart crossing a bridge. Water falls away into the old millrace. The families follow it, walking beneath the town by lantern light.\n\nThe bailiff arrives at sunrise. In the silt he finds the names of six families written in a child’s hand.",
    choices: [],
  },
};
