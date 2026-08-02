// Chess rules engine: 0x88 board, full legal move generation, SAN, FEN, zobrist keys.
// No dependencies — everything the coach and the AI need lives here.

export const EMPTY = 0;
export const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
export const WHITE = 8, BLACK = 16;

export const colorOf = (p) => p & 24;
export const typeOf = (p) => p & 7;
export const opposite = (c) => (c === WHITE ? BLACK : WHITE);

export const PIECE_NAME = {
  [PAWN]: 'pawn', [KNIGHT]: 'knight', [BISHOP]: 'bishop',
  [ROOK]: 'rook', [QUEEN]: 'queen', [KING]: 'king',
};
export const PIECE_LETTER = { [PAWN]: '', [KNIGHT]: 'N', [BISHOP]: 'B', [ROOK]: 'R', [QUEEN]: 'Q', [KING]: 'K' };
export const PIECE_VALUE = { [PAWN]: 100, [KNIGHT]: 320, [BISHOP]: 330, [ROOK]: 500, [QUEEN]: 900, [KING]: 20000 };

// Castling rights bitmask
export const WK = 1, WQ = 2, BK = 4, BQ = 8;

const KNIGHT_OFFSETS = [33, 31, 18, 14, -33, -31, -18, -14];
const BISHOP_OFFSETS = [17, 15, -17, -15];
const ROOK_OFFSETS = [16, -16, 1, -1];
const KING_OFFSETS = [17, 16, 15, 1, -1, -17, -16, -15];

const SLIDERS = {
  [BISHOP]: BISHOP_OFFSETS,
  [ROOK]: ROOK_OFFSETS,
  [QUEEN]: KING_OFFSETS,
};

export const A1 = 0, E1 = 4, H1 = 7, A8 = 112, E8 = 116, H8 = 119;

// Moving from/to these squares removes the matching castling right.
const CASTLE_MASK = new Array(128).fill(15);
CASTLE_MASK[A1] = 15 & ~WQ;
CASTLE_MASK[E1] = 15 & ~(WK | WQ);
CASTLE_MASK[H1] = 15 & ~WK;
CASTLE_MASK[A8] = 15 & ~BQ;
CASTLE_MASK[E8] = 15 & ~(BK | BQ);
CASTLE_MASK[H8] = 15 & ~BK;

export const onBoard = (sq) => (sq & 0x88) === 0;
export const fileOf = (sq) => sq & 15;
export const rankOf = (sq) => sq >> 4;

export function squareName(sq) {
  return String.fromCharCode(97 + fileOf(sq)) + String.fromCharCode(49 + rankOf(sq));
}

export function squareFromName(name) {
  return (name.charCodeAt(1) - 49) * 16 + (name.charCodeAt(0) - 97);
}

// Deterministic PRNG so zobrist keys are stable across reloads.
function makeRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s;
  };
}

const ZOBRIST = (() => {
  const rand = makeRandom(0x9e3779b9);
  const piece = [];
  for (let p = 0; p < 32; p++) {
    piece[p] = new Array(128);
    for (let sq = 0; sq < 128; sq++) piece[p][sq] = rand();
  }
  const castling = new Array(16);
  for (let i = 0; i < 16; i++) castling[i] = rand();
  const epFile = new Array(8);
  for (let i = 0; i < 8; i++) epFile[i] = rand();
  return { piece, castling, epFile, side: rand() };
})();

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const FEN_PIECES = {
  p: BLACK | PAWN, n: BLACK | KNIGHT, b: BLACK | BISHOP, r: BLACK | ROOK, q: BLACK | QUEEN, k: BLACK | KING,
  P: WHITE | PAWN, N: WHITE | KNIGHT, B: WHITE | BISHOP, R: WHITE | ROOK, Q: WHITE | QUEEN, K: WHITE | KING,
};
const PIECE_TO_FEN = {};
for (const [ch, p] of Object.entries(FEN_PIECES)) PIECE_TO_FEN[p] = ch;

