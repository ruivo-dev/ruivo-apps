// Shared procedural geometry for the art-direction preview.
// Pure functions of THREE so no module state is shared with the game.

export function buildGeometries(THREE) {
  "use strict";

  function clamp(v, a, b) {
    return v < a ? a : (v > b ? b : v);
  }

  // Extruded leaf-shaped wing (closed solid so inverted-hull ink works cleanly).
  const wing = (() => {
    const s = new THREE.Shape();
    s.moveTo(0.12, -0.34);
    s.bezierCurveTo(0.75, -0.62, 1.55, -0.4, 1.95, 0.24);
    s.bezierCurveTo(1.55, 0.16, 1.05, 0.44, 0.82, 0.72);
    s.bezierCurveTo(0.6, 0.56, 0.38, 0.32, 0.12, 0.2);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, {
      depth: 0.06,
      bevelEnabled: false,
      curveSegments: 8,
    });
    g.rotateX(-Math.PI / 2);
    g.translate(0, -0.03, 0);
    g.computeVertexNormals();
    return g;
  })();

  // Ribbed seed-pod hull, nose pointing -Z (same profile as the game skiff).
  const hull = (() => {
    const pts = [
      new THREE.Vector2(0.0, -1.24),
      new THREE.Vector2(0.2, -1.16),
      new THREE.Vector2(0.36, -0.9),
      new THREE.Vector2(0.52, -0.42),
      new THREE.Vector2(0.56, 0.12),
      new THREE.Vector2(0.42, 0.68),
      new THREE.Vector2(0.2, 1.05),
      new THREE.Vector2(0.0, 1.18),
    ];
    const g = new THREE.LatheGeometry(pts, 22);
    g.rotateX(-Math.PI / 2);
    g.computeVertexNormals();
    return g;
  })();

  const dome = new THREE.SphereGeometry(0.25, 16, 12);

  const tendril = (sign) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sign * 0.16, 0.0, 0.95),
      new THREE.Vector3(sign * 0.26, 0.1, 1.3),
      new THREE.Vector3(sign * 0.42, 0.24, 1.62),
      new THREE.Vector3(sign * 0.5, 0.16, 1.95),
    ]);
    return new THREE.TubeGeometry(curve, 12, 0.045, 5, false);
  };

  const beetleBody = new THREE.SphereGeometry(0.5, 20, 12);
  beetleBody.scale(1.48, 1.04, 2.68);
  beetleBody.computeVertexNormals();

  const beetleHead = new THREE.SphereGeometry(0.25, 14, 10);
  beetleHead.computeVertexNormals();

  const antenna = (sign) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sign * 0.16, 0.12, -1.35),
      new THREE.Vector3(sign * 0.3, 0.42, -1.66),
      new THREE.Vector3(sign * 0.52, 0.62, -1.86),
      new THREE.Vector3(sign * 0.66, 0.52, -2.06),
    ]);
    return new THREE.TubeGeometry(curve, 12, 0.04, 5, false);
  };

  const mantaBody = new THREE.SphereGeometry(0.5, 16, 10);
  mantaBody.scale(0.62, 0.3, 1.75);
  mantaBody.computeVertexNormals();

  const mantaTail = (() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0.82),
      new THREE.Vector3(0.1, 0.08, 1.35),
      new THREE.Vector3(-0.07, 0.16, 1.85),
      new THREE.Vector3(0.05, 0.06, 2.3),
    ]);
    return new THREE.TubeGeometry(curve, 12, 0.035, 5, false);
  })();

  // Balloon-jelly bell (lathe, y from -0.16 to 0.62) and a hanging tendril
  // whose origin sits at its top so rotation sways it naturally.
  const jellyBell = (() => {
    const profile = [
      new THREE.Vector2(0.0, 0.62),
      new THREE.Vector2(0.16, 0.58),
      new THREE.Vector2(0.36, 0.38),
      new THREE.Vector2(0.5, 0.1),
      new THREE.Vector2(0.46, -0.06),
      new THREE.Vector2(0.24, -0.16),
    ];
    const g = new THREE.LatheGeometry(profile, 14);
    g.computeVertexNormals();
    return g;
  })();

  const jellyTendril = (() => {
    const g = new THREE.CylinderGeometry(0.024, 0.007, 1.25, 5, 1, true);
    g.translate(0, -0.625, 0);
    g.computeVertexNormals();
    return g;
  })();

  // Giant ribbed fan blade standing in the XY plane, base at y = 0.
  const fanBlade = (() => {
    const s = new THREE.Shape();
    s.moveTo(-0.05, 0);
    s.bezierCurveTo(-0.24, 0.9, -0.26, 1.9, 0, 2.5);
    s.bezierCurveTo(0.26, 1.9, 0.24, 0.9, 0.05, 0);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, {
      depth: 0.07,
      bevelEnabled: false,
      curveSegments: 6,
    });
    g.translate(0, 0, -0.035);
    g.computeVertexNormals();
    return g;
  })();

  // Mushroom stem (base at y = 0) and cap (base near y = 0).
  const stem = (() => {
    const g = new THREE.CylinderGeometry(0.07, 0.16, 1.2, 6, 1, false);
    g.translate(0, 0.6, 0);
    g.computeVertexNormals();
    return g;
  })();

  const cap = (() => {
    const profile = [
      new THREE.Vector2(0.0, 0.34),
      new THREE.Vector2(0.3, 0.3),
      new THREE.Vector2(0.58, 0.12),
      new THREE.Vector2(0.66, 0.0),
      new THREE.Vector2(0.5, -0.06),
      new THREE.Vector2(0.0, -0.03),
    ];
    const g = new THREE.LatheGeometry(profile, 8);
    g.translate(0, 0.06, 0);
    g.computeVertexNormals();
    return g;
  })();

  const tuft = (() => {
    const g = new THREE.ConeGeometry(0.09, 0.4, 5);
    g.translate(0, 0.2, 0);
    g.computeVertexNormals();
    return g;
  })();

  // Floating mossy mound: a closed lathe form with organic angular jitter.
  const slab = (() => {
    const prof = [
      new THREE.Vector2(0.0, 0.42),
      new THREE.Vector2(0.85, 0.4),
      new THREE.Vector2(1.6, 0.34),
      new THREE.Vector2(2.2, 0.2),
      new THREE.Vector2(2.62, -0.05),
      new THREE.Vector2(2.72, -0.32),
      new THREE.Vector2(2.35, -0.58),
      new THREE.Vector2(1.5, -0.74),
      new THREE.Vector2(0.0, -0.82),
    ];
    const g = new THREE.LatheGeometry(prof, 18);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const r = Math.sqrt(x * x + z * z);
      const ang = Math.atan2(z, x);
      const edge = clamp(r / 2.72, 0, 1);
      const k = 1 + (0.09 * Math.sin(ang * 3 + 0.7) + 0.05 * Math.sin(ang * 5 + 2.0)) * edge;
      const lift = Math.sin(ang * 4 + 1.0) * 0.045 * edge;
      pos.setXYZ(i, x * k, y + lift, z * k * 0.92);
    }
    g.computeVertexNormals();
    return g;
  })();

  // Approximate local top height of the slab at a horizontal radius.
  function slabTop(r) {
    const pts = [[0, 0.42], [0.85, 0.4], [1.6, 0.34], [2.2, 0.2], [2.62, -0.05]];
    for (let i = 0; i < pts.length - 1; i++) {
      if (r <= pts[i + 1][0]) {
        const t = (r - pts[i][0]) / (pts[i + 1][0] - pts[i][0]);
        return pts[i][1] + (pts[i + 1][1] - pts[i][1]) * clamp(t, 0, 1);
      }
    }
    return -0.05;
  }

  return {
    wing,
    hull,
    dome,
    tendrilR: tendril(1),
    tendrilL: tendril(-1),
    beetleBody,
    beetleHead,
    antennaR: antenna(1),
    antennaL: antenna(-1),
    mantaBody,
    mantaTail,
    jellyBell,
    jellyTendril,
    fanBlade,
    stem,
    cap,
    tuft,
    slab,
    slabTop,
  };
}
