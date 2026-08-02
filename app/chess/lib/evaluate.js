// Position evaluation. Scores are centipawns from White's point of view.
// Kept explainable on purpose: the coach reads these same terms back to the player.

import {
  PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, WHITE, BLACK,
  colorOf, typeOf, onBoard, fileOf, rankOf, PIECE_VALUE,
} from './engine.js';

// Tables are written rank 8 → rank 1, as seen from White.
const PST = {
  [PAWN]: [
    0, 0, 0, 0, 0, 0, 0, 0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
    5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0,
    5, -5, -10, 0, 0, -10, -5, 5,
    5, 10, 10, -20, -20, 10, 10, 5,
    0, 0, 0, 0, 0, 0, 0, 0,
  ],
  [KNIGHT]: [
    -50, -40, -30, -30, -30, -30, -40, -50,
    -40, -20, 0, 0, 0, 0, -20, -40,
    -30, 0, 10, 15, 15, 10, 0, -30,
    -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30,
    -30, 5, 10, 15, 15, 10, 5, -30,
    -40, -20, 0, 5, 5, 0, -20, -40,
    -50, -40, -30, -30, -30, -30, -40, -50,
  ],
  [BISHOP]: [
    -20, -10, -10, -10, -10, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 10, 10, 5, 0, -10,
    -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10,
    -10, 10, 10, 10, 10, 10, 10, -10,
    -10, 5, 0, 0, 0, 0, 5, -10,
    -20, -10, -10, -10, -10, -10, -10, -20,
  ],
  [ROOK]: [
    0, 0, 0, 0, 0, 0, 0, 0,
    5, 10, 10, 10, 10, 10, 10, 5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    0, 0, 0, 5, 5, 0, 0, 0,
  ],
  [QUEEN]: [
    -20, -10, -10, -5, -5, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 5, 5, 5, 0, -10,
    -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5,
    -10, 5, 5, 5, 5, 5, 0, -10,
    -10, 0, 5, 0, 0, 0, 0, -10,
    -20, -10, -10, -5, -5, -10, -10, -20,
  ],
};

const KING_MIDGAME = [
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -20, -30, -30, -40, -40, -30, -30, -20,
  -10, -20, -20, -20, -20, -20, -20, -10,
  20, 20, 0, 0, 0, 0, 20, 20,
  20, 30, 10, 0, 0, 10, 30, 20,
];

const KING_ENDGAME = [
  -50, -40, -30, -20, -20, -30, -40, -50,
  -30, -20, -10, 0, 0, -10, -20, -30,
  -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -30, 0, 0, 0, 0, -30, -30,
  -50, -30, -30, -30, -30, -30, -30, -50,
];

const PASSED_PAWN_BONUS = [0, 8, 14, 26, 45, 75, 120, 0];

const pstIndex = (sq, color) => (color === WHITE ? (7 - rankOf(sq)) * 8 + fileOf(sq) : rankOf(sq) * 8 + fileOf(sq));

const MOBILITY_WEIGHT = { [KNIGHT]: 4, [BISHOP]: 4, [ROOK]: 2, [QUEEN]: 1 };
const MOBILITY_OFFSETS = {
  [KNIGHT]: [33, 31, 18, 14, -33, -31, -18, -14],
  [BISHOP]: [17, 15, -17, -15],
  [ROOK]: [16, -16, 1, -1],
  [QUEEN]: [17, 16, 15, 1, -1, -17, -16, -15],
};

// 0 = deep endgame, 1 = full middlegame.
export function gamePhase(state) {
  let phase = 0;
  for (let sq = 0; sq < 128; sq++) {
    if (!onBoard(sq)) continue;
    const p = state.board[sq];
    if (!p) continue;
    const t = typeOf(p);
    if (t === KNIGHT || t === BISHOP) phase += 1;
    else if (t === ROOK) phase += 2;
    else if (t === QUEEN) phase += 4;
  }
  return Math.min(1, phase / 24);
}

function pawnFiles(state) {
  const files = { [WHITE]: new Array(8).fill(0), [BLACK]: new Array(8).fill(0) };
  const mostAdvanced = { [WHITE]: new Array(8).fill(-1), [BLACK]: new Array(8).fill(8) };
  for (let sq = 0; sq < 128; sq++) {
    if (!onBoard(sq)) continue;
    const p = state.board[sq];
    if (!p || typeOf(p) !== PAWN) continue;
    const c = colorOf(p);
    const f = fileOf(sq);
    files[c][f]++;
    if (c === WHITE) mostAdvanced[WHITE][f] = Math.max(mostAdvanced[WHITE][f], rankOf(sq));
    else mostAdvanced[BLACK][f] = Math.min(mostAdvanced[BLACK][f], rankOf(sq));
  }
  return { files, mostAdvanced };
}