export function createState(fen = START_FEN) {
  const board = new Array(128).fill(EMPTY);
  const [placement, side, castleStr, epStr, halfStr, fullStr] = fen.trim().split(/\s+/);

  let rank = 7, file = 0;
  for (const ch of placement) {
    if (ch === '/') { rank--; file = 0; }
    else if (ch >= '1' && ch <= '8') file += Number(ch);
    else { board[rank * 16 + file] = FEN_PIECES[ch]; file++; }
  }

  let castling = 0;
  if (castleStr && castleStr !== '-') {
    if (castleStr.includes('K')) castling |= WK;
    if (castleStr.includes('Q')) castling |= WQ;
    if (castleStr.includes('k')) castling |= BK;
    if (castleStr.includes('q')) castling |= BQ;
  }

  const state = {
    board,
    turn: side === 'b' ? BLACK : WHITE,
    castling,
    ep: epStr && epStr !== '-' ? squareFromName(epStr) : -1,
    halfmove: Number(halfStr ?? 0),
    fullmove: Number(fullStr ?? 1),
    kings: { [WHITE]: -1, [BLACK]: -1 },
    undoStack: [],
    keyHistory: [],
  };

  for (let sq = 0; sq < 128; sq++) {
    if (!onBoard(sq)) continue;
    const p = state.board[sq];
    if (p && typeOf(p) === KING) state.kings[colorOf(p)] = sq;
  }

  state.key = computeKey(state);
  state.keyHistory.push(state.key);
  return state;
}

export function computeKey(state) {
  let key = 0;
  for (let sq = 0; sq < 128; sq++) {
    if (!onBoard(sq)) continue;
    const p = state.board[sq];
    if (p) key = (key ^ ZOBRIST.piece[p][sq]) >>> 0;
  }
  key = (key ^ ZOBRIST.castling[state.castling]) >>> 0;
  if (state.ep >= 0) key = (key ^ ZOBRIST.epFile[fileOf(state.ep)]) >>> 0;
  if (state.turn === BLACK) key = (key ^ ZOBRIST.side) >>> 0;
  return key >>> 0;
}

export function toFen(state) {
  let placement = '';
  for (let rank = 7; rank >= 0; rank--) {
    let empty = 0;
    for (let file = 0; file < 8; file++) {
      const p = state.board[rank * 16 + file];
      if (p === EMPTY) empty++;
      else {
        if (empty) { placement += empty; empty = 0; }
        placement += PIECE_TO_FEN[p];
      }
    }
    if (empty) placement += empty;
    if (rank > 0) placement += '/';
  }
  let castle = '';
  if (state.castling & WK) castle += 'K';
  if (state.castling & WQ) castle += 'Q';
  if (state.castling & BK) castle += 'k';
  if (state.castling & BQ) castle += 'q';
  return [
    placement,
    state.turn === WHITE ? 'w' : 'b',
    castle || '-',
    state.ep >= 0 ? squareName(state.ep) : '-',
    state.halfmove,
    state.fullmove,
  ].join(' ');
}

export function cloneState(state) {
  return {
    board: state.board.slice(),
    turn: state.turn,
    castling: state.castling,
    ep: state.ep,
    halfmove: state.halfmove,
    fullmove: state.fullmove,
    kings: { [WHITE]: state.kings[WHITE], [BLACK]: state.kings[BLACK] },
    key: state.key,
    undoStack: [],
    keyHistory: state.keyHistory.slice(),
  };
}

export function isSquareAttacked(state, sq, byColor) {
  const board = state.board;

  // Pawns
  const pawnDir = byColor === WHITE ? -16 : 16; // step back from sq toward the attacker
  for (const side of [-1, 1]) {
    const from = sq + pawnDir + side;
    if (onBoard(from)) {
      const p = board[from];
      if (p && colorOf(p) === byColor && typeOf(p) === PAWN) return true;
    }
  }

  // Knights
  for (const off of KNIGHT_OFFSETS) {
    const from = sq + off;
    if (!onBoard(from)) continue;
    const p = board[from];
    if (p && colorOf(p) === byColor && typeOf(p) === KNIGHT) return true;
  }

  // King
  for (const off of KING_OFFSETS) {
    const from = sq + off;
    if (!onBoard(from)) continue;
    const p = board[from];
    if (p && colorOf(p) === byColor && typeOf(p) === KING) return true;
  }

  // Sliding pieces
  for (const off of BISHOP_OFFSETS) {
    let from = sq + off;
    while (onBoard(from)) {
      const p = board[from];
      if (p) {
        if (colorOf(p) === byColor && (typeOf(p) === BISHOP || typeOf(p) === QUEEN)) return true;
        break;
      }
      from += off;
    }
  }
  for (const off of ROOK_OFFSETS) {
    let from = sq + off;
    while (onBoard(from)) {
      const p = board[from];
      if (p) {
        if (colorOf(p) === byColor && (typeOf(p) === ROOK || typeOf(p) === QUEEN)) return true;
        break;
      }
      from += off;
    }
  }
  return false;
}

