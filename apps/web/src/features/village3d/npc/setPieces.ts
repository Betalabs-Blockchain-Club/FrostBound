import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshLambertMaterial,
  RingGeometry,
  SphereGeometry,
  type BufferGeometry,
} from "three";
import {
  SNOWBALL_FIGHT,
  SNOWMAN_PERIOD,
  SNOWMAN_SITE,
  THROW_PERIOD,
} from "./activities.js";

/** What activities leave on the ground, hang on the tree or throw. */
export function createSetPieces() {
  const group = new Group();
  const add = (
    geometry: BufferGeometry,
    color: string,
    x: number,
    y: number,
    z: number,
    parent: Group = group,
  ) => {
    const mesh = new Mesh(
      geometry,
      new MeshLambertMaterial({ color, flatShading: true }),
    );
    mesh.position.set(x, y, z);
    mesh.raycast = () => {};
    parent.add(mesh);
    return mesh;
  };

  // Serving tables and goods for the two stalls, always there.
  for (const [x, z] of [
    [-32.6, -5.5],
    [31.7, 19.6],
  ] as const) {
    add(new BoxGeometry(0.6, 0.12, 2), "#8a5a3b", x, 0.82, z);
    add(new BoxGeometry(0.5, 0.76, 1.8), "#a2714c", x, 0.38, z);
    for (const side of [-0.6, 0, 0.6])
      add(
        new BoxGeometry(0.22, 0.2, 0.22),
        side ? "#b8323a" : "#2f6b4f",
        x,
        0.98,
        z + side,
      );
  }
  // A wood pile by the cottages, and feed for the reindeer.
  for (let i = 0; i < 6; i++)
    add(
      new CylinderGeometry(0.11, 0.11, 0.8, 7).rotateX(Math.PI / 2),
      "#8a5a3b",
      26.4 + (i % 3) * 0.24 + (i > 2 ? 0.12 : 0),
      0.12 + (i > 2 ? 0.2 : 0),
      35.3,
    );
  for (let i = 0; i < 3; i++)
    add(new BoxGeometry(0.5, 0.3, 0.8), "#d9b54a", -34.9, 0.15, 7 + i * 2);

  const ornaments = Array.from({ length: 9 }, (_, i) => {
    const angle = 3.25 + (i % 3) * 1.35 + Math.floor(i / 3) * 0.25;
    const height = 2 + Math.floor(i / 3) * 0.9;
    const radius = 2.7 - Math.floor(i / 3) * 0.55;
    return add(
      new SphereGeometry(0.2, 8, 6),
      i % 2 ? "#f4c542" : "#d8343f",
      Math.cos(angle) * radius,
      height,
      Math.sin(angle) * radius,
    );
  });

  const snowman = new Group();
  snowman.position.set(SNOWMAN_SITE[0], 0, SNOWMAN_SITE[1]);
  group.add(snowman);
  const base = add(
    new SphereGeometry(0.6, 10, 8),
    "#eef4fb",
    0,
    0.5,
    0,
    snowman,
  );
  const middle = add(
    new SphereGeometry(0.42, 10, 8),
    "#eef4fb",
    0,
    1.3,
    0,
    snowman,
  );
  const head = add(
    new SphereGeometry(0.28, 10, 8),
    "#eef4fb",
    0,
    1.9,
    0,
    snowman,
  );
  add(
    new CylinderGeometry(0, 0.06, 0.3, 6).rotateX(Math.PI / 2),
    "#f08a2c",
    0,
    0,
    0.34,
    head as unknown as Group,
  );

  const angels = [0, 1, 2].map((i) =>
    add(
      new RingGeometry(0.35, 0.95, 16, 1, -0.6, Math.PI + 1.2).rotateX(
        -Math.PI / 2,
      ),
      "#c7d8ef",
      -10 - i * 2.2,
      0.05,
      18.4,
    ),
  );
  const balls = SNOWBALL_FIGHT.map(() =>
    add(new SphereGeometry(0.13, 8, 6), "#f5f9ff", 0, 0, 0),
  );
  const flash = add(new SphereGeometry(0.16, 8, 6), "#fffbe0", 0.3, 1.5, 8);

  let decorations = 0;
  let decorating = false;
  let built = 0;

  return {
    group,
    update(
      running: ReadonlyMap<
        string,
        { act: { time: number } | null; members: readonly unknown[] }
      >,
      now: number,
    ) {
      const trimming = running.has("decorate-tree");
      // Baubles appear one by one, and stay until the next decorating.
      if (trimming && !decorating) decorations = 0;
      decorating = trimming;
      if (trimming)
        decorations = Math.floor(running.get("decorate-tree")!.act!.time / 4);
      ornaments.forEach((o, i) => (o.visible = i < decorations));

      const builder = running.get("build-snowman")?.act;
      if (builder) built = builder.time % SNOWMAN_PERIOD;
      const size = Math.min(1, built / 10);
      snowman.visible = built > 0;
      base.scale.setScalar(Math.max(0.1, size));
      middle.visible = built > 10;
      middle.scale.setScalar(Math.min(1, (built - 10) / 8));
      head.visible = built > 22;

      const lying = running.get("snow-angels");
      angels.forEach((angel, i) => {
        if (lying && i < lying.members.length && lying.act!.time > 3)
          angel.visible = true;
        else if (!lying) angel.visible = false;
      });

      const fight = running.get("snowball-fight");
      balls.forEach((ball, i) => {
        ball.visible = false;
        if (!fight || i >= fight.members.length) return;
        const flight =
          (((fight.act!.time + i * 0.7) % THROW_PERIOD) - 1.3) / 0.6;
        const from = SNOWBALL_FIGHT[i]!;
        const to = SNOWBALL_FIGHT[i ^ 1]!;
        if (flight < 0 || flight > 1 || (i ^ 1) >= fight.members.length) return;
        ball.visible = true;
        ball.position.set(
          from[0] + (to[0] - from[0]) * flight,
          1.2 + Math.sin(flight * Math.PI) * 0.9,
          from[1] + (to[1] - from[1]) * flight,
        );
      });
      flash.visible = running.has("family-photo") && now % 4 < 0.12;
    },
  };
}
