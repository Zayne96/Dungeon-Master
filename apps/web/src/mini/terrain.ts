import { T as t, tileAt, type Feature, type GameMap } from "@dnd/mapgen";
import { seededRng } from "@dnd/rules-engine";
import { Sculpt, color, iron, brass, hide, gold, ivory } from "./sculpt";
const timber = "#845236",
  slate = "#526275",
  fire = "#ffba55",
  bronze = "#cd8241";
function scenery(b: Sculpt, type: Feature["type"], broken: boolean) {
  const a = b.add.bind(b),
    l = b.link.bind(b);
  switch (type) {
    case "hatch":
      a("stone", iron, 0, 0.03, 0, 1.12, 0.06, 1.12);
      for (let j = -2; j <= 2; j++) a("box", timber, j * 0.195, 0.073, 0, 0.18, 0.047, 0.953);
      for (const k of [-1, 1]) {
        a("box", iron, 0, 0.11, k * 0.27, 1, 0.034, 0.092);
        for (const x of [-0.4, 0.4]) a("oct", gold, x, 0.13, k * 0.27, 0.056, 0.027, 0.056);
      }
      a("rim", brass, 0, 0.13, 0.09, 0.25, 0.25, 0.25, Math.PI / 2);
      break;
    case "banner":
      a("oct", brass, 0, 0.92, 0, 0.053, 1.84, 0.053);
      a("gem", gold, 0, 1.92, 0, 0.111, 0.194, 0.111);
      a("box", gold, 0, 1.73, 0, 0.87, 0.047, 0.05);
      a("stone", "#982e2c", 0, 1.255, 0, 0.66, 0.92, 0.067);
      a("box", gold, 0, 1.34, 0.04, 0.251, 0.251, 0.044, 0, 0, 0.785);
      for (const k of [-1, 1]) a("box", gold, k * 0.268, 1.28, 0.043, 0.031, 0.882, 0.01);
      break;
    case "bell":
    case "wheel":
      for (const k of [-1, 1]) a("stone", timber, k * 0.493, 0.687, 0, 0.109, 1.375, 0.122);
      a("box", timber, 0, 1.37, 0, 1.19, 0.136, 0.152);
      if (type === "bell") {
        a("flare", bronze, 0, 0.93, 0, 0.67, 0.755, 0.672);
        a("pipe", gold, 0, 0.563, 0, 0.758, 0.091, 0.758);
        a("ball", brass, 0, 0.464, 0, 0.16, 0.165, 0.166);
      } else {
        a("rim", timber, 0, 0.655, 0.16, 1.31, 1.31, 1.3);
        for (let i = 0; i < 12; i++) {
          const r = (i * Math.PI) / 6;
          a(
            "box",
            timber,
            Math.sin(r) * 0.61,
            0.655 + Math.cos(r) * 0.61,
            0.16,
            0.16,
            0.087,
            0.36,
            0,
            0,
            -r,
          );
          a("box", brass, 0, 0.655, 0.16, 0.044, 1.17, 0.061, 0, 0, -r);
        }
        a("oct", iron, 0, 0.65, 0.16, 0.202, 0.52, 0.2, Math.PI / 2);
      }
      break;
    case "crystal":
      for (let i = -1; i <= 1; i++) {
        a(
          "flare",
          i === 0 ? "#6098e2" : "#5883ab",
          i * 0.17,
          0.392,
          0,
          0.26,
          0.893,
          0.26,
          0,
          0,
          i * -0.31,
        );
        a("cone", "#90f3ff", i * 0.3, 0.94, 0, 0.183, 0.25, 0.18, 0, 0, i * -0.31, "shine");
      }
      break;
    case "bridge":
      for (let k = -2; k <= 2; k++)
        a("stone", k % 2 ? hide : timber, k * 0.2, 0.023, 0, 0.191, 0.068, 1);
      break;
    case "shelf":
      a("box", hide, 0, 0.712, 0, 1, 0.143 + 1.28, 0.37);
      for (let j = 0; j < 4; j++) {
        a("box", timber, 0, 0.1 + j * 0.33, 0, 1.08, 0.063, 0.47);
        for (let k = 0; k < 8; k++)
          a(
            "box",
            [brass, "#943830", "#506977", "#487962"][k % 4]!,
            k * 0.107 - 0.39,
            0.257 + j * 0.33,
            0.196,
            0.091,
            0.208 + ((j + k) % 3) * 0.021,
            0.086,
            0,
            0,
            0.07,
          );
      }
      break;
    case "table":
    case "stall":
    case "altar":
      a("stone", type === "altar" ? slate : timber, 0, 0.54, 0, 1.24, 0.159, 0.61);
      for (const k of [-1, 1])
        a("box", type === "altar" ? slate : hide, k * 0.42, 0.27, 0, 0.148, 0.54, 0.42);
      a("box", type === "altar" ? "#972839" : "#a89263", 0, 0.632, 0, 0.39, 0.03, 0.61);
      if (type === "stall") {
        for (const k of [-1, 1]) a("box", timber, k * 0.54, 0.85, 0, 0.055, 1.7, 0.06);
        for (let i = -3; i <= 3; i++)
          a("box", i % 2 ? "#a83230" : ivory, i * 0.2, 1.64, 0, 0.2, 0.124, 1.02, 0.27);
      }
      for (const k of [-1, 1]) {
        a("oct", ivory, k * 0.364, 0.752, 0, 0.09, 0.28, 0.09);
        a("gem", fire, k * 0.364, 0.948, 0, 0.1, 0.193, 0.1, 0, 0, 0, "shine");
      }
      break;
    case "rug":
      a("box", "#8c2926", 0, 0.02, 0, 1.53, 0.034, 1.004);
      for (const k of [-1, 1]) a("box", gold, 0.67 * k, 0.041, 0, 0.027, 0.012, 1);
      break;
    case "cage":
      for (let x = -1; x < 2; x++)
        for (let z = -1; z < 2; z++) a("oct", iron, x * 0.32, 0.57, z * 0.32, 0.05, 1.14, 0.051);
      a("box", iron, 0, 1.128, 0, 0.79, 0.095, 0.79);
      break;
    case "tomb":
      a("stone", slate, 0, 0.26, 0, 0.677, 0.52, 1.224);
      a("stone", "#989589", 0, 0.572, 0, 0.739, 0.14, 1.26);
      a("box", brass, 0, 0.664, 0, 0.285, 0.014, 0.285, 0, 0.78);
      break;
    case "statue":
    case "pillar": {
      const n = broken ? 2 : 4;
      a("stone", slate, 0, 0.108, 0, 0.715, 0.22, 0.715);
      for (let i = 0; i < n; i++)
        a("oct", i % 2 ? "#85868a" : "#7b8191", 0, 0.376 + i * 0.32, 0, 0.44, 0.31, 0.44);
      for (const y of [0.246, 0.226 + n * 0.32]) a("oct", brass, 0, y, 0, 0.527, 0.088, 0.527);
      a("stone", slate, 0, 0.3 + n * 0.32, 0, 0.68, 0.148, 0.68);
      if (type === "statue") a("rock", ivory, 0, 1.82, 0, 0.377, 0.642, 0.4);
      break;
    }
    case "barrel":
      a("oct", timber, 0, 0.327, 0, 0.58, 0.654, 0.58);
      for (const y of [0.105, 0.54]) a("oct", iron, 0, y, 0, 0.604, 0.065, 0.604);
      break;
    case "well":
      for (let i = 0; i < 12; i++) {
        const r = i * 0.5236;
        a("stone", slate, Math.sin(r) * 0.55, 0.255, Math.cos(r) * 0.55, 0.288, 0.512, 0.24, 0, r);
      }
      a("pipe", "#3f9fac", 0, 0.2, 0, 0.88, 0.05, 0.88);
      break;
    case "chest":
      a("stone", timber, 0, 0.28, 0, 0.817, 0.56, 0.542);
      for (const k of [-1, 1]) a("box", brass, k * 0.287, 0.288, 0, 0.068, 0.58, 0.55);
      a("box", gold, 0, 0.31, 0.283, 0.153, 0.149, 0.024);
      break;
    case "campfire":
    case "brazier": {
      const h = type === "brazier" ? 0.64 : 0.116;
      a("flare", iron, 0, h / 2, 0, 0.398, h, 0.398);
      a("flare", brass, 0, h, 0, 0.52, 0.23, 0.52, Math.PI);
      for (let i = -1; i <= 1; i++)
        a(
          "gem",
          i ? "#fc762b" : fire,
          i * 0.109,
          h + 0.208,
          0,
          0.193,
          i ? 0.348 : 0.65,
          0.189,
          0,
          0,
          -i * 0.3,
          "shine",
        );
      break;
    }
    case "pine":
      tree(b, false, 1.1);
      break;
  }
}
function tree(b: Sculpt, ice: boolean, size: number) {
  const a = b.add.bind(b);
  a("oct", timber, 0, 0.537, 0, 0.22, 1.09, 0.22);
  for (let i = 0; i < 4; i++) {
    const w = (1.54 - i * 0.255) * size,
      y = 0.94 + i * 0.397 * size;
    a(
      "fir",
      ["#154238", "#205743", "#337157", "#549270"][i]!,
      0,
      y,
      0,
      w,
      1.2 * size,
      w,
      0,
      i * 1.76,
    );
    if (ice)
      a("fir", "#e4f2f4", 0, y + 0.145 * size, 0, w * 0.816, 1.01 * size, w * 0.816, 0, i * 1.76);
  }
}
export function terrain(
  m: GameMap,
  visible: Set<string>,
  explored: Set<string>,
  taken: Set<string>,
  cut: boolean,
) {
  const b = new Sculpt(),
    a = b.add.bind(b),
    tags = m.tags ?? [];
  const ice = tags.includes("ice"),
    sand = tags.includes("sand"),
    ruin = tags.includes("ruin");
  const stone = ice ? "#8199b2" : sand ? "#bf8863" : "#667583";
  const wood = tags.includes("mill") || tags.includes("inn");
  const grass = ice ? "#c9deea" : sand ? "#c79861" : "#658255";
  const props = new Map(m.features.map((f) => [f.x + "," + f.y, f.type]));
  const around = new Set<string>();
  for (const cell of taken) {
    const [x, y] = cell.split(",").map(Number) as [number, number];
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -2; dy <= 2; dy++) around.add(x + dx + "," + (y + dy));
  }
  const lamps: { x: number; y: number; z: number }[] = [];
  for (const k of explored) {
    const [x, z] = k.split(",").map(Number) as [number, number];
    const tile = tileAt(m, x, z),
      seen = visible.has(k);
    const rand = seededRng((m.seed + x * 7919 + z * 6211) >>> 0);
    const c = (hex: string) => color(hex, (seen ? 0.81 : 0.22) * (0.86 + rand() * 0.32));
    const prop = props.get(k);
    const solid = tile === t.rock || tile === t.building;
    b.at(x, 0, z);
    a("box", c("#2e3644"), 0, -0.297, 0, 0.999, 0.47, 0.999);
    if (solid) {
      if (tile === t.rock && m.kind === "cave") {
        for (let j = 0; j < 3; j++)
          a(
            "rock",
            c(stone),
            rand() * 0.5 - 0.25,
            0.165,
            rand() * 0.45 - 0.22,
            0.96,
            (cut ? 0.46 : 0.7) + rand() * 0.977,
            0.934,
            0.12,
            rand(),
            0.23,
          );
      } else {
        const house = tile === t.building,
          n = cut ? 1 : house ? 4 : ruin ? 1 + Math.floor(rand() * 3) : 3;
        for (let i = 0; i < n; i++)
          a(
            "stone",
            c(house ? "#c3976c" : stone),
            0,
            0.136 + i * 0.325,
            0,
            0.981,
            0.321,
            0.982,
            0,
            rand() * 0.018,
          );
        a("stone", c(house ? "#754038" : "#99a5ab"), 0, n * 0.325 + 0.037, 0, 1.013, 0.155, 1.013);
        if (house && !cut) {
          const r = m.rooms.find((r) => x >= r.x && z >= r.y && x < r.x + r.w && z < r.y + r.h);
          const slope = r ? Math.min(z - r.y, r.y + r.h - z - 1) : 0;
          a("box", c("#733f34"), 0, 1.46 + slope * 0.151, 0, 1, 0.31 + slope * 0.31, 1);
          a(
            "stone",
            c(ice ? "#cedae1" : "#9b5044"),
            0,
            1.638 + slope * 0.317,
            0,
            1.04,
            0.128,
            1.126,
          );
          if (rand() > 0.55 && seen)
            for (let j = 0; j < 4; j++) {
              b.at(x, 0, z, (j * Math.PI) / 2);
              a("box", hide, 0, 0.78, 0.49, 0.425, 0.61, 0.053);
              a("box", fire, 0, 0.78, 0.525, 0.267, 0.436, 0.016, 0, 0, 0, "shine");
              a("box", hide, 0, 0.78, 0.542, 0.048, 0.442, 0.018);
            }
        }
        if (!house && seen && rand() > 0.83 && !cut) {
          a("pipe", brass, 0, 1.133, 0, 0.23, 0.2, 0.23);
          a("gem", fire, 0, 1.343, 0, 0.204, 0.384, 0.201, 0, 0, 0, "shine");
          lamps.push({ x, y: 1.42, z });
        }
      }
      continue;
    }
    if (tile === t.water || tile === t.deep) {
      a("box", c(tile === t.water ? "#348b93" : "#16455a"), 0, -0.047, 0, 1, 0.068, 1);
      for (let j = 0; j < 2; j++)
        a(
          "box",
          c("#76b6b8"),
          rand() * 0.65 - 0.32,
          -0.009,
          rand() * 0.7 - 0.35,
          rand() * 0.26 + 0.068,
          0.006,
          0.021,
        );
    } else if (tile === t.grass || tile === t.tree || tile === t.road) {
      a(
        "box",
        c(tile === t.road ? (ice ? "#8a9cab" : "#a4825e") : grass),
        0,
        -0.058,
        0,
        1,
        0.104,
        1,
      );
      if (tile === t.tree && !cut && !sand && !around.has(k)) tree(b, ice, 0.67 + rand() * 0.43);
      else if (tile === t.tree) a("rock", c(stone), 0, 0.25, 0, 0.84, 0.76, 0.84);
      else if (!prop)
        for (let j = 0; j < 4; j++) {
          const road = tile === t.road;
          a(
            road ? "rock" : "fir",
            c(road ? "#b39c7a" : ice ? "#f0f8ff" : sand ? "#e2b569" : "#91a955"),
            rand() - 0.5,
            0,
            rand() - 0.5,
            0.094 + rand() * 0.136,
            road ? 0.048 : rand() * 0.31,
            0.14,
            0,
            rand(),
            0.14,
          );
        }
    } else {
      if (wood) {
        for (let j = -1; j <= 1; j++) {
          a("stone", c("#885634"), 0, -0.058, j * 0.33, 0.998, 0.12, 0.323);
          for (const side of [-1, 1])
            a("oct", iron, side * 0.423, 0.006, j * 0.33, 0.041, 0.013, 0.041);
        }
      } else a("stone", c(stone), 0, -0.077, 0, 0.989, 0.17, 0.984, 0, rand() * 0.018);
      if (tile === t.door)
        for (const j of [-1, 1]) a("stone", timber, j * 0.448, 0.455, 0, 0.105, 0.939, 0.142);
      if (tile === t.stairs)
        for (let j = 0; j < 4; j++)
          a("box", c("#b5a18a"), 0, j * 0.051, -0.376 + j * 0.249, 0.95, 0.084, 0.241);
      if (tile === t.rubble || (!wood && !prop && rand() > 0.82))
        for (let i = 0; i < 4; i++)
          a(
            "rock",
            c("#9d9385"),
            rand() * 0.37 - 0.44,
            0.03,
            rand() * 0.22 - 0.43,
            0.12 + rand() * 0.13,
            tile === t.rubble ? 0.307 : 0.076,
            0.211,
            0.1,
            rand(),
            0,
          );
    }
    if (prop && seen && (!taken.has(k) || prop === "rug" || prop === "bridge")) {
      b.at(x, 0, z, prop === "bridge" || prop === "rug" ? 0 : 0.11);
      if (prop === "pine") {
        if (!cut && !around.has(k)) tree(b, ice, 1.1);
      } else if (wood && prop === "pillar") {
        a("stone", hide, 0, 0.915, 0, 0.371, 1.83, 0.371);
        for (const j of [0.21, 1.55]) a("stone", iron, 0, j, 0, 0.407, 0.148, 0.407);
        for (const k of [-1, 1]) b.link([0, 1.14, 0], [k * 0.53, 1.75, 0], 0.146, timber, "box");
        a("box", timber, 0, 1.86, 0, 1.38, 0.193, 0.42);
      } else scenery(b, prop, ruin);
      if (prop === "brazier" || prop === "campfire" || prop === "altar")
        lamps.push({ x, y: 1.18, z });
    }
  }
  return { mesh: b.finish(), lamps };
}
