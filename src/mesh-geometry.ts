// Allocate GPU geometry only in the renderer; headless planning consumes the small recipe.
import {
  BoxGeometry,
  ExtrudeGeometry,
  LatheGeometry,
  Shape,
  SphereGeometry,
  Vector2,
} from "three";
import type { MeshPart } from "./mesh-recipe";

export function buildPartGeometry(p: MeshPart) {
  switch (p.shape) {
    case "box":
      return new BoxGeometry();
    case "sphere":
      return new SphereGeometry(0.5, 16, 12);
    case "lathe": {
      const curve = p.profile.map(([r, y]) => new Vector2(r, y));
      // Close each flat end by extending the meridian to the axis.
      if (curve[0].x > 0) curve.unshift(new Vector2(0, curve[0].y));
      if (curve.at(-1)!.x > 0) curve.push(new Vector2(0, curve.at(-1)!.y));
      return new LatheGeometry(curve, p.segments ?? 12);
    }
    case "extrude": {
      const outline = new Shape();
      p.outline.forEach(([x, y], i) =>
        i ? outline.lineTo(x, y) : outline.moveTo(x, y),
      );
      outline.closePath();
      return new ExtrudeGeometry(outline, {
        depth: p.depth,
        steps: 1,
        bevelEnabled: false,
      }).translate(0, 0, -p.depth / 2);
    }
  }
}
