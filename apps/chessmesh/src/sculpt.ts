// Small chessmen use a turned profile and a few broad, identifiable features.
// Share the same projector and depth ordering as the capture stage.
type Vertex = [number, number, number];
type Polygon = (points: Vertex[], paint: string) => void;
type Project = (x: number, y: number, z: number) => Vertex;
const tau = 2 * Math.PI;
export function sculpt(piece: string, point: Project, face: Polygon) {
  const light = piece.toUpperCase() === piece,
    kind = piece.toUpperCase();
  const metal = light ? [246, 211, 151] : [68, 78, 91],
    edge = light ? [126, 68, 25] : [23, 28, 34],
    gem = light ? [186, 41, 13] : [16, 168, 164];
  function paint(rgb: number[], v: number) {
    return 'rgb(' + rgb.map((c) => Math.round(c * v)).join(',') + ')';
  }
  function lathe(profile: number[][], color = metal) {
    for (let j = 1; j < profile.length; j++) {
      const [r = 0, y = 0] = profile[j - 1]!,
        [R = 0, Y = 0] = profile[j]!;
      const ring = (a: number, w: number, h: number) => point(w * Math.cos(a), h, w * Math.sin(a));
      for (let i = 0; i < 24; i++) {
        const a = (tau * i) / 24,
          b = (tau * (i + 1)) / 24;
        const k =
          0.8 +
          0.25 * Math.sin(a - 0.55) +
          0.18 * Math.sign(r - R) +
          0.28 * Math.pow(Math.max(0, Math.sin(a + 0.5)), 16);
        face([ring(a, r, y), ring(b, r, y), ring(b, R, Y), ring(a, R, Y)], paint(color, k));
      }
    }
  }
  function prism(vertices: number[][], z: number, depth: number, color = metal) {
    const outline = (d: number) => vertices.map(([x = 0, y = 0]) => point(x, y, d));
    const near = outline(z),
      far = outline(z - depth);
    face(far, paint(edge, 1));
    for (let i = 0; i < vertices.length; i++) {
      const k = (i + 1) % vertices.length;
      face([near[i]!, near[k]!, far[k]!, far[i]!], paint(color, near[i]![0] > near[k]![0] ? 1.25 : 0.63));
    }
    face(near, paint(color, 1));
  }
  const width = kind === 'P' ? 33 : 44;
  lathe([
    [width, 1],
    [width, 8],
    [width - 5, 12],
    [width - 6, 16],
    [width - 13, 21],
    [0, 21],
  ]);
  lathe(
    [
      [width, 3],
      [width, 7],
    ],
    edge,
  );
  lathe(
    [
      [width - 3, 9],
      [width - 5, 13],
    ],
    gem,
  );
  if (kind === 'N') {
    const horse = [
      [-29, 19],
      [-22, 38],
      [-4, 62],
      [-18, 54],
      [-39, 49],
      [-48, 62],
      [-27, 90],
      [-18, 101],
      [-15, 117],
      [-3, 106],
      [8, 106],
      [29, 91],
      [38, 65],
      [36, 19],
    ];
    if (!light) for (const v of horse) v[0] = -v[0]!;
    prism(horse, 14, 32);
    const sign = light ? 1 : -1;
    prism(
      [
        [-8 * sign, 89],
        [-20 * sign, 89],
        [-17 * sign, 81],
        [-10 * sign, 82],
      ],
      18,
      3,
      edge,
    );
    prism(
      [
        [5 * sign, 103],
        [19 * sign, 85],
        [24 * sign, 52],
        [29 * sign, 72],
        [23 * sign, 93],
      ],
      18,
      2,
      gem,
    );
    return;
  }
  if (kind === 'R') {
    lathe([
      [34, 18],
      [28, 62],
      [33, 67],
      [40, 71],
      [40, 83],
      [0, 84],
    ]);
    lathe(
      [
        [34, 64],
        [36, 69],
      ],
      gem,
    );
    for (const x of [-29, 0, 29])
      prism(
        [
          [x - 10, 81],
          [x - 10, 103],
          [x + 10, 103],
          [x + 10, 81],
        ],
        17,
        33,
      );
    prism(
      [
        [-6, 30],
        [-6, 53],
        [0, 60],
        [6, 53],
        [6, 30],
      ],
      34,
      7,
      edge,
    );
    return;
  }
  const h = kind === 'P' ? 44 : kind === 'B' ? 58 : 64;
  lathe([
    [width - 12, 18],
    [20, 30],
    [13, h - 8],
    [21, h - 5],
    [23, h],
    [0, h],
  ]);
  lathe(
    [
      [22, h - 5],
      [22, h],
    ],
    edge,
  );
  if (kind === 'P') {
    lathe([
      [9, h],
      [19, 54],
      [21, 66],
      [15, 78],
      [0, 83],
    ]);
    lathe(
      [
        [22, 60],
        [22, 67],
      ],
      edge,
    );
    lathe(
      [
        [12, 79],
        [9, 88],
        [0, 91],
      ],
      gem,
    );
  } else if (kind === 'B') {
    lathe([
      [10, 58],
      [24, 73],
      [23, 88],
      [12, 103],
      [0, 114],
    ]);
    prism(
      [
        [-19, 97],
        [-14, 101],
        [9, 78],
        [5, 73],
      ],
      25,
      4,
      edge,
    );
    lathe(
      [
        [4, 110],
        [7, 115],
        [0, 122],
      ],
      gem,
    );
  } else if (kind === 'Q') {
    lathe([
      [14, 63],
      [26, 76],
      [31, 86],
      [0, 87],
    ]);
    for (const i of [-2, -1, 0, 1, 2]) {
      const x = i * 15,
        y = 116 - Math.abs(i) * 3;
      prism(
        [
          [x * 0.66 - 9, 80],
          [x * 1.32, y],
          [x * 0.66 + 9, 80],
        ],
        18,
        25,
      );
    }
    lathe(
      [
        [30, 76],
        [31, 83],
      ],
      gem,
    );
  } else {
    lathe([
      [15, 62],
      [32, 72],
      [32, 84],
      [20, 91],
      [0, 93],
    ]);
    lathe(
      [
        [32, 77],
        [33, 83],
      ],
      gem,
    );
    prism(
      [
        [-7, 88],
        [-7, 126],
        [7, 126],
        [7, 88],
      ],
      8,
      14,
      edge,
    );
    prism(
      [
        [-23, 104],
        [-23, 116],
        [23, 116],
        [23, 104],
      ],
      9,
      14,
      edge,
    );
  }
}
