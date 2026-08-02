// Alpha-beta search with quiescence, a transposition table and static exchange evaluation.
// The same search drives the opponent and the coach's move grading.

import {
  EMPTY, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, WHITE,
  colorOf, typeOf, opposite, onBoard, PIECE_VALUE,
  generateMoves, makeMove, unmakeMove, isSquareAttacked, legalMoves, inCheck,
} from './engine.js';
import { evaluate } from './evaluate.js';

export const MATE = 30000;
export const MATE_THRESHOLD = MATE - 1000;

const EXACT = 0, LOWER = 1, UPPER = 2;

export function isMateScore(score) {
  return Math.abs(score) >= MATE_THRESHOLD;
}

export function mateDistance(score) {
  if (!isMateScore(score)) return null;
  return Math.ceil((MATE - Math.abs(score)) / 2);
}

const KNIGHT_OFFSETS = [33, 31, 18, 14, -33, -31, -18, -14];
const BISHOP_OFFSETS = [17, 15, -17, -15];
const ROOK_OFFSETS = [16, -16, 1, -1];
const KING_OFFSETS = [17, 16, 15, 1, -1, -17, -16, -15];

// Squares holding a `color` piece that attacks `sq`, computed on a raw board array
// so the exchange simulator can mutate it freely (which is what reveals x-rays).
export function attackersTo(board, sq, color) {
  const found = [];
  const pawnDir = color === WHITE ? -16 : 16;
  for (const side of [-1, 1]) {
    const from = sq + pawnDir + side;
    if (onBoard(from) && board[from] === (color | PAWN)) found.push(from);
  }
  for (const off of KNIGHT_OFFSETS) {
    const from = sq + off;
    if (onBoard(from) && board[from] === (color | KNIGHT)) found.push(from);
  }
  for (const off of KING_OFFSETS) {
    const from = sq + off;
    if (onBoard(from) && board[from] === (color | KING)) found.push(from);
  }
  for (const off of BISHOP_OFFSETS) {
    let from = sq + off;
    while (onBoard(from)) {
      const p = board[from];
      if (p) {
        if (colorOf(p) === color && (typeOf(p) === BISHOP || typeOf(p) === QUEEN)) found.push(from);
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
        if (colorOf(p) === color && (typeOf(p) === ROOK || typeOf(p) === QUEEN)) found.push(from);
        break;
      }
      from += off;
    }
  }
  return found;
}

function leastValuableAttacker(board, sq, color) {
  let best = -1;
  let bestValue = Infinity;
  for (const from of attackersTo(board, sq, color)) {
    const value = PIECE_VALUE[typeOf(board[from])];
    if (value < bestValue) { bestValue = value; best = from; }
  }
  return best;
}

// Static exchange evaluation: material won (in centipawns) if both sides trade
// optimally on the destination square. Negative means the capture loses material.
export function see(state, move) {
  const board = state.board.slice();
  const us = colorOf(move.piece);
  const gain = [];
  gain[0] = move.ep ? PIECE_VALUE[PAWN] : (move.captured ? PIECE_VALUE[typeOf(move.captured)] : 0);

  board[move.from] = EMPTY;
  if (move.ep) board[move.to + (us === WHITE ? -16 : 16)] = EMPTY;
  let onSquare = PIECE_VALUE[move.promo || typeOf(move.piece)];
  board[move.to] = move.promo ? (us | move.promo) : move.piece;
  if (move.promo) gain[0] += PIECE_VALUE[move.promo] - PIECE_VALUE[PAWN];

  let side = opposite(us);
  let d = 0;
  while (true) {
    d++;
    // Speculative: what the side to move wins by taking the piece now on the square.
    // The usual "stop when the swap turns bad" cutoff is deliberately omitted — it
    // preserves the sign but not the magnitude, and the coach quotes the magnitude.
    gain[d] = onSquare - gain[d - 1];
    const from = leastValuableAttacker(board, move.to, side);
    if (from < 0) break;
    onSquare = PIECE_VALUE[typeOf(board[from])];
    board[move.to] = board[from];
    board[from] = EMPTY;
    side = opposite(side);
  }
  while (--d > 0) gain[d - 1] = -Math.max(-gain[d - 1], gain[d]);
  return gain[0];
}

const MVV_LVA = (move) => {
  if (!move.captured && !move.promo) return 0;
  const victim = move.captured ? PIECE_VALUE[typeOf(move.captured)] : 0;
  const attacker = PIECE_VALUE[typeOf(move.piece)];
  return 100000 + victim * 10 - attacker + (move.promo ? PIECE_VALUE[move.promo] : 0);
};

class TimeUp extends Error {}

function createContext(timeLimitMs) {
  return {
    nodes: 0,
    deadline: timeLimitMs > 0 ? Date.now() + timeLimitMs : Infinity,
    tt: new Map(),
    killers: Array.from({ length: 64 }, () => [null, null]),
    history: new Map(),
    aborted: false,
  };
}

