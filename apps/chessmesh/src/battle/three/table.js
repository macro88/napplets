// World origin at the centre of the 64 stone tops. The four dark strips at
// radius 4.16 are reserved for the projected file and rank letters.
const ivory = ['#f2d4a2', '#eecf99', '#f1d19e', '#f5d8a8'];
const slate = ['#444e60', '#414c5b', '#414e60', '#454d58'];
const gilding = '*#e8af57',
  bronze = '*#ad6534',
  glint = '*#ffdb83';
const oak = '#592d29',
  stain = '#41232a',
  ebony = '#211a24';
const quarter = Math.PI / 2;

export function table(g) {
  // Rebated base. Each tier projects just beyond the one above it.
  function layer(span, top, bottom, material) {
    g.box(0, (top + bottom) / 2, 0, span, top - bottom, span, material);
  }
  layer(8.26, -0.425, -0.478, ebony);
  layer(8.46, -0.393, -0.425, oak);
  layer(8.6, -0.372, -0.393, bronze);
  layer(8.66, -0.325, -0.372, stain);
  layer(8.7, -0.291, -0.325, gilding);
  layer(8.58, -0.117, -0.291, stain);
  layer(8.7, -0.082, -0.117, bronze);
  layer(8.72, -0.064, -0.082, glint);
  layer(8.67, -0.031, -0.064, ebony);

  for (let row = 0; row < 8; row++) {
    for (let file = 0; file < 8; file++) {
      const palette = (row + file) & 1 ? slate : ivory;
      const color = palette[(3 * row + (file >> 1) + row * file) & 3];
      g.tile(file - 3.5, -0.042, row - 3.5, 0.993, 0.084, 0.993, color);
    }
  }

  for (let i = 0; i < 4; i++) {
    g.push(0, 0, 0, 0, quarter * i);
    // Four mitred rail sections. The corner settings cover the seams.
    g.box(0, -0.019, 4.17, 8.02, 0.046, 0.34, oak);
    g.box(0, 0.003, 4.16, 8.01, 0.006, 0.195, '#34212a');
    g.box(0, 0.002, 4.024, 8.03, 0.021, 0.046, gilding);
    g.box(0, 0.005, 4.054, 8.03, 0.012, 0.012, glint);
    g.box(0, 0.002, 4.266, 8.03, 0.014, 0.012, bronze);
    g.box(0, 0.003, 4.308, 8.03, 0.031, 0.052, gilding);
    g.box(0, -0.201, 4.289, 8.02, 0.123, 0.014, oak);
    g.box(0, -0.197, 4.297, 8.02, 0.071, 0.015, ebony);
    g.box(0, -0.201, 4.306, 8.02, 0.012, 0.011, bronze);
    // On the vertical fascia, a chain of lanterns inset into brass bezels.
    for (let n = -3; n <= 3; n++) {
      const size = n === 0 ? 0.135 : 0.092;
      g.box(n, -0.201, 4.312, size, size, 0.022, gilding, 0, 0, quarter / 2);
      g.box(n, -0.201, 4.326, size * 0.72, size * 0.72, 0.013, stain, 0, 0, quarter / 2);
      g.gem(n, -0.201, 4.335, size * 0.76, size * 0.76, 0.045, '+#ffba49');
      g.box(n, 0.009, 4.16, 0.048, 0.009, 0.048, bronze, 0, quarter / 2);
    }
    for (const sign of [-1, 1]) {
      for (const offset of [0.17, 0.29, 0.38]) {
        const height = (0.52 - offset) * 0.27;
        g.gem(sign * offset, -0.201, 4.314, 0.104, height, 0.034, glint);
      }
    }
    // Chamfered gold corner and inset star-cut gemstone.
    g.push(4.17, 0, 4.17);
    g.box(0, -0.212, 0, 0.342, 0.182, 0.342, bronze);
    g.box(0, -0.203, 0, 0.353, 0.121, 0.353, stain);
    g.box(0, -0.198, 0, 0.365, 0.048, 0.365, gilding);
    g.box(0, -0.03, 0, 0.37, 0.086, 0.37, gilding);
    g.box(0, 0.012, 0, 0.323, 0.019, 0.323, ebony);
    g.box(0, 0.024, 0, 0.243, 0.027, 0.243, glint, 0, quarter / 2);
    g.box(0, 0.035, 0, 0.19, 0.02, 0.19, stain, 0, quarter / 2);
    g.gem(0, 0.048, 0, 0.206, 0.165, 0.206, '*#14aeba');
    for (let j = 0; j < 4; j++) {
      g.push(0, 0, 0, 0, j * quarter);
      g.gem(0.122, 0.026, 0.122, 0.055, 0.05, 0.055, gilding);
      g.gem(0, 0.054, 0.104, 0.038, 0.041, 0.056, glint);
      g.pop();
    }
    g.pop();
    g.pop();
  }
}
