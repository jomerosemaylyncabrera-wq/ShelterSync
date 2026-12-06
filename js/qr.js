/* Shelter ID labels as QR symbols (ISO/IEC 18004), alphanumeric, versions 1–3. */
(function (root) {
  const EXP = new Uint8Array(256), LOG = new Uint8Array(256);
  (function () {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    EXP[255] = EXP[0];
  })();
  const gfMul = (a, b) => (a && b) ? EXP[(LOG[a] + LOG[b]) % 255] : 0;

  function divisor(degree) {
    const coef = new Array(degree).fill(0);
    coef[degree - 1] = 1;
    let g = 1;
    for (let i = 0; i < degree; i++) {
      for (let j = 0; j < coef.length; j++) {
        coef[j] = gfMul(coef[j], g);
        if (j + 1 < coef.length) coef[j] ^= coef[j + 1];
      }
      g = gfMul(g, 2);
    }
    return coef;
  }
  function remainder(data, coef) {
    const result = new Array(coef.length).fill(0);
    for (const b of data) {
      const factor = b ^ result[0];
      result.copyWithin(0, 1);
      result[result.length - 1] = 0;
      for (let i = 0; i < result.length; i++) result[i] ^= gfMul(coef[i], factor);
    }
    return result;
  }

  const ALPH = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
  const VERSIONS = [
    { v: 1, size: 21, ecc: { L: 7, M: 10, Q: 13, H: 17 }, data: { L: 19, M: 16, Q: 13, H: 9 }, align: [] },
    { v: 2, size: 25, ecc: { L: 10, M: 16, Q: 22, H: 28 }, data: { L: 34, M: 28, Q: 22, H: 16 }, align: [6, 18] },
    { v: 3, size: 29, ecc: { L: 15, M: 26 }, data: { L: 55, M: 44 }, align: [6, 22] }
  ];

  function encodeAlnum(text, capacity) {
    let bits = '0010' + text.length.toString(2).padStart(9, '0');
    for (let i = 0; i < text.length; i += 2) {
      const a = ALPH.indexOf(text[i]);
      if (a < 0) throw new Error('QR supports shelter IDs only');
      if (i + 1 < text.length) bits += (a * 45 + ALPH.indexOf(text[i + 1])).toString(2).padStart(11, '0');
      else bits += a.toString(2).padStart(6, '0');
    }
    const capBits = capacity * 8;
    if (bits.length > capBits) return null;
    bits += '0'.repeat(Math.min(4, capBits - bits.length));
    while (bits.length % 8) bits += '0';
    const pads = ['11101100', '00010001'];
    let p = 0;
    while (bits.length < capBits) { bits += pads[p]; p ^= 1; }
    const bytes = [];
    for (let i = 0; i < bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
    return bytes;
  }

  function formatBits(level, mask) {
    const ecc = { L: 1, M: 0, Q: 3, H: 2 }[level];
    const data = (ecc << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ (((rem >>> 9) & 1) * 0x537);
    return ((data << 10) | (rem & 0x3ff)) ^ 0x5412;
  }

  function matrix(text) {
    const payload = String(text).toUpperCase();
    let choice = null, bytes = null, level = 'M';
    outer: for (const prefer of ['M', 'L']) {
      for (const spec of VERSIONS) {
        if (!spec.data[prefer]) continue;
        const enc = encodeAlnum(payload, spec.data[prefer]);
        if (enc) { choice = spec; bytes = enc; level = prefer; break outer; }
      }
    }
    if (!choice) throw new Error('Shelter ID is too long for a label');
    const ecc = remainder(bytes, divisor(choice.ecc[level]));
    const codewords = bytes.concat(ecc);
    const n = choice.size;
    const dark = Array.from({ length: n }, () => Array(n).fill(false));
    const func = Array.from({ length: n }, () => Array(n).fill(false));
    const setF = (y, x, on) => { if (y >= 0 && x >= 0 && y < n && x < n) { func[y][x] = true; dark[y][x] = !!on; } };
    const finder = (r, c) => {
      for (let i = -1; i <= 7; i++) for (let j = -1; j <= 7; j++) {
        const on = i >= 0 && i <= 6 && j >= 0 && j <= 6 && (i === 0 || i === 6 || j === 0 || j === 6 || (i >= 2 && i <= 4 && j >= 2 && j <= 4));
        setF(r + i, c + j, on);
      }
    };
    finder(0, 0); finder(0, n - 7); finder(n - 7, 0);
    for (let i = 0; i < n; i++) {
      if (!func[6][i]) setF(6, i, i % 2 === 0);
      if (!func[i][6]) setF(i, 6, i % 2 === 0);
    }
    for (const y of choice.align) for (const x of choice.align) {
      if (func[y][x]) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const edge = Math.max(Math.abs(dy), Math.abs(dx)) === 2 || (dy === 0 && dx === 0);
        setF(y + dy, x + dx, edge);
      }
    }
    const reserve = (y, x) => { if (!func[y][x]) { func[y][x] = true; dark[y][x] = false; } };
    for (let i = 0; i <= 5; i++) reserve(8, i);
    reserve(8, 7); reserve(8, 8); reserve(7, 8);
    for (let i = 9; i < 15; i++) reserve(14 - i, 8);
    for (let i = 0; i < 8; i++) reserve(n - 1 - i, 8);
    for (let i = 8; i < 15; i++) reserve(8, n - 15 + i);
    reserve(8, n - 8);

    let bitIndex = 0;
    const raw = Array.from({ length: n }, () => Array(n).fill(false));
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) raw[y][x] = dark[y][x];
    for (let right = n - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < n; vert++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          const upward = ((right + 1) & 2) === 0;
          const y = upward ? n - 1 - vert : vert;
          if (!func[y][x] && bitIndex < codewords.length * 8) {
            raw[y][x] = ((codewords[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1) === 1;
            bitIndex++;
          }
        }
      }
    }
    const masks = [
      (x, y) => (x + y) % 2 === 0,
      (x, y) => y % 2 === 0,
      (x, y) => x % 3 === 0,
      (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
      (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
      (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0,
      (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0
    ];
    const applyFormat = (grid, mask) => {
      const bits = formatBits(level, mask);
      const put = (y, x, i) => { grid[y][x] = ((bits >>> i) & 1) === 1; };
      for (let i = 0; i <= 5; i++) put(8, i, i);
      put(8, 7, 6); put(8, 8, 7); put(7, 8, 8);
      for (let i = 9; i < 15; i++) put(14 - i, 8, i);
      for (let i = 0; i < 8; i++) put(n - 1 - i, 8, i);
      for (let i = 8; i < 15; i++) put(8, n - 15 + i, i);
      grid[8][n - 8] = true;
    };
    const score = grid => {
      let pen = 0;
      const run = line => {
        let c = 1;
        for (let i = 1; i < line.length; i++) {
          if (line[i] === line[i - 1]) c++;
          else { if (c >= 5) pen += 3 + (c - 5); c = 1; }
        }
        if (c >= 5) pen += 3 + (c - 5);
      };
      for (let y = 0; y < n; y++) run(grid[y]);
      for (let x = 0; x < n; x++) run(grid.map(row => row[x]));
      for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) {
        const v = grid[y][x];
        if (v === grid[y][x + 1] && v === grid[y + 1][x] && v === grid[y + 1][x + 1]) pen += 3;
      }
      let darks = 0;
      for (const row of grid) for (const c of row) if (c) darks++;
      pen += Math.floor(Math.abs(darks * 100 / (n * n) - 50) / 5) * 10;
      return pen;
    };
    let best = null, bestPen = Infinity, bestMask = 0;
    masks.forEach((fn, mi) => {
      const grid = raw.map(row => row.slice());
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!func[y][x] && fn(x, y)) grid[y][x] = !grid[y][x];
      applyFormat(grid, mi);
      const pen = score(grid);
      if (pen < bestPen) { bestPen = pen; best = grid; bestMask = mi; }
    });
    return { grid: best, mask: bestMask, level, version: choice.v };
  }

  function draw(canvas, text) {
    const { grid } = matrix(text);
    const q = 4, sc = 6, n = grid.length, size = (n + q * 2) * sc;
    canvas.width = canvas.height = size;
    const g = canvas.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, size, size);
    g.fillStyle = '#14282e';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (grid[y][x]) g.fillRect((x + q) * sc, (y + q) * sc, sc, sc);
  }

  const api = { matrix, draw, encodeAlnum, remainder, divisor, formatBits };
  root.QR = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

if (typeof module !== 'undefined' && require.main === module) {
  const hello = module.exports.encodeAlnum('HELLO WORLD', 13);
  const expectData = [0x20, 0x5b, 0x0b, 0x78, 0xd1, 0x72, 0xdc, 0x4d, 0x43, 0x40, 0xec, 0x11, 0xec];
  const ecc = module.exports.remainder(expectData, module.exports.divisor(13));
  const expectEcc = [0xa8, 0x48, 0x16, 0x52, 0xd9, 0x36, 0x9c, 0x00, 0x2e, 0x0f, 0xb4, 0x7a, 0x10];
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  if (!same(hello, expectData)) { console.error('data', hello); process.exit(1); }
  if (!same(ecc, expectEcc)) { console.error('ecc', ecc); process.exit(1); }
  if (module.exports.formatBits('M', 0) !== 0x5412) { console.error('format', module.exports.formatBits('M', 0)); process.exit(1); }
  const m = module.exports.matrix('SS-2026-0001');
  if (m.grid.length < 21 || !m.grid[0][0]) { console.error('finder'); process.exit(1); }
  console.log('qr ok', m.version, m.level, 'mask', m.mask);
}