function isPassed(state, sq, color, files) {
  const f = fileOf(sq);
  const r = rankOf(sq);
  for (let df = -1; df <= 1; df++) {
    const nf = f + df;
    if (nf < 0 || nf > 7) continue;
    if (files[color === WHITE ? BLACK : WHITE][nf] === 0) continue;
    for (let sq2 = 0; sq2 < 128; sq2++) {
      if (!onBoard(sq2) || fileOf(sq2) !== nf) continue;
      const p = state.board[sq2];
      if (!p || typeOf(p) !== PAWN || colorOf(p) === color) continue;
      if (color === WHITE ? rankOf(sq2) > r : rankOf(sq2) < r) return false;
    }
  }
  return true;
}

function kingShield(state, color, phase) {
  if (phase < 0.4) return 0;
  const kingSq = state.kings[color];
  if (kingSq < 0) return 0;
  const dir = color === WHITE ? 16 : -16;
  let score = 0;
  for (let df = -1; df <= 1; df++) {
    const f = fileOf(kingSq) + df;
    if (f < 0 || f > 7) continue;
    const front = kingSq + dir + df;
    const front2 = kingSq + 2 * dir + df;
    const shielded = (onBoard(front) && state.board[front] === (color | PAWN))
      || (onBoard(front2) && state.board[front2] === (color | PAWN));
    if (!shielded) score -= 16;
  }
  return Math.round(score * phase);
}

export function evaluate(state) {
  const phase = gamePhase(state);
  const { files } = pawnFiles(state);
  let score = 0;
  const bishops = { [WHITE]: 0, [BLACK]: 0 };

  for (let sq = 0; sq < 128; sq++) {
    if (!onBoard(sq)) continue;
    const piece = state.board[sq];
    if (!piece) continue;
    const color = colorOf(piece);
    const type = typeOf(piece);
    const sign = color === WHITE ? 1 : -1;
    let value = 0;

    if (type === KING) {
      const idx = pstIndex(sq, color);
      value += Math.round(KING_MIDGAME[idx] * phase + KING_ENDGAME[idx] * (1 - phase));
      value += kingShield(state, color, phase);
    } else {
      value += PIECE_VALUE[type];
      value += PST[type][pstIndex(sq, color)];
    }

    if (type === BISHOP) bishops[color]++;

    if (type === PAWN) {
      const f = fileOf(sq);
      if (files[color][f] > 1) value -= 12;
      const leftEmpty = f === 0 || files[color][f - 1] === 0;
      const rightEmpty = f === 7 || files[color][f + 1] === 0;
      if (leftEmpty && rightEmpty) value -= 18;
      if (isPassed(state, sq, color, files)) {
        const advance = color === WHITE ? rankOf(sq) : 7 - rankOf(sq);
        value += PASSED_PAWN_BONUS[advance];
      }
    }

    if (type === ROOK) {
      const f = fileOf(sq);
      if (files[color][f] === 0) {
        value += files[color === WHITE ? BLACK : WHITE][f] === 0 ? 20 : 10;
      }
    }

    const mobOffsets = MOBILITY_OFFSETS[type];
    if (mobOffsets) {
      let moves = 0;
      const sliding = type !== KNIGHT;
      for (const off of mobOffsets) {
        let to = sq + off;
        while (onBoard(to)) {
          const target = state.board[to];
          if (target && colorOf(target) === color) break;
          moves++;
          if (target || !sliding) break;
          to += off;
        }
      }
      value += moves * MOBILITY_WEIGHT[type];
    }

    score += sign * value;
  }

  if (bishops[WHITE] >= 2) score += 30;
  if (bishops[BLACK] >= 2) score -= 30;

  score += state.turn === WHITE ? 8 : -8; // tempo
  return score;
}

// Raw material count in centipawns, White's point of view. Used for coach explanations.
export function materialBalance(state) {
  let score = 0;
  for (let sq = 0; sq < 128; sq++) {
    if (!onBoard(sq)) continue;
    const p = state.board[sq];
    if (!p || typeOf(p) === KING) continue;
    score += (colorOf(p) === WHITE ? 1 : -1) * PIECE_VALUE[typeOf(p)];
  }
  return score;
}
