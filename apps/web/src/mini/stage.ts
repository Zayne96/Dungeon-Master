import { software } from "./software";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { findPath, type GameMap, type Pt } from "@dnd/mapgen";
import { miniature, type Figure } from "./figures";
import { terrain } from "./terrain";
import { disposeGroup, Sculpt } from "./sculpt";

export type Piece = Pt & Figure & { id: string; name: string; down?: boolean };
export type World = {
  map?: GameMap;
  visible: Set<string>;
  explored: Set<string>;
  pieces: Piece[];
  active?: string;
  cut: boolean;
  fit?: boolean;
  showcase?: boolean;
};
export type Pick = { point: Pt; id?: string };
export function stage(
  canvas: HTMLCanvasElement,
  initial: World,
  onPick: (hit: Pick, click: boolean) => Pt[] | null,
) {
  const gl = canvas.getContext("webgl2", {
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
  });
  const gpu = gl
    ? new T.WebGLRenderer({ canvas, context: gl, antialias: true, alpha: true })
    : null;
  if (gpu) {
    gpu.setPixelRatio(Math.min(1.75, window.devicePixelRatio || 1));
    gpu.shadowMap.enabled = true;
    gpu.shadowMap.type = T.PCFShadowMap;
    gpu.toneMapping = T.ACESFilmicToneMapping;
  }
  const renderer = gpu ?? software(canvas);
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-6, 6, 5, -5, 0.1, 150);
  const orbit = new OrbitControls(camera, canvas);
  orbit.minPolarAngle = 0.09;
  orbit.maxPolarAngle = 1.42;
  orbit.minZoom = 0.14;
  orbit.maxZoom = 3.8;
  orbit.screenSpacePanning = false;
  orbit.enablePan = !!initial.map;
  orbit.zoomToCursor = !!initial.map;
  const sun = new T.DirectionalLight(0xffdfb2, 2.15);
  sun.shadow.mapSize.set(1536, 1536);
  sun.castShadow = true;
  sun.shadow.bias = -0.00042;
  sun.shadow.normalBias = 0.012;
  const rim = new T.DirectionalLight(0xa4d9ff, 2.15);
  rim.position.set(-3, 5, -6);
  scene.add(sun, sun.target, rim, new T.HemisphereLight(0xe3f1ff, 0x6a5360, 1.63));
  const ray = new T.Raycaster(),
    plane = new T.Plane(new T.Vector3(0, 1, 0), 0);
  let world = initial,
    width = 0,
    height = 0,
    frame = 0,
    live = true,
    manual = false;
  let set: T.Group | undefined, route: T.Group | undefined, ring: T.Group | undefined;
  const lights: T.PointLight[] = [];
  const models = new Map<
    string,
    { model: T.Group; target: T.Vector3; signature: string; path: T.Vector3[] }
  >();
  function focus() {
    const group = world.pieces.filter((p) => !p.enemy && !p.npc);
    const p = group.find((p) => p.id === world.active) ??
      group[0] ??
      world.map?.start[0] ?? { x: 0, y: 0 };
    return new T.Vector3(p.x, world.map?.kind === "dungeon" ? 0 : 0.3, p.y);
  }
  function draw() {
    frame = 0;
    if (!live || width === 0 || height === 0) return;
    let moving = false;
    for (const { model, target, path } of models.values()) {
      const next = path[0] ?? target;
      if (model.position.distanceToSquared(next) > 0.004) {
        model.position.lerp(next, 0.35);
        moving = true;
      } else {
        model.position.copy(next);
        if (path.length) {
          path.shift();
          moving = true;
        }
      }
    }
    renderer.render(scene, camera);
    if (moving) dirty();
  }
  function dirty() {
    if (!frame && live) frame = requestAnimationFrame(draw);
  }
  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    const ratio = width / height;
    const span = world.map
      ? Math.max(7, Math.min(12, 7.6 / ratio))
      : world.showcase
        ? Math.max(3.8, 5.65 / ratio)
        : Math.max(2.46, 1.98 / ratio);
    camera.left = -span * ratio * 0.5;
    camera.right = -camera.left;
    camera.top = span * 0.5;
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    dirty();
  }
  function reset() {
    manual = false;
    const center = focus();
    const indoors = world.map?.kind === "dungeon" || world.map?.kind === "cave";
    sun.intensity = indoors ? 1.17 : 2.15;
    rim.intensity = indoors ? 1.28 : 2.15;
    if (gpu) gpu.toneMappingExposure = indoors ? 1.13 : 1.23;
    if (!world.map) center.set(0, 0.91, 0);
    else if (world.map.kind === "dungeon") center.z -= 1.5;
    else center.x += 1.36;
    const battle = world.pieces.some((p) => p.enemy);
    const focusPieces = world.pieces.filter((p) => !p.npc);
    if (battle) {
      const xs = focusPieces.map((p) => p.x),
        zs = focusPieces.map((p) => p.y);
      center.set(
        (Math.max(...xs) + Math.min(...xs)) / 2,
        0.7,
        (Math.max(...zs) + Math.min(...zs)) / 2,
      );
    }
    orbit.target.copy(center);
    camera.position
      .copy(center)
      .add(world.map ? new T.Vector3(5, 11, 13) : new T.Vector3(2, 2.8, 10));
    const extent = world.map ? 14 : 4;
    sun.target.position.copy(center);
    sun.position.copy(center).add(new T.Vector3(-6, 10, 5));
    Object.assign(sun.shadow.camera, {
      left: -extent,
      right: extent,
      top: extent,
      bottom: -extent,
      near: 0.1,
      far: 43,
    });
    sun.shadow.camera.updateProjectionMatrix();
    camera.zoom = world.fit ? 0.79 : 1;
    if ((world.fit || battle) && focusPieces.length > 1) {
      camera.lookAt(center);
      const inv = camera.quaternion.clone().invert();
      for (const p of focusPieces) {
        const projected = new T.Vector3(p.x, 0.85, p.y).sub(center).applyQuaternion(inv);
        camera.zoom = Math.min(
          camera.zoom,
          camera.right / (Math.abs(projected.x) + 1.18),
          camera.top / (Math.abs(projected.y) + 1.5),
        );
      }
      camera.zoom = Math.max(0.14, camera.zoom);
    }
    camera.updateProjectionMatrix();
    orbit.update();
    dirty();
  }
  function update(w: World) {
    const movedTo = w.map !== world.map;
    const refresh =
      !set ||
      movedTo ||
      w.cut !== world.cut ||
      w.visible.size !== world.visible.size ||
      w.explored.size !== world.explored.size ||
      w.pieces.some(
        (p, i) =>
          p.id !== world.pieces[i]?.id || p.x !== world.pieces[i]?.x || p.y !== world.pieces[i]?.y,
      ) ||
      world.pieces.length !== w.pieces.length;
    if (refresh || w.active !== world.active) clear();
    world = w;
    if (refresh) {
      if (set) disposeGroup(set);
      for (const l of lights) scene.remove(l);
      lights.length = 0;
      if (w.map) {
        const { mesh, lamps } = terrain(
          w.map,
          w.visible,
          w.explored,
          new Set(w.pieces.map((p) => p.x + "," + p.y)),
          w.cut,
        );
        set = mesh;
        const center = focus(),
          d = (p: T.Vector3Like) => center.distanceToSquared(p);
        for (const p of lamps.sort((a, b) => d(a) - d(b)).slice(0, 5)) {
          const light = new T.PointLight(0xff8b35, 9, 5.8, 1.68);
          light.position.set(p.x, p.y, p.z);
          lights.push(light);
          scene.add(light);
        }
      } else {
        const b = new Sculpt();
        if (w.showcase)
          for (const p of w.pieces) {
            const h = p.id === "lead" ? 0.82 : 0.49;
            b.at(p.x, -h / 2, p.y);
            b.add("pipe", "#354352", 0, 0, 0, 1.75, h, 1.75);
            b.add("pipe", "#b48a53", 0, h / 2 - 0.07, 0, 1.79, 0.032, 1.79);
            b.add("pipe", "#141f29", 0, h / 2, 0, 1.73, 0.03, 1.73);
          }
        set = b.finish();
      }
      scene.add(set);
    }
    if (ring) disposeGroup(ring);

    for (const [id, entry] of models)
      if (!w.pieces.some((p) => p.id === id)) {
        disposeGroup(entry.model);
        models.delete(id);
      }
    for (const p of w.pieces) {
      const { x, y, id, ...look } = p;
      const signature = JSON.stringify(look);
      let entry = models.get(id);
      const at = new T.Vector3(x, 0.04, y);
      if (entry?.signature !== signature) {
        if (entry) disposeGroup(entry.model);
        const model = miniature(p);
        model.rotation.y = p.enemy ? 2.78 : w.showcase ? -0.34 * x : 0.12;
        if (p.down) {
          model.rotation.x = -Math.PI * 0.5;
          model.scale.setScalar(0.49);
          at.y = 0.23;
        } else if (w.showcase) model.scale.setScalar(id === "lead" ? 1.26 : 1.08);
        model.position.copy(at);
        scene.add(model);
        entry = { model, signature, target: at, path: [] };
        models.set(id, entry);
      } else {
        if (p.down) at.y = 0.23;
        if (
          movedTo ||
          matchMedia("(prefers-reduced-motion: reduce)").matches ||
          document.body.classList.contains("reduce-motion")
        ) {
          entry.model.position.copy(at);
          entry.path = [];
        } else if (w.map && !at.equals(entry.target)) {
          const from = { x: entry.target.x, y: entry.target.z };
          const path = findPath(
            w.map,
            from,
            p,
            (q) =>
              !w.explored.has(q.x + "," + q.y) ||
              w.pieces.some((r) => r.id !== p.id && q.x === r.x && q.y === r.y),
          );
          entry.path = path?.slice(1, -1).map((q) => new T.Vector3(q.x, at.y, q.y)) ?? [];
        }
        entry.target.copy(at);
      }
      if (w.map && id === w.active) {
        const b = new Sculpt();
        b.add("rim", "#ffd578", x, 0.106, y, 1.092, 1.092, 1.092, Math.PI / 2, 0, 0, "shine");
        ring = b.finish();
        scene.add(ring);
      }
    }
    if (movedTo || (!manual && refresh)) reset();
    dirty();
  }
  function zoom(factor: number) {
    manual = true;
    camera.zoom = T.MathUtils.clamp(camera.zoom * factor, 0.22, 3.8);
    camera.updateProjectionMatrix();
    dirty();
  }
  function rotate() {
    manual = true;
    camera.position
      .sub(orbit.target)
      .applyAxisAngle(new T.Vector3(0, 1, 0), Math.PI / 4)
      .add(orbit.target);
    orbit.update();
    dirty();
  }
  function clear() {
    if (route) {
      disposeGroup(route);
      route = undefined;
      dirty();
    }
  }
  const pressed = new Set<number>();
  let down: V2 | undefined;
  type V2 = { x: number; y: number };
  function press(e: PointerEvent) {
    pressed.add(e.pointerId);
    down = pressed.size === 1 && e.button === 0 ? { x: e.clientX, y: e.clientY } : undefined;
  }
  function pick(e: PointerEvent, click: boolean) {
    if (!world.map || !width) return;
    const rect = canvas.getBoundingClientRect();
    const mouse = new T.Vector2(
      ((e.clientX - rect.left) / width) * 2 - 1,
      1 - ((e.clientY - rect.top) / height) * 2,
    );
    ray.setFromCamera(mouse, camera);
    const ground = ray.ray.intersectPlane(plane, new T.Vector3());
    if (!ground) return;
    let id: string | undefined,
      nearest = Infinity;
    for (const [key, obj] of models) {
      const hit = ray.ray.intersectSphere(
        new T.Sphere(obj.model.position.clone().add(new T.Vector3(0, 0.88, 0)), 0.422),
        new T.Vector3(),
      );
      if (hit && hit.distanceTo(camera.position) < nearest) {
        id = key;
        nearest = hit.distanceTo(camera.position);
      }
    }
    const point = { x: Math.round(ground.x), y: Math.round(ground.z) };
    const piece = world.pieces.find((p) => p.x === point.x && p.y === point.y);
    const path = onPick({ point, id: id ?? piece?.id }, click);
    clear();
    if (path && !click) {
      const b = new Sculpt();
      for (const p of path.slice(1))
        b.add("pipe", "#ffe6a2", p.x, 0.113, p.y, 0.152, 0.025, 0.152, 0, 0, 0, "shine");
      b.add(
        "rim",
        "#ffca6c",
        point.x,
        0.081,
        point.y,
        0.868,
        0.868,
        0.868,
        Math.PI / 2,
        0,
        0,
        "shine",
      );
      route = b.finish();
      scene.add(route);
      dirty();
    }
  }
  function move(e: PointerEvent) {
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) {
      down = undefined;
      manual = true;
      clear();
    }
    if (pressed.size && e.buttons) manual = true;
    if (pressed.size === 0) pick(e, false);
  }
  function release(e: PointerEvent) {
    pressed.delete(e.pointerId);
    if (down && e.type === "pointerup") pick(e, true);
    down = undefined;
  }
  function interacted() {
    manual = true;
  }
  orbit.addEventListener("change", dirty);
  canvas.addEventListener("pointerdown", press);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("pointerleave", clear);
  canvas.addEventListener("wheel", interacted);
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  update(initial);
  reset();
  return {
    update,
    zoom,
    reset,
    rotate,
    dispose() {
      live = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
      orbit.dispose();
      canvas.removeEventListener("pointerdown", press);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", release);
      canvas.removeEventListener("pointercancel", release);
      canvas.removeEventListener("pointerleave", clear);
      canvas.removeEventListener("wheel", interacted);
      disposeGroup(scene);
      sun.shadow.dispose();
      renderer.dispose();
    },
  };
}
