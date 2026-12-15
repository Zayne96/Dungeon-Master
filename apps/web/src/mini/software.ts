import * as T from "three";

// A small orthographic depth buffer for browsers without WebGL. It consumes the
// same instanced meshes and camera as the GPU renderer. No separate game state.
export function software(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Canvas unavailable");
  let width = 0,
    height = 0;
  let frame: ImageData;
  let depth: Float32Array;
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3(),
    e1 = new T.Vector3(),
    e2 = new T.Vector3();
  const normal = new T.Vector3(),
    key = new T.Vector3(-0.48, 0.81, 0.34).normalize();
  const screen = new T.Matrix4(),
    projection = new T.Matrix4(),
    model = new T.Matrix4();
  const color = new T.Color(),
    tint = new T.Color(),
    center = new T.Vector3();
  const positions: T.Vector3[] = [],
    pixels: T.Vector3[] = [];
  const lampPos = new T.Vector3();
  function triangle(i: number, j: number, k: number, warmth: number, unlit: boolean) {
    a.copy(pixels[i]!);
    b.copy(pixels[j]!);
    c.copy(pixels[k]!);
    const bx = b.x - a.x,
      by = b.y - a.y,
      cx = c.x - a.x,
      cy = c.y - a.y;
    const det = bx * cy - by * cx;
    if (det >= -0.00001) return;
    const x0 = Math.max(0, Math.ceil(Math.min(a.x, b.x, c.x))),
      x1 = Math.min(width - 1, Math.floor(Math.max(a.x, b.x, c.x)));
    const y0 = Math.max(0, Math.ceil(Math.min(a.y, b.y, c.y))),
      y1 = Math.min(height - 1, Math.floor(Math.max(a.y, b.y, c.y)));
    if (x1 < x0 || y1 < y0) return;
    normal
      .crossVectors(
        e1.subVectors(positions[j]!, positions[i]!),
        e2.subVectors(positions[k]!, positions[i]!),
      )
      .normalize();
    const sun = Math.max(0, normal.dot(key)),
      sky = Math.max(0, normal.y);
    const light = unlit ? 1.25 : 0.43 + sky * 0.28 + 0.49 * sun;
    tint
      .setRGB(
        color.r * (light + warmth),
        color.g * (light + warmth * 0.38),
        color.b * (light + 0.09),
      )
      .convertLinearToSRGB();
    const red = tint.r * 255,
      green = tint.g * 255,
      blue = tint.b * 255;
    const du = cy / det,
      dv = -by / det,
      dz1 = b.z - a.z,
      dz2 = c.z - a.z;
    const data = frame.data;
    for (let y = y0; y <= y1; y++) {
      let u = (x0 - a.x) * du - ((y - a.y) * cx) / det,
        v = (x0 - a.x) * dv + ((y - a.y) * bx) / det;
      for (let x = x0, n = y * width + x0; x <= x1; x++, n++, u += du, v += dv) {
        if (u < -0.00001 || v < -0.00001 || u + v > 1.00001) continue;
        const z = a.z + dz1 * u + dz2 * v;
        if (z >= depth[n]!) continue;
        depth[n] = z;
        const t = n * 4;
        data[t] = red;
        data[t + 1] = green;
        data[t + 2] = blue;
        data[t + 3] = 255;
      }
    }
  }
  return {
    setSize(w: number, h: number) {
      const scale = Math.min(1.5, Math.sqrt(1350000 / (w * h)));
      width = canvas.width = Math.max(1, Math.round(w * scale));
      height = canvas.height = Math.max(1, Math.round(h * scale));
      depth = new Float32Array(width * height);
      frame = ctx.createImageData(width, height);
      screen.makeScale(width / 2, -height / 2, 1).setPosition((width - 1) / 2, (height - 1) / 2, 0);
    },
    render(scene: T.Scene, camera: T.OrthographicCamera) {
      scene.updateMatrixWorld();
      camera.updateMatrixWorld();
      projection
        .multiplyMatrices(screen, camera.projectionMatrix)
        .multiply(camera.matrixWorldInverse);
      depth.fill(Infinity);
      frame.data.fill(0);
      const lamps = scene.children.filter((n): n is T.PointLight => n instanceof T.PointLight);
      const unit = (height * camera.zoom) / (camera.top - camera.bottom);
      scene.traverse((mesh) => {
        if (!(mesh instanceof T.InstancedMesh)) return;
        const shape = mesh.geometry;
        const pos = shape.getAttribute("position"),
          indices = shape.getIndex();
        const count = indices?.count ?? pos.count;
        if (!shape.boundingSphere) shape.computeBoundingSphere();
        for (let instance = 0; instance < mesh.count; instance++) {
          mesh.getMatrixAt(instance, model);
          model.premultiply(mesh.matrixWorld);
          center.setFromMatrixPosition(model);
          lampPos.copy(center);
          center.applyMatrix4(projection);
          const radius =
            (shape.boundingSphere!.radius + shape.boundingSphere!.center.length()) *
            model.getMaxScaleOnAxis() *
            unit;
          if (
            center.x + radius < 0 ||
            center.x - radius > width ||
            center.y + radius < 0 ||
            center.y - radius > height ||
            radius < 0.46
          )
            continue;
          mesh.getColorAt(instance, color);
          let warmth = 0;
          for (const lamp of lamps) warmth += 1.06 / (1 + lampPos.distanceToSquared(lamp.position));
          for (let n = 0; n < pos.count; n++) {
            const p = (positions[n] ??= new T.Vector3())
              .fromBufferAttribute(pos, n)
              .applyMatrix4(model);
            (pixels[n] ??= new T.Vector3()).copy(p).applyMatrix4(projection);
          }
          const unlit = mesh.material instanceof T.MeshBasicMaterial;
          for (let n = 0; n < count; n += 3) {
            if (indices)
              triangle(indices.getX(n), indices.getX(n + 1), indices.getX(n + 2), warmth, unlit);
            else triangle(n, n + 1, n + 2, warmth, unlit);
          }
        }
      });
      ctx.putImageData(frame, 0, 0);
    },
    dispose() {
      depth = new Float32Array(0);
      positions.length = 0;
      pixels.length = 0;
    },
  };
}