function checkTime(ctx) {
  if ((ctx.nodes & 1023) === 0 && Date.now() > ctx.deadline) {
    ctx.aborted = true;
    throw new TimeUp();
  }
}

function historyKey(move) {
  return move.piece * 128 + move.to;
}

function orderMoves(ctx, state, moves, ply, ttMove) {
  const killers = ctx.killers[ply] || [null, null];
  for (const move of moves) {
    let score = MVV_LVA(move);
    if (ttMove && move.from === ttMove.from && move.to === ttMove.to && (move.promo || 0) === (ttMove.promo || 0)) {
      score += 1000000;
    } else if (!move.captured) {
      if (killers[0] && killers[0].from === move.from && killers[0].to === move.to) score += 90000;
      else if (killers[1] && killers[1].from === move.from && killers[1].to === move.to) score += 80000;
      else score += ctx.history.get(historyKey(move)) || 0;
    } else if (score < 100000) {
      score += 100000;
    }
    move._score = score;
  }
  moves.sort((a, b) => b._score - a._score);
  return moves;
}

function isDrawByRule(state) {
  if (state.halfmove >= 100) return true;
  let count = 0;
  for (const k of state.keyHistory) if (k === state.key) count++;
  return count >= 3;
}

function quiescence(ctx, state, alpha, beta, ply) {
  ctx.nodes++;
  checkTime(ctx);

  const perspective = state.turn === WHITE ? 1 : -1;
  const standPat = perspective * evaluate(state);
  if (standPat >= beta) return beta;
  if (standPat > alpha) alpha = standPat;
  if (ply > 24) return alpha;

  const us = state.turn;
  const moves = orderMoves(ctx, state, generateMoves(state, true), ply, null);
  for (const move of moves) {
    if (move.captured && !move.promo && see(state, move) < 0) continue;
    makeMove(state, move);
    if (isSquareAttacked(state, state.kings[us], opposite(us))) { unmakeMove(state); continue; }
    const score = -quiescence(ctx, state, -beta, -alpha, ply + 1);
    unmakeMove(state);
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

function negamax(ctx, state, depth, alpha, beta, ply) {
  ctx.nodes++;
  checkTime(ctx);

  if (ply > 0 && isDrawByRule(state)) return 0;

  const alphaOrig = alpha;
  const entry = ctx.tt.get(state.key);
  let ttMove = null;
  if (entry) {
    ttMove = entry.move;
    if (entry.depth >= depth) {
      let score = entry.score;
      if (score > MATE_THRESHOLD) score -= ply;
      else if (score < -MATE_THRESHOLD) score += ply;
      if (entry.flag === EXACT) return score;
      if (entry.flag === LOWER && score > alpha) alpha = score;
      else if (entry.flag === UPPER && score < beta) beta = score;
      if (alpha >= beta) return score;
    }
  }

  const us = state.turn;
  const checked = inCheck(state, us);
  if (checked && depth < 8) depth++; // check extension

  if (depth <= 0) return quiescence(ctx, state, alpha, beta, ply);

  const moves = orderMoves(ctx, state, generateMoves(state), ply, ttMove);
  let bestScore = -Infinity;
  let bestMove = null;
  let legalCount = 0;

  for (const move of moves) {
    makeMove(state, move);
    if (isSquareAttacked(state, state.kings[us], opposite(us))) { unmakeMove(state); continue; }
    legalCount++;
    const score = -negamax(ctx, state, depth - 1, -beta, -alpha, ply + 1);
    unmakeMove(state);

    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
    if (score > alpha) alpha = score;
    if (alpha >= beta) {
      if (!move.captured) {
        const killers = ctx.killers[ply];
        if (!killers[0] || killers[0].from !== move.from || killers[0].to !== move.to) {
          killers[1] = killers[0];
          killers[0] = { from: move.from, to: move.to };
        }
        const key = historyKey(move);
        ctx.history.set(key, (ctx.history.get(key) || 0) + depth * depth);
      }
      break;
    }
  }

  if (legalCount === 0) return checked ? -MATE + ply : 0;

  let stored = bestScore;
  if (stored > MATE_THRESHOLD) stored += ply;
  else if (stored < -MATE_THRESHOLD) stored -= ply;
  const flag = bestScore <= alphaOrig ? UPPER : (bestScore >= beta ? LOWER : EXACT);
  if (ctx.tt.size < 400000) {
    ctx.tt.set(state.key, {
      depth, score: stored, flag,
      move: bestMove ? { from: bestMove.from, to: bestMove.to, promo: bestMove.promo || 0 } : null,
    });
  }
  return bestScore;
}

/**
 * Scores every legal move in the position with a full window, so the coach can say
 * exactly how much a chosen move gave up compared with the best one.
 * Scores are from the side-to-move's point of view (higher = better for them).
 *
 * Written as a generator that pauses between root moves: the browser driver awaits a
 * macrotask on those pauses so a deep search never blocks painting.
 */
export function* analyzeGenerator(state, { maxDepth = 4, timeLimitMs = 1200 } = {}) {
  const ctx = createContext(timeLimitMs);
  const root = legalMoves(state);
  if (root.length === 0) return { depth: 0, moves: [], nodes: 0, complete: true };

  let best = root.map((move) => ({ move, score: 0 }));
  let completedDepth = 0;

  for (let depth = 1; depth <= maxDepth; depth++) {
    const scored = [];
    let timedOut = false;
    const ordered = best.map((entry) => entry.move);

    for (const move of ordered) {
      makeMove(state, move);
      let score;
      try {
        score = -negamax(ctx, state, depth - 1, -MATE, MATE, 1);
      } catch (err) {
        unmakeMove(state);
        if (err instanceof TimeUp) { timedOut = true; break; }
        throw err;
      }
      unmakeMove(state);
      scored.push({ move, score });
      yield { ctx, depth, searched: scored.length, total: ordered.length };
    }

    if (timedOut || scored.length === 0) break;
    scored.sort((a, b) => b.score - a.score);
    best = scored;
    completedDepth = depth;
    if (isMateScore(scored[0].score) && scored[0].score > 0) break; // forced mate found
  }

  return { depth: completedDepth, moves: best, nodes: ctx.nodes, complete: !ctx.aborted };
}

export function analyzePosition(state, options) {
  const iterator = analyzeGenerator(state, options);
  let step = iterator.next();
  while (!step.done) step = iterator.next();
  return step.value;
}

// Same search, but hands control back to the event loop so the board stays interactive.
export async function analyzePositionAsync(state, options, { onProgress, sliceMs = 12 } = {}) {
  const iterator = analyzeGenerator(state, options);
  let lastYield = Date.now();
  let step = iterator.next();
  while (!step.done) {
    const now = Date.now();
    if (now - lastYield >= sliceMs) {
      const pausedAt = Date.now();
      await new Promise((resolve) => setTimeout(resolve, 0));
      // Time spent parked in the event loop shouldn't eat the search budget.
      if (step.value?.ctx) step.value.ctx.deadline += Date.now() - pausedAt;
      lastYield = Date.now();
      if (onProgress) onProgress(step.value);
    }
    step = iterator.next();
  }
  return step.value;
}

export function bestMove(state, options) {
  const analysis = analyzePosition(state, options);
  return analysis.moves.length ? analysis.moves[0] : null;
}

// Difficulty presets. Weaker levels search less deeply and deliberately pick
// sub-optimal moves so a club player has a real game.
export const LEVELS = [
  { id: 1, name: 'Beginner', depth: 1, timeMs: 200, window: 250, slipChance: 0.45, blurb: 'Hangs pieces often. Great for practising basic tactics.' },
  { id: 2, name: 'Casual', depth: 2, timeMs: 400, window: 130, slipChance: 0.3, blurb: 'Sees one move ahead-ish. Punishes free material.' },
  { id: 3, name: 'Club', depth: 3, timeMs: 700, window: 55, slipChance: 0.15, blurb: 'Plays real chess but still makes mistakes.' },
  { id: 4, name: 'Strong club', depth: 4, timeMs: 1100, window: 30, slipChance: 0.06, blurb: 'Tactically alert. You will need a plan.' },
  { id: 5, name: 'Tough', depth: 5, timeMs: 1800, window: 12, slipChance: 0.02, blurb: 'Rarely misses a tactic within a few moves.' },
  { id: 6, name: 'Merciless', depth: 6, timeMs: 2600, window: 0, slipChance: 0, blurb: 'Full strength. Expect to be punished for everything.' },
];

export function levelById(id) {
  return LEVELS.find((l) => l.id === id) || LEVELS[2];
}

function pickFromAnalysis(analysis, level) {
  if (!analysis.moves.length) return { move: null, analysis, deliberateSlip: false };
  const scores = analysis.moves;
  const bestScore = scores[0].score;

  // Occasionally play a clearly inferior (but not suicidal) move at low levels.
  if (level.slipChance > 0 && Math.random() < level.slipChance && scores.length > 1) {
    const pool = scores.slice(1).filter((entry) => bestScore - entry.score <= level.window * 3);
    if (pool.length) {
      const pick = pool[Math.floor(Math.random() * pool.length)];
      return { move: pick.move, analysis, deliberateSlip: true };
    }
  }

  // Vary the play without playing badly: squaring the random draw makes the top
  // candidates much likelier than the ones scraping the edge of the window.
  const candidates = scores.filter((entry) => bestScore - entry.score <= level.window);
  const roll = Math.random() * Math.random();
  const pick = candidates[Math.floor(roll * candidates.length)] || scores[0];
  return { move: pick.move, analysis, deliberateSlip: false };
}

export function chooseEngineMove(state, levelId) {
  const level = levelById(levelId);
  return pickFromAnalysis(analyzePosition(state, { maxDepth: level.depth, timeLimitMs: level.timeMs }), level);
}

export async function chooseEngineMoveAsync(state, levelId) {
  const level = levelById(levelId);
  const analysis = await analyzePositionAsync(state, { maxDepth: level.depth, timeLimitMs: level.timeMs });
  return pickFromAnalysis(analysis, level);
}