export function inCheck(state, color = state.turn) {
  return isSquareAttacked(state, state.kings[color], opposite(color));
}

function addPawnMoves(state, from, to, capture, list, epCapture = false) {
  const color = colorOf(state.board[from]);
  const promoRank = color === WHITE ? 7 : 0;
  if (rankOf(to) === promoRank) {
    for (const promo of [QUEEN, ROOK, BISHOP, KNIGHT]) {
      list.push({ from, to, piece: state.board[from], captured: capture, promo, ep: false, castle: null, double: false });
    }
  } else {
    list.push({ from, to, piece: state.board[from], captured: capture, promo: 0, ep: epCapture, castle: null, double: false });
  }
}

// Pseudo-legal moves (may leave own king in check). `capturesOnly` also keeps promotions.
export function generateMoves(state, capturesOnly = false) {
  const moves = [];
  const board = state.board;
  const us = state.turn;
  const them = opposite(us);

  for (let from = 0; from < 128; from++) {
    if (!onBoard(from)) continue;
    const piece = board[from];
    if (!piece || colorOf(piece) !== us) continue;
    const type = typeOf(piece);

    if (type === PAWN) {
      const dir = us === WHITE ? 16 : -16;
      const startRank = us === WHITE ? 1 : 6;
      const one = from + dir;
      if (onBoard(one) && board[one] === EMPTY) {
        const promoting = rankOf(one) === (us === WHITE ? 7 : 0);
        if (!capturesOnly || promoting) addPawnMoves(state, from, one, EMPTY, moves);
        if (!capturesOnly && rankOf(from) === startRank) {
          const two = from + 2 * dir;
          if (board[two] === EMPTY) {
            moves.push({ from, to: two, piece, captured: EMPTY, promo: 0, ep: false, castle: null, double: true });
          }
        }
      }
      for (const side of [-1, 1]) {
        const to = from + dir + side;
        if (!onBoard(to)) continue;
        const target = board[to];
        if (target && colorOf(target) === them) {
          addPawnMoves(state, from, to, target, moves);
        } else if (to === state.ep && target === EMPTY) {
          moves.push({
            from, to, piece, captured: them | PAWN, promo: 0, ep: true, castle: null, double: false,
          });
        }
      }
      continue;
    }

    if (type === KNIGHT || type === KING) {
      const offsets = type === KNIGHT ? KNIGHT_OFFSETS : KING_OFFSETS;
      for (const off of offsets) {
        const to = from + off;
        if (!onBoard(to)) continue;
        const target = board[to];
        if (target && colorOf(target) === us) continue;
        if (capturesOnly && !target) continue;
        moves.push({ from, to, piece, captured: target, promo: 0, ep: false, castle: null, double: false });
      }
      continue;
    }

    for (const off of SLIDERS[type]) {
      let to = from + off;
      while (onBoard(to)) {
        const target = board[to];
        if (target && colorOf(target) === us) break;
        if (!capturesOnly || target) {
          moves.push({ from, to, piece, captured: target, promo: 0, ep: false, castle: null, double: false });
        }
        if (target) break;
        to += off;
      }
    }
  }

  if (!capturesOnly) {
    const kingSq = state.kings[us];
    const kingSide = us === WHITE ? WK : BK;
    const queenSide = us === WHITE ? WQ : BQ;
    const home = us === WHITE ? E1 : E8;
    if (kingSq === home && !isSquareAttacked(state, kingSq, them)) {
      if ((state.castling & kingSide) && board[home + 1] === EMPTY && board[home + 2] === EMPTY
        && !isSquareAttacked(state, home + 1, them) && !isSquareAttacked(state, home + 2, them)) {
        moves.push({ from: home, to: home + 2, piece: board[home], captured: EMPTY, promo: 0, ep: false, castle: 'K', double: false });
      }
      if ((state.castling & queenSide) && board[home - 1] === EMPTY && board[home - 2] === EMPTY && board[home - 3] === EMPTY
        && !isSquareAttacked(state, home - 1, them) && !isSquareAttacked(state, home - 2, them)) {
        moves.push({ from: home, to: home - 2, piece: board[home], captured: EMPTY, promo: 0, ep: false, castle: 'Q', double: false });
      }
    }
  }

  return moves;
}

