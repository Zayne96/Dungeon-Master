import { Sculpt, color, gold, iron, brass, hide, ivory, type V } from "./sculpt";
export interface Figure {
  npc?: boolean;
  role: string;
  race?: string;
  paint?: string;
  enemy?: boolean;
  trim?: string;
}
const wardrobe: Record<string, string> = {
  bard: "#9e3162",
  cleric: "#ece1bf",
  druid: "#467c42",
  fighter: "#ac3831",
  monk: "#dc7a30",
  paladin: "#416f99",
  ranger: "#348368",
  rogue: "#565077",
  sorcerer: "#b74a27",
  warlock: "#623a77",
  wizard: "#26549c",
  barbarian: "#8b3a25",
};
// All models are centred over the same one-square foot. The local front is +Z.
export function miniature(f: Figure) {
  const s = new Sculpt(),
    a = s.add.bind(s),
    l = s.link.bind(s);
  const id = f.role.toLowerCase(),
    race = f.race ?? "";
  const trim = f.enemy
    ? "#bf5639"
    : f.trim === "iron"
      ? "#b0bdc7"
      : f.trim === "bone"
        ? ivory
        : f.trim === "verdant"
          ? "#87d4ac"
          : gold;
  const cloth = f.paint ?? wardrobe[id] ?? (f.enemy ? "#943e39" : "#45687c");
  const steel = "#8da3b0",
    bone = "#dbc799";
  a("pipe", iron, 0, 0.065, 0, 0.91, 0.13, 0.91);
  a("flare", trim, 0, 0.14, 0, 0.91, 0.068, 0.91, 0, 0, 0, "metal");
  a("pipe", "#383833", 0, 0.18, 0, 0.78, 0.065, 0.78);
  for (let i = 0; i < 9; i++)
    a(
      "gem",
      i % 3 === 0 ? "#838075" : "#535451",
      Math.cos(i * 2.4) * 0.29,
      0.225,
      Math.sin(i * 2.4) * 0.29,
      0.14,
      0.07,
      0.15,
      0,
      i,
    );
  if (id === "gelatinous-cube") {
    a("stone", "#31b399", 0, 0.65, 0, 0.76, 0.85, 0.76);
    for (let j = 0; j < 6; j++)
      a("ball", "#a9eed9", Math.sin(j) * 0.25, 0.4 + j * 0.1, 0.365, 0.09, 0.09, 0.09);
  } else if (id === "giant-spider") {
    a("rock", "#472e43", 0, 0.57, -0.17, 0.72, 0.62, 0.78);
    a("ball", iron, 0, 0.52, 0.24, 0.42, 0.38, 0.4);
    for (const side of [-1, 1])
      for (let i = 0; i < 4; i++) {
        const knee: V = [side * (0.52 - i * 0.04), 0.73, 0.34 - i * 0.22];
        l([0, 0.48, 0.13], knee, 0.093, iron);
        l(knee, [side * 0.56, 0.21, 0.51 - i * 0.32], 0.076, "#502f37");
        a(
          "ball",
          "#fa6545",
          side * (0.04 + i * 0.032),
          0.55,
          0.42,
          0.05,
          0.05,
          0.05,
          0,
          0,
          0,
          "shine",
        );
      }
  } else if (/wolf|cat|rat|owlbear|dragon-wyrmling|mimic/.test(id)) {
    const dragon = id.includes("dragon"),
      bear = id === "owlbear",
      rat = id.includes("rat");
    const fur =
      id === "cat"
        ? "#eeeecc"
        : dragon
          ? "#ba3924"
          : rat
            ? "#70605b"
            : bear
              ? "#874834"
              : id.includes("winter")
                ? "#e5eef1"
                : "#646971";
    a("rock", fur, 0, 0.65, 0, 0.63, 0.66, 0.92);
    a("rock", fur, 0, 0.91, 0.29, 0.65, 0.62, 0.55);
    a("rock", ivory, 0, 0.835, 0.52, 0.38, 0.26, 0.34);
    a("ball", iron, 0, 0.883, 0.67, 0.16, 0.11, 0.1);
    l([0, 0.64, -0.31], [0.23, 0.88, -0.67], rat ? 0.055 : 0.2, fur, "flare");
    for (const k of [-1, 1]) {
      for (const j of [-1, 1]) {
        l([0.18 * k, 0.69, 0.24 * j], [0.22 * k, 0.27, 0.27 * j], bear ? 0.28 : 0.15, fur);
        a("ball", iron, 0.22 * k, 0.27, 0.27 * j + 0.04, 0.2, 0.13, 0.24);
      }
      a("cone", fur, k * 0.2, 1.2, 0.25, 0.19, 0.41, 0.17, -0.2, 0, -k * 0.2);
      a("ball", "#ffbd44", k * 0.135, 0.98, 0.52, 0.093, 0.06, 0.06, 0, 0, 0, "shine");
      if (dragon) {
        a("flare", "#8c281a", k * 0.45, 1, -0.22, 0.56, 0.96, 0.13, 0.2, 0, -k * 0.64);
        l([k * 0.2, 0.73, 0], [k * 0.75, 1.41, -0.2], 0.08, brass);
      }
      if (id === "mimic") {
        a("box", hide, 0, 0.62, 0.51, 0.78, 0.48, 0.33);
        a("box", brass, 0, 1.12, 0.39, 0.79, 0.16, 0.43, -0.4);
        a("cone", ivory, 0.2 * k, 0.92, 0.62, 0.12, 0.28, 0.12);
      }
    }
  } else {
    const short = /gnome|halfling|dwarf|goblin|kobold/.test(race + id);
    const big = /ogre|sentinel|bugbear/.test(id);
    const dark = /rogue|ranger|cultist|warlock|bandit/.test(id);
    const plate = /fighter|paladin|guard|sentinel|cleric|captain|hobgoblin/.test(id);
    const robes = /cleric|wizard|warlock|sorcerer|druid|cultist|blackthorn|elder/.test(id);
    const wild = /druid|barbarian|orc|ogre|gnoll|bugbear/.test(id);
    const skull = /skeleton|ghoul/.test(id);
    const skin = skull
      ? bone
      : /goblin|orc|zombie/.test(id + race)
        ? "#739458"
        : /dragonborn|tiefling|kobold/.test(race + id)
          ? "#b65a46"
          : id === "monk"
            ? "#ac6346"
            : "#d79b70";
    s.at(0, 0.21, 0, 0, short ? 0.81 : big ? 1.18 : 1);
    // A bent rear knee, planted leading boot and swept mantle give the piece a silhouette.
    for (const k of [-1, 1]) {
      const foot: V = [k * 0.155, 0.09, -k * 0.12],
        knee: V = [k * 0.135, 0.365, 0.07 - k * 0.07];
      a("stone", hide, foot[0], 0.077, foot[2] + 0.044, 0.185, 0.14, 0.298, 0, k * 0.15);
      l(foot, knee, skull ? 0.067 : 0.165, skull ? bone : plate ? steel : hide, "flare");
      l(knee, [k * 0.086, 0.665, 0], skull ? 0.08 : 0.196, skull ? bone : iron);
      a("ball", plate ? trim : hide, ...knee, 0.178, 0.152, 0.175);
    }
    if (!skull) {
      for (let j = -3; j <= 3; j++) {
        const dx = j * 0.089;
        l(
          [dx, 0.165, -0.36 + 0.014 * j * j],
          [dx * 0.75, 1.046, -0.09],
          0.213,
          color(cloth, 1 - j * j * 0.04),
          "flare",
        );
      }
      if (robes || id === "monk") {
        a("flare", cloth, 0, 0.397, 0, 0.584, 0.67, 0.51);
        a("flare", trim, 0, 0.123, 0, 0.575, 0.048, 0.49);
        a("stone", color(cloth, 0.62), 0, 0.47, 0.216, 0.166, 0.58, 0.047, -0.11);
        a("box", trim, 0, 0.47, 0.242, 0.022, 0.58, 0.023, -0.11);
      }
    }
    a(
      "flare",
      skull ? bone : plate ? steel : wild ? skin : cloth,
      0,
      0.824,
      0,
      0.535,
      0.485,
      0.354,
      Math.PI,
    );
    a("pipe", hide, 0, 0.664, 0, 0.417, 0.105, 0.35);
    a("stone", trim, 0, 0.67, 0.183, 0.135, 0.1, 0.053);
    l([-0.182, 0.993, 0.14], [0.162, 0.726, 0.15], 0.065, hide, "box");
    a("ball", trim, 0.111, 0.778, 0.19, 0.073, 0.073, 0.032);
    a("stone", hide, 0.208, 0.617, 0.108, 0.11, 0.145, 0.137);
    const hand: V = [0.38, robes ? 0.9 : 0.75, 0.268];
    for (const k of [-1, 1]) {
      const elbow: V = [k * 0.331, 0.785, k * 0.032],
        p: V = k === 1 ? hand : [-0.36, 0.694, 0.205];
      l([k * 0.252, 1, 0], elbow, skull ? 0.075 : 0.181, skull ? bone : wild ? skin : cloth);
      l(elbow, p, skull ? 0.058 : 0.147, skull ? bone : plate ? steel : hide, "flare");
      a("ball", wild ? skin : skull ? bone : hide, ...p, 0.143, 0.15, 0.148);
      a("ball", trim, k * 0.241, 1, 0, 0.306, 0.184, 0.347);
      a("ball", plate ? steel : wild ? bone : cloth, k * 0.25, 1.04, 0, 0.31, 0.185, 0.34);
      if (wild)
        for (let i = 0; i < 3; i++)
          a(
            "cone",
            bone,
            k * (0.23 + i * 0.05),
            1.137,
            0.06 - i * 0.047,
            0.084,
            0.24,
            0.088,
            0,
            0,
            -k * 0.55,
          );
    }
    a("pipe", trim, 0, 1.09, 0, 0.4, 0.073, 0.398);
    if (dark || robes) a("ball", color(cloth, 0.65), 0, 1.277, -0.074, 0.544, 0.574, 0.539);
    a("ball", plate ? iron : dark ? "#37252a" : skin, 0, 1.289, 0.032, 0.407, 0.47, 0.408);
    if (plate) {
      a("ball", steel, 0, 1.381, 0.018, 0.462, 0.392, 0.453);
      a("pipe", trim, 0, 1.371, 0.02, 0.48, 0.05, 0.48, 0, 0, 0, "metal");
      a("stone", trim, 0, 1.258, 0.239, 0.044, 0.222, 0.048);
      for (const k of [-1, 1])
        a("stone", steel, 0.144 * k, 1.218, 0.165, 0.115, 0.175, 0.124, 0, k * 0.25);
      a("ball", cloth, 0, 1.591, -0.07, 0.104, 0.176, 0.371, 0.18);
      a("ball", cloth, 0, 1.473, -0.216, 0.094, 0.283, 0.102, 0.18);
    } else {
      a("ball", skin, 0, 1.265, 0.228, 0.06, 0.073, 0.066);
      if (!skull && !dark && !robes)
        a(
          "ball",
          id === "herbalist"
            ? "#c16127"
            : id === "trader"
              ? "#c99e54"
              : id === "traveller"
                ? "#837572"
                : id === "bard"
                  ? "#c7792b"
                  : "#493025",
          0,
          1.437,
          -0.022,
          0.446,
          0.208,
          0.431,
        );
      if (!plate && (/dwarf/.test(race) || id === "wizard" || id === "druid" || id === "elder"))
        a("cone", ivory, 0, 1.09, 0.193, 0.318, 0.427, 0.215, -2.86);
      if (dark) a("ball", cloth, 0, 1.165, 0.14, 0.378, 0.176, 0.231);
    }
    for (const k of [-1, 1]) {
      a(
        "ball",
        skull ? "#2d1916" : dark || plate ? "#ffc468" : "#211b23",
        k * 0.078,
        1.307,
        0.219,
        skull ? 0.112 : 0.049,
        skull ? 0.107 : 0.038,
        0.044,
      );
      if (/elf|goblin|gnoll/.test(id + race))
        l([k * 0.146, 1.26, 0.055], [k * 0.352, 1.431, -0.008], 0.133, skin, "cone");
      if (/tiefling|dragonborn|warlock|druid|barbarian/.test(race + id))
        l([k * 0.157, 1.409, 0], [k * 0.246, 1.706, -0.141], 0.136, ivory, "cone");
    }
    if (id === "herbalist") a("ball", "#c16127", 0, 1.525, -0.14, 0.25, 0.27, 0.244);
    if (id === "wizard" || id === "bard" || id === "trader") {
      a("pipe", cloth, 0, 1.442, 0.013, 0.724, 0.064, 0.694, 0, 0, 0.09);
      a(
        "cone",
        cloth,
        0.035,
        1.655,
        -0.034,
        0.501,
        id === "wizard" ? 0.639 : 0.238,
        0.511,
        -0.25,
        0,
        -0.16,
      );
      a("oct", trim, 0, 1.512, -0.006, 0.467, 0.044, 0.478);
      if (id === "bard") l([0.164, 1.482, 0], [0.439, 1.89, -0.13], 0.141, "#eec47b", "flare");
    }
    if (robes) {
      l([0.391, 0, 0.19], [0.376, 1.452, 0.307], 0.061, hide);
      a("rim", trim, 0.379, 1.553, 0.31, 0.308, 0.308, 0.308, 0, 0, 0, "metal");
      a(
        "gem",
        id === "druid" ? "#89f5a8" : "#7de1ff",
        0.379,
        1.554,
        0.311,
        0.143,
        0.228,
        0.14,
        0,
        0,
        0,
        "shine",
      );
    } else if (id === "ranger" || id === "bard") {
      for (const k of [-1, 1]) {
        l(hand, [0.449, 0.77 + k * 0.316, 0.34], 0.072, trim);
        l([0.449, 0.77 + k * 0.316, 0.34], [0.363, 0.77 + k * 0.53, 0.27], 0.054, brass);
      }
      l([0.363, 0.24, 0.27], [0.363, 1.3, 0.27], 0.015, ivory);
    } else if (f.npc && !plate) {
      a("ball", "#ffd38a", 0.38, 0.572, 0.266, 0.163, 0.234, 0.153, 0, 0, 0, "shine");
      for (const y of [0.439, 0.698]) a("oct", brass, 0.38, y, 0.266, 0.213, 0.046, 0.21);
      a("stone", ivory, 0, 0.553, 0.212, 0.359, 0.412, 0.03, -0.13);
    } else if (id !== "monk") {
      l([0.366, 0.568, 0.263], [0.426, 0.924, 0.28], 0.076, brass);
      l([0.264, 0.901, 0.264], [0.553, 0.871, 0.301], 0.053, trim);
      l(
        [0.416, 0.91, 0.282],
        [0.573, dark ? 1.238 : 1.615, 0.418],
        0.121,
        "#d0e1f2",
        "cone",
        "metal",
      );
      if (wild) a("stone", steel, 0.527, 1.308, 0.35, 0.407, 0.226, 0.079, 0, 0, -0.24);
    }
    if (plate || id === "goblin" || id === "skeleton") {
      a("pipe", trim, -0.355, 0.736, 0.324, 0.557, 0.086, 0.557, Math.PI / 2);
      a("pipe", cloth, -0.355, 0.736, 0.372, 0.489, 0.034, 0.489, Math.PI / 2);
      a("box", trim, -0.355, 0.736, 0.401, 0.182, 0.182, 0.039, 0, 0, Math.PI / 4);
      a("ball", iron, -0.355, 0.736, 0.426, 0.117, 0.117, 0.057);
    }
  }
  return s.finish();
}
