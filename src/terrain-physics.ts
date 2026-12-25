import * as C from "cannon-es";
import { terrainGrid } from "./world-terrain";
export function attachTerrain(body: C.Body, o: any) {
  const c = o.terrain,
    half = c.size / 2,
    orientation = new C.Quaternion();
  orientation.setFromEuler(-Math.PI / 2, 0, 0);
  body.addShape(
    new C.Heightfield(terrainGrid(c), { elementSize: 1 }),
    new C.Vec3(-half, 0, half),
    orientation,
  );
}