export function legalMoves(state) {
  const us = state.turn;
  const result = [];
  for (const move of generateMoves(state)) {
    makeMove(state, move);
    if (!isSquareAttacked(state, state.kings[us], opposite(us))) result.push(move);
    unmakeMove(state);
  }
  return result;
}

export function makeMove(state, move) {
  const board = state.board;
  const us = colorOf(move.piece);
  const them = opposite(us);

  state.undoStack.push({
    move,
    castling: state.castling,
    ep: state.ep,
    halfmove: state.halfmove,
    fullmove: state.fullmove,
    key: state.key,
    kingW: state.kings[WHITE],
    kingB: state.kings[BLACK],
  });

  let key = state.key;
  key = (key ^ ZOBRIST.castling[state.castling]) >>> 0;
  if (state.ep >= 0) key = (key ^ ZOBRIST.epFile[fileOf(state.ep)]) >>> 0;

  // Remove captured piece
  if (move.ep) {
    const capSq = move.to + (us === WHITE ? -16 : 16);
    key = (key ^ ZOBRIST.piece[board[capSq]][capSq]) >>> 0;
    board[capSq] = EMPTY;
  } else if (move.captured) {
    key = (key ^ ZOBRIST.piece[move.captured][move.to]) >>> 0;
  }

  // Move the piece
  key = (key ^ ZOBRIST.piece[move.piece][move.from]) >>> 0;
  board[move.from] = EMPTY;
  const placed = move.promo ? (us | move.promo) : move.piece;
  board[move.to] = placed;
  key = (key ^ ZOBRIST.piece[placed][move.to]) >>> 0;

  if (typeOf(move.piece) === KING) state.kings[us] = move.to;

  if (move.castle) {
    const rookFrom = move.castle === 'K' ? move.to + 1 : move.to - 2;
    const rookTo = move.castle === 'K' ? move.to - 1 : move.to + 1;
    const rook = board[rookFrom];
    key = (key ^ ZOBRIST.piece[rook][rookFrom]) >>> 0;
    board[rookFrom] = EMPTY;
    board[rookTo] = rook;
    key = (key ^ ZOBRIST.piece[rook][rookTo]) >>> 0;
  }

  state.castling &= CASTLE_MASK[move.from] & CASTLE_MASK[move.to];
  state.ep = move.double ? move.from + (us === WHITE ? 16 : -16) : -1;
  state.halfmove = (typeOf(move.piece) === PAWN || move.captured) ? 0 : state.halfmove + 1;
  if (us === BLACK) state.fullmove++;
  state.turn = them;

  key = (key ^ ZOBRIST.castling[state.castling]) >>> 0;
  if (state.ep >= 0) key = (key ^ ZOBRIST.epFile[fileOf(state.ep)]) >>> 0;
  key = (key ^ ZOBRIST.side) >>> 0;
  state.key = key >>> 0;
  state.keyHistory.push(state.key);
  return state;
}

export function unmakeMove(state) {
  const undo = state.undoStack.pop();
  if (!undo) return state;
  const move = undo.move;
  const board = state.board;
  const us = colorOf(move.piece);

  board[move.from] = move.piece;
  board[move.to] = EMPTY;

  if (move.castle) {
    const rookFrom = move.castle === 'K' ? move.to + 1 : move.to - 2;
    const rookTo = move.castle === 'K' ? move.to - 1 : move.to + 1;
    board[rookFrom] = board[rookTo];
    board[rookTo] = EMPTY;
  }

  if (move.ep) {
    board[move.to + (us === WHITE ? -16 : 16)] = move.captured;
  } else if (move.captured) {
    board[move.to] = move.captured;
  }

  state.castling = undo.castling;
  state.ep = undo.ep;
  state.halfmove = undo.halfmove;
  state.fullmove = undo.fullmove;
  state.turn = us;
  state.kings[WHITE] = undo.kingW;
  state.kings[BLACK] = undo.kingB;
  state.key = undo.key;
  state.keyHistory.pop();
  return state;
}

