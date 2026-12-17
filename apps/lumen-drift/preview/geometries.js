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

  // Lathe a hull profile around +Z (profile y === world z), nose toward -Z.
  function latheZ(pts, segs) {
    const vecs = pts.map(function (p) { return new THREE.Vector2(p[0], p[1]); });
    const g = new THREE.LatheGeometry(vecs, segs);
    g.rotateX(Math.PI / 2);
    g.computeVertexNormals();
    return g;
  }

  // Extrude a flat shape and stand it up as a vertical fin/panel:
  // shape x runs to -Z (forward), thickness along X.
  function uprightPanel(shape, depth, zShift) {
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: depth,
      bevelEnabled: false,
      curveSegments: 6,
    });
    g.translate(0, 0, -depth / 2);
    g.rotateY(Math.PI / 2);
    if (zShift) g.translate(0, 0, zShift);
    g.computeVertexNormals();
    return g;
  }

  // ---------- ship A: Kite-class scout ----------
  const scoutHull = latheZ([
    [0.0, -1.62], [0.065, -1.5], [0.15, -1.28], [0.28, -0.9],
    [0.4, -0.45], [0.46, 0.0], [0.47, 0.35], [0.43, 0.68],
    [0.33, 0.95], [0.18, 1.1], [0.0, 1.16],
  ], 22);

  const scoutNose = latheZ([
    [0.0, -1.66], [0.08, -1.53], [0.175, -1.28], [0.205, -1.16], [0.0, -1.16],
  ], 22);

  // Swept delta wing, root at the fuselage, tip swept back.
  const scoutWing = (() => {
    const s = new THREE.Shape();
    s.moveTo(0.14, 0.78);
    s.lineTo(0.78, 0.34);
    s.lineTo(1.82, -0.22);
    s.lineTo(1.86, -0.52);
    s.lineTo(0.85, -0.46);
    s.lineTo(0.14, -0.74);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, {
      depth: 0.07,
      bevelEnabled: false,
    });
    g.translate(0, 0, -0.035);
    g.rotateX(-Math.PI / 2);
    g.computeVertexNormals();
    return g;
  })();

  const scoutWinglet = (() => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(0.46, 0);
    s.lineTo(0.16, 0.56);
    s.lineTo(0, 0.48);
    s.closePath();
    return uprightPanel(s, 0.06, 0);
  })();

  // Base rear sits at z = 0.95, base front at z = 0.25.
  const scoutFin = (() => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(0.7, 0);
    s.lineTo(0.46, 0.62);
    s.lineTo(0.26, 0.6);
    s.closePath();
    return uprightPanel(s, 0.06, 0.95);
  })();

  const scoutNacelle = latheZ([
    [0.0, -0.5], [0.1, -0.46], [0.17, -0.34], [0.2, -0.12],
    [0.2, 0.3], [0.18, 0.42], [0.0, 0.44],
  ], 16);

  const nozzle = latheZ([
    [0.12, 0.0], [0.135, 0.07], [0.18, 0.2], [0.205, 0.3],
  ], 14);

  // ---------- ship B: Mule-class hauler ----------
  const haulerHull = latheZ([
    [0.0, -0.86], [0.28, -0.82], [0.46, -0.68], [0.54, -0.46],
    [0.56, -0.15], [0.56, 0.35], [0.52, 0.62], [0.42, 0.82],
    [0.22, 0.94], [0.0, 0.98],
  ], 20);

  const haulerCab = (() => {
    const g = new THREE.CylinderGeometry(0.4, 0.44, 0.5, 8, 1);
    g.rotateX(Math.PI / 2);
    g.computeVertexNormals();
    return g;
  })();

  const haulerPod = latheZ([
    [0.0, -0.78], [0.2, -0.72], [0.3, -0.56], [0.31, -0.3],
    [0.31, 0.42], [0.27, 0.62], [0.18, 0.72], [0.0, 0.76],
  ], 16);

  const dome = new THREE.SphereGeometry(0.25, 16, 12);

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

  function latheY(profile, segs) {
    const vecs = profile.map(function (p) { return new THREE.Vector2(p[0], p[1]); });
    const g = new THREE.LatheGeometry(vecs, segs || 10);
    g.computeVertexNormals();
    return g;
  }

  function mergeGeos(list) {
    const parts = list.map(function (g) { return g.index ? g.toNonIndexed() : g; });
    let total = 0;
    for (const g of parts) total += g.attributes.position.count;
    const pos = new Float32Array(total * 3);
    const nrm = new Float32Array(total * 3);
    let off = 0;
    for (const g of parts) {
      pos.set(g.attributes.position.array, off * 3);
      if (g.attributes.normal) nrm.set(g.attributes.normal.array, off * 3);
      off += g.attributes.position.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
    out.computeVertexNormals();
    return out;
  }

  // Mushroom stem: bulbous base, slim waist, flared collar under the cap.
  const stem = latheY([
    [0.0, 0.0], [0.24, 0.0], [0.2, 0.1], [0.12, 0.32],
    [0.08, 0.62], [0.075, 0.9], [0.105, 1.08], [0.15, 1.16], [0.0, 1.16],
  ], 9);

  // Broad domed cap with a rolled rim and hollow underside.
  const cap = latheY([
    [0.0, 0.46], [0.16, 0.44], [0.36, 0.36], [0.55, 0.22],
    [0.67, 0.07], [0.7, -0.01], [0.62, -0.06], [0.44, -0.09],
    [0.2, -0.06], [0.0, -0.02],
  ], 12);

  // Bell-shaped parasol cap for a second species / taller mushrooms.
  const capBell = latheY([
    [0.0, 0.72], [0.18, 0.68], [0.38, 0.52], [0.52, 0.3],
    [0.56, 0.12], [0.58, 0.0], [0.5, -0.06], [0.3, -0.09],
    [0.12, -0.03], [0.0, 0.0],
  ], 12);

  // Flared gill skirt seen from below the cap.
  const gills = latheY([
    [0.66, 0.0], [0.5, -0.05], [0.28, -0.1], [0.0, -0.12],
  ], 12);

  // Raised spot for mushroom caps.
  const spot = (() => {
    const g = new THREE.SphereGeometry(0.1, 7, 5);
    g.scale(1, 0.28, 1);
    g.computeVertexNormals();
    return g;
  })();

  // Broad curving frond for ground rosettes.
  const frond = (() => {
    const sh = new THREE.Shape();
    sh.moveTo(0, 0);
    sh.bezierCurveTo(0.26, 0.16, 0.32, 0.78, 0.04, 1.3);
    sh.bezierCurveTo(-0.26, 0.82, -0.2, 0.22, 0, 0);
    sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.035, bevelEnabled: false, curveSegments: 6 });
    g.translate(0, 0, -0.017);
    g.computeVertexNormals();
    return g;
  })();

  // Cluster of three tapered grass blades.
  const tuft = (() => {
    const blades = [];
    const specs = [[-0.07, 0, 0.42, 0.28, 0.5], [0.06, 0.03, 0.55, -0.2, 1.0], [0.0, -0.06, 0.36, -0.06, 0.42]];
    for (const sp of specs) {
      const g = new THREE.ConeGeometry(0.055, sp[2], 4);
      g.translate(sp[0], sp[2] * 0.5, sp[1]);
      g.rotateZ(sp[3]);
      blades.push(g);
    }
    return mergeGeos(blades);
  })();

  // Deep rocky keel under the floating island, tapering to a jagged point.
  const slabRock = (() => {
    const prof = [
      new THREE.Vector2(0.0, 0.1), new THREE.Vector2(1.9, 0.05),
      new THREE.Vector2(2.15, -0.2), new THREE.Vector2(1.45, -0.62),
      new THREE.Vector2(1.0, -1.05), new THREE.Vector2(0.55, -1.55),
      new THREE.Vector2(0.22, -1.9), new THREE.Vector2(0.0, -2.1),
    ];
    const g = new THREE.LatheGeometry(prof, 13);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const ang = Math.atan2(z, x);
      const k = 1 + 0.16 * Math.sin(ang * 3 + 0.4) + 0.09 * Math.sin(ang * 5 + 1.7);
      pos.setXYZ(i, x * k, y + 0.08 * Math.sin(ang * 4), z * k * 0.9);
    }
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
    dome,
    scoutHull,
    scoutNose,
    scoutWing,
    scoutWinglet,
    scoutFin,
    scoutNacelle,
    nozzle,
    haulerHull,
    haulerCab,
    haulerPod,
    mantaBody,
    mantaTail,
    jellyBell,
    jellyTendril,
    fanBlade,
    stem,
    cap,
    capBell,
    gills,
    spot,
    frond,
    tuft,
    slab,
    slabRock,
    slabTop,
  };
}
