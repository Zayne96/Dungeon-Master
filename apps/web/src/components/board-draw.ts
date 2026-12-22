/**
 * Draws a generated map as an inked cartographer's chart: sepia floors with a
 * faint grid, cross-hatched rock, washed water and hand-wobbled walls. All
 * strokes are seeded so every screen draws the same board.
 */
import { T, tileAt, type GameMap, type Feature } from "@dnd/mapgen";
import { seededRng } from "@dnd/rules-engine";

const C = {
  paper: "#e9d7ae",
  paperDark: "#dcc392",
  ink: "#2b1a10",
  inkSoft: "rgba(43,26,16,0.55)",
  grid: "rgba(43,26,16,0.12)",
  rock: "#3a2617",
  water: "rgba(58,110,140,0.45)",
  deep: "rgba(30,62,92,0.7)",
  grass: "#cfc48b",
  tree: "#3f5d34",
  road: "#d6b98a",
  roof: "#7a3b26",
};

const solid = (t: number) => t === T.rock || t === T.building;

export function drawBoard(ctx: CanvasRenderingContext2D, m: GameMap, cell: number) {
  const rng = seededRng(m.seed ^ 0x5eed);
  const wob = () => (rng() - 0.5) * cell * 0.12;
  ctx.save();
  ctx.fillStyle = C.rock;
  ctx.fillRect(0, 0, m.width * cell, m.height * cell);

  // Ground.
  for (let y = 0; y < m.height; y++)
    for (let x = 0; x < m.width; x++) {
      const t = tileAt(m, x, y);
      const px = x * cell;
      const py = y * cell;
      if (t === T.rock) continue;
      ctx.fillStyle =
        t === T.grass || t === T.tree
          ? C.grass
          : t === T.road
            ? C.road
            : t === T.building
              ? C.roof
              : (x + y) % 2
                ? C.paper
                : C.paperDark;
      ctx.fillRect(px, py, cell + 0.5, cell + 0.5);
      if (t === T.water || t === T.deep) {
        ctx.fillStyle = t === T.deep ? C.deep : C.water;
        ctx.fillRect(px, py, cell + 0.5, cell + 0.5);
        ctx.strokeStyle = "rgba(240,248,255,0.35)";
        ctx.lineWidth = Math.max(1, cell * 0.05);
        ctx.beginPath();
        const yy = py + cell * (0.35 + rng() * 0.3);
        ctx.moveTo(px + cell * 0.15, yy);
        ctx.quadraticCurveTo(px + cell * 0.5, yy - cell * 0.12, px + cell * 0.85, yy);
        ctx.stroke();
      }
      if (t === T.building) {
        ctx.strokeStyle = "rgba(0,0,0,0.25)";
        ctx.lineWidth = 1;
        for (let k = 0.2; k < 1; k += 0.25) {
          ctx.beginPath();
          ctx.moveTo(px, py + cell * k);
          ctx.lineTo(px + cell, py + cell * k);
          ctx.stroke();
        }
      }
      if (t === T.rubble) {
        ctx.fillStyle = C.inkSoft;
        for (let k = 0; k < 4; k++) {
          ctx.beginPath();
          ctx.arc(
            px + cell * (0.2 + rng() * 0.6),
            py + cell * (0.2 + rng() * 0.6),
            cell * (0.06 + rng() * 0.06),
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
      }
      if (t === T.stairs) {
        ctx.strokeStyle = C.ink;
        ctx.lineWidth = Math.max(1, cell * 0.06);
        for (let k = 1; k < 5; k++) {
          ctx.beginPath();
          ctx.moveTo(px + cell * 0.15, py + (cell * k) / 5);
          ctx.lineTo(px + cell * 0.85, py + (cell * k) / 5);
          ctx.stroke();
        }
      }
    }

  // Grid on open ground.
  ctx.strokeStyle = C.grid;
  ctx.lineWidth = 1;
  for (let y = 0; y < m.height; y++)
    for (let x = 0; x < m.width; x++) {
      const t = tileAt(m, x, y);
      if (solid(t) || t === T.tree) continue;
      ctx.strokeRect(x * cell + 0.5, y * cell + 0.5, cell, cell);
    }

  // Hatching on rock that borders open ground.
  ctx.strokeStyle = "rgba(233,215,174,0.28)";
  ctx.lineWidth = Math.max(1, cell * 0.05);
  for (let y = 0; y < m.height; y++)
    for (let x = 0; x < m.width; x++) {
      if (tileAt(m, x, y) !== T.rock) continue;
      let near = false;
      for (let dy = -1; dy <= 1 && !near; dy++)
        for (let dx = -1; dx <= 1 && !near; dx++)
          if (!solid(tileAt(m, x + dx, y + dy))) near = true;
      if (!near) continue;
      const px = x * cell;
      const py = y * cell;
      const dir = rng() < 0.5 ? 1 : -1;
      for (let k = 0; k < 3; k++) {
        const o = (k + 0.5) / 3;
        ctx.beginPath();
        ctx.moveTo(px + cell * o - (dir * cell) / 4, py + cell * 0.15);
        ctx.lineTo(px + cell * o + (dir * cell) / 4, py + cell * 0.85);
        ctx.stroke();
      }
    }

  // Walls: inked edges between solid and open cells, slightly wobbly.
  ctx.strokeStyle = C.ink;
  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(2, cell * 0.16);
  for (let y = 0; y < m.height; y++)
    for (let x = 0; x < m.width; x++) {
      const t = tileAt(m, x, y);
      if (solid(t) || t === T.tree) continue;
      const px = x * cell;
      const py = y * cell;
      const edges: [number, number, number, number, number, number][] = [
        [0, -1, px, py, px + cell, py],
        [0, 1, px, py + cell, px + cell, py + cell],
        [-1, 0, px, py, px, py + cell],
        [1, 0, px + cell, py, px + cell, py + cell],
      ];
      for (const [dx, dy, x0, y0, x1, y1] of edges) {
        if (!solid(tileAt(m, x + dx, y + dy))) continue;
        ctx.beginPath();
        ctx.moveTo(x0 + wob(), y0 + wob());
        ctx.lineTo(x1 + wob(), y1 + wob());
        ctx.stroke();
      }
    }

  // Doors.
  for (let y = 0; y < m.height; y++)
    for (let x = 0; x < m.width; x++) {
      if (tileAt(m, x, y) !== T.door) continue;
      const horizontalWall = solid(tileAt(m, x - 1, y)) && solid(tileAt(m, x + 1, y));
      ctx.fillStyle = "#6b3f1f";
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = Math.max(1, cell * 0.06);
      const w = horizontalWall ? cell * 0.8 : cell * 0.3;
      const h = horizontalWall ? cell * 0.3 : cell * 0.8;
      ctx.fillRect(x * cell + (cell - w) / 2, y * cell + (cell - h) / 2, w, h);
      ctx.strokeRect(x * cell + (cell - w) / 2, y * cell + (cell - h) / 2, w, h);
    }

  // Trees.
  for (let y = 0; y < m.height; y++)
    for (let x = 0; x < m.width; x++) {
      if (tileAt(m, x, y) !== T.tree) continue;
      const cx = x * cell + cell / 2 + wob();
      const cy = y * cell + cell / 2 + wob();
      ctx.fillStyle = C.tree;
      ctx.strokeStyle = "#1f2f19";
      ctx.lineWidth = Math.max(1, cell * 0.06);
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.arc(
          cx + (rng() - 0.5) * cell * 0.35,
          cy + (rng() - 0.5) * cell * 0.35,
          cell * (0.28 + rng() * 0.12),
          0,
          Math.PI * 2,
        );
        ctx.fill();
        ctx.stroke();
      }
    }

  for (const f of m.features) drawFeature(ctx, f, cell);
  ctx.restore();
}

function drawFeature(ctx: CanvasRenderingContext2D, f: Feature, cell: number) {
  const cx = f.x * cell + cell / 2;
  const cy = f.y * cell + cell / 2;
  ctx.save();
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = Math.max(1, cell * 0.07);
  ctx.fillStyle = "#b9a17a";
  ctx.beginPath();
  switch (f.type) {
    case "pillar":
    case "statue":
      ctx.arc(cx, cy, cell * (f.type === "pillar" ? 0.34 : 0.26), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (f.type === "statue") {
        ctx.beginPath();
        ctx.arc(cx, cy - cell * 0.05, cell * 0.1, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    case "altar":
      ctx.fillStyle = "#8c1c13";
      ctx.rect(cx - cell * 0.45, cy - cell * 0.3, cell * 0.9, cell * 0.6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#f0cf7a";
      ctx.beginPath();
      ctx.arc(cx, cy, cell * 0.1, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "chest":
      ctx.fillStyle = "#7a4a22";
      ctx.rect(cx - cell * 0.32, cy - cell * 0.22, cell * 0.64, cell * 0.44);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - cell * 0.32, cy - cell * 0.04);
      ctx.lineTo(cx + cell * 0.32, cy - cell * 0.04);
      ctx.stroke();
      break;
    case "well":
      ctx.fillStyle = "rgba(30,62,92,0.8)";
      ctx.arc(cx, cy, cell * 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = Math.max(2, cell * 0.14);
      ctx.strokeStyle = "#6d6253";
      ctx.stroke();
      break;
    case "campfire":
      ctx.fillStyle = "#f0a030";
      ctx.arc(cx, cy, cell * 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#4a2a12";
      ctx.stroke();
      break;
    case "barrel":
      ctx.fillStyle = "#8a5a2b";
      ctx.arc(cx, cy, cell * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    case "table":
    case "bed":
    case "bookshelf":
    case "crates": {
      const [w, h, fill] =
        f.type === "table"
          ? [0.9, 0.5, "#7a5230"]
          : f.type === "bed"
            ? [0.55, 0.85, "#6b3a3a"]
            : f.type === "bookshelf"
              ? [0.9, 0.3, "#5a3b1e"]
              : [0.6, 0.6, "#9a7444"];
      ctx.fillStyle = fill;
      ctx.rect(cx - (cell * w) / 2, cy - (cell * h) / 2, cell * w, cell * h);
      ctx.fill();
      ctx.stroke();
      if (f.type === "crates") {
        ctx.beginPath();
        ctx.moveTo(cx - cell * 0.3, cy - cell * 0.3);
        ctx.lineTo(cx + cell * 0.3, cy + cell * 0.3);
        ctx.stroke();
      }
      break;
    }
    case "throne":
      ctx.fillStyle = "#c9a227";
      ctx.moveTo(cx - cell * 0.32, cy + cell * 0.32);
      ctx.lineTo(cx - cell * 0.32, cy - cell * 0.4);
      ctx.lineTo(cx + cell * 0.32, cy - cell * 0.4);
      ctx.lineTo(cx + cell * 0.32, cy + cell * 0.32);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
  }
  ctx.restore();
}

/** Warm light pools and the fog of war, drawn over the board each frame. */
export function drawLightAndFog(
  ctx: CanvasRenderingContext2D,
  m: GameMap,
  cell: number,
  visible: Set<string>,
  explored: Set<string>,
  /** What the unknown looks like. */
  dark = "#0e0805",
) {
  ctx.save();
  for (const l of m.lights) {
    const g = ctx.createRadialGradient(
      (l.x + 0.5) * cell,
      (l.y + 0.5) * cell,
      0,
      (l.x + 0.5) * cell,
      (l.y + 0.5) * cell,
      l.radius * cell,
    );
    g.addColorStop(0, "rgba(255,190,90,0.22)");
    g.addColorStop(1, "rgba(255,190,90,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, m.width * cell, m.height * cell);
  }
  // Fog is painted one pixel per cell, then scaled up with smoothing, which
  // gives the soft, smoky edge of a torch's reach for free.
  const small = document.createElement("canvas");
  small.width = m.width + 2;
  small.height = m.height + 2;
  const sc = small.getContext("2d")!;
  sc.fillStyle = dark;
  sc.fillRect(0, 0, small.width, small.height);
  const img = sc.getImageData(0, 0, small.width, small.height);
  for (let y = 0; y < m.height; y++)
    for (let x = 0; x < m.width; x++) {
      const k = `${x},${y}`;
      const a = visible.has(k) ? 0 : explored.has(k) ? 140 : 255;
      img.data[((y + 1) * small.width + (x + 1)) * 4 + 3] = a;
    }
  sc.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(small, -cell, -cell, small.width * cell, small.height * cell);
  ctx.restore();
}