export function movesEqual(a, b) {
  if (!a || !b) return false;
  return a.from === b.from && a.to === b.to && (a.promo || 0) === (b.promo || 0);
}

export function findMove(state, from, to, promo = 0) {
  return legalMoves(state).find((m) => m.from === from && m.to === to && (!promo || m.promo === promo)) || null;
}

export function moveToSan(state, move) {
  const legal = legalMoves(state);
  const type = typeOf(move.piece);
  let san;

  if (move.castle) {
    san = move.castle === 'K' ? 'O-O' : 'O-O-O';
  } else if (type === PAWN) {
    san = move.captured || move.ep
      ? `${String.fromCharCode(97 + fileOf(move.from))}x${squareName(move.to)}`
      : squareName(move.to);
    if (move.promo) san += `=${PIECE_LETTER[move.promo]}`;
  } else {
    const rivals = legal.filter((m) => m.to === move.to && m.from !== move.from && typeOf(m.piece) === type);
    let disambiguation = '';
    if (rivals.length) {
      const sameFile = rivals.some((m) => fileOf(m.from) === fileOf(move.from));
      const sameRank = rivals.some((m) => rankOf(m.from) === rankOf(move.from));
      if (!sameFile) disambiguation = String.fromCharCode(97 + fileOf(move.from));
      else if (!sameRank) disambiguation = String.fromCharCode(49 + rankOf(move.from));
      else disambiguation = squareName(move.from);
    }
    san = PIECE_LETTER[type] + disambiguation + (move.captured ? 'x' : '') + squareName(move.to);
  }

  makeMove(state, move);
  const opponentMoves = legalMoves(state);
  const checked = inCheck(state);
  unmakeMove(state);
  if (checked) san += opponentMoves.length ? '+' : '#';
  return san;
}

export function hasInsufficientMaterial(state) {
  const pieces = [];
  for (let sq = 0; sq < 128; sq++) {
    if (!onBoard(sq)) continue;
    const p = state.board[sq];
    if (!p || typeOf(p) === KING) continue;
    pieces.push({ type: typeOf(p), color: colorOf(p), light: (fileOf(sq) + rankOf(sq)) % 2 === 0 });
  }
  if (pieces.length === 0) return true;
  if (pieces.length === 1) return pieces[0].type === KNIGHT || pieces[0].type === BISHOP;
  if (pieces.every((p) => p.type === BISHOP)) {
    return pieces.every((p) => p.light === pieces[0].light);
  }
  return false;
}

export function repetitionCount(state) {
  const key = state.key;
  let count = 0;
  for (const k of state.keyHistory) if (k === key) count++;
  return count;
}

// Returns null while the game is live, otherwise { result, reason, winner }.
export function gameStatus(state) {
  const moves = legalMoves(state);
  if (moves.length === 0) {
    if (inCheck(state)) {
      return { result: state.turn === WHITE ? '0-1' : '1-0', reason: 'checkmate', winner: opposite(state.turn) };
    }
    return { result: '1/2-1/2', reason: 'stalemate', winner: null };
  }
  if (state.halfmove >= 100) return { result: '1/2-1/2', reason: 'fifty-move rule', winner: null };
  if (repetitionCount(state) >= 3) return { result: '1/2-1/2', reason: 'threefold repetition', winner: null };
  if (hasInsufficientMaterial(state)) return { result: '1/2-1/2', reason: 'insufficient material', winner: null };
  return null;
}

export function perft(state, depth) {
  if (depth === 0) return 1;
  let nodes = 0;
  for (const move of legalMoves(state)) {
    makeMove(state, move);
    nodes += perft(state, depth - 1);
    unmakeMove(state);
  }
  return nodes;
}
