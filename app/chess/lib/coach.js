// The coach. Turns raw search output into feedback a club player can act on:
// a grade for every move, a plain-English reason, and a running picture of which
// mistakes keep coming back.

import {
  PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, WHITE,
  colorOf, typeOf, opposite, onBoard, rankOf,
  PIECE_NAME, PIECE_VALUE, squareName, legalMoves, makeMove, unmakeMove,
  cloneState, moveToSan, inCheck,
} from './engine.js';
import { see, isMateScore, mateDistance, MATE_THRESHOLD } from './search.js';
import { gamePhase, materialBalance } from './evaluate.js';

export const GRADES = {
  brilliant: { key: 'brilliant', label: 'Brilliant', symbol: '!!', tone: 'brilliant' },
  best: { key: 'best', label: 'Best move', symbol: '★', tone: 'great' },
  excellent: { key: 'excellent', label: 'Excellent', symbol: '!', tone: 'great' },
  good: { key: 'good', label: 'Good', symbol: '✓', tone: 'good' },
  book: { key: 'book', label: 'Book', symbol: '📖', tone: 'good' },
  forced: { key: 'forced', label: 'Forced', symbol: '=', tone: 'neutral' },
  inaccuracy: { key: 'inaccuracy', label: 'Inaccuracy', symbol: '?!', tone: 'warn' },
  mistake: { key: 'mistake', label: 'Mistake', symbol: '?', tone: 'bad' },
  blunder: { key: 'blunder', label: 'Blunder', symbol: '??', tone: 'awful' },
};

export function pieceWord(piece) {
  return PIECE_NAME[typeOf(piece)];
}

export function formatScore(score) {
  if (isMateScore(score)) {
    const n = mateDistance(score);
    return score > 0 ? `#${n}` : `#-${n}`;
  }
  const pawns = score / 100;
  return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

export function describeAdvantage(scoreForMover, moverColor) {
  const side = moverColor === WHITE ? 'White' : 'Black';
  const other = moverColor === WHITE ? 'Black' : 'White';
  if (isMateScore(scoreForMover)) {
    const n = mateDistance(scoreForMover);
    return scoreForMover > 0 ? `${side} has mate in ${n}` : `${other} has mate in ${n}`;
  }
  const abs = Math.abs(scoreForMover);
  const leader = scoreForMover >= 0 ? side : other;
  if (abs < 40) return 'Dead level';
  if (abs < 110) return `${leader} is slightly better`;
  if (abs < 250) return `${leader} is clearly better`;
  if (abs < 600) return `${leader} is winning material`;
  return `${leader} is completely winning`;
}

export function materialWord(cp) {
  const abs = Math.abs(cp);
  if (abs >= 850) return 'a queen';
  if (abs >= 450) return 'a rook';
  if (abs >= 280) return 'a piece';
  if (abs >= 150) return 'the exchange';
  if (abs >= 90) return 'a pawn';
  return 'material';
}

// ---------------------------------------------------------------------------
// Board inspection helpers
// ---------------------------------------------------------------------------

const OFFSETS = {
  [KNIGHT]: [33, 31, 18, 14, -33, -31, -18, -14],
  [BISHOP]: [17, 15, -17, -15],
  [ROOK]: [16, -16, 1, -1],
  [QUEEN]: [17, 16, 15, 1, -1, -17, -16, -15],
  [KING]: [17, 16, 15, 1, -1, -17, -16, -15],
};

export function attacksFrom(board, sq) {
  const piece = board[sq];
  if (!piece) return [];
  const type = typeOf(piece);
  const color = colorOf(piece);
  const squares = [];

  if (type === PAWN) {
    const dir = color === WHITE ? 16 : -16;
    for (const side of [-1, 1]) {
      const to = sq + dir + side;
      if (onBoard(to)) squares.push(to);
    }
    return squares;
  }

  const sliding = type === BISHOP || type === ROOK || type === QUEEN;
  for (const off of OFFSETS[type]) {
    let to = sq + off;
    while (onBoard(to)) {
      squares.push(to);
      if (board[to] || !sliding) break;
      to += off;
    }
  }
  return squares;
}

// Every capture the opponent of `victimColor` could make, with its exchange value.
// Works even when it is not their turn, which is what powers the threat overlay.
export function threatsAgainst(state, victimColor) {
  const attacker = opposite(victimColor);
  let working = state;
  if (state.turn !== attacker) {
    working = cloneState(state);
    working.turn = attacker;
    working.ep = -1;
    working.undoStack = [];
  }
  const threats = [];
  for (const move of legalMoves(working)) {
    if (!move.captured || colorOf(move.captured) !== victimColor) continue;
    const gain = see(working, move);
    if (gain <= 0) continue;
    threats.push({
      move,
      gain,
      square: move.to,
      victim: move.captured,
      san: moveToSan(working, move),
    });
  }
  threats.sort((a, b) => b.gain - a.gain);
  return threats;
}

export function biggestThreat(state, victimColor) {
  return threatsAgainst(state, victimColor)[0] || null;
}

// Does `move` (already played on `state`, i.e. state is the position after it)
// attack two or more valuable enemy pieces from its destination square?
export function detectFork(stateAfter, move) {
  const board = stateAfter.board;
  const piece = board[move.to];
  if (!piece) return null;
  const victimColor = opposite(colorOf(piece));
  const targets = [];
  for (const sq of attacksFrom(board, move.to)) {
    const target = board[sq];
    if (!target || colorOf(target) !== victimColor) continue;
    const type = typeOf(target);
    if (type === KING) { targets.push({ sq, piece: target }); continue; }
    if (PIECE_VALUE[type] < PIECE_VALUE[typeOf(piece)]) continue;
    // Only count it if actually winnable.
    const pseudo = { from: move.to, to: sq, piece, captured: target, promo: 0, ep: false, castle: null, double: false };
    if (see(stateAfter, pseudo) > 0 || type === QUEEN || type === ROOK) targets.push({ sq, piece: target });
  }
  return targets.length >= 2 ? { targets, by: piece, from: move.to } : null;
}

export function developedCount(state, color) {
  const homeRank = color === WHITE ? 0 : 7;
  let developed = 0;
  for (let sq = 0; sq < 128; sq++) {
    if (!onBoard(sq)) continue;
    const p = state.board[sq];
    if (!p || colorOf(p) !== color) continue;
    const t = typeOf(p);
    if ((t === KNIGHT || t === BISHOP) && rankOf(sq) !== homeRank) developed++;
  }
  return developed;
}

export function hasCastled(sanHistory, color) {
  const moves = sanHistory.filter((_, i) => (i % 2 === 0) === (color === WHITE));
  return moves.some((san) => san.startsWith('O-O'));
}

function centrePawns(state, color) {
  const centre = ['d4', 'e4', 'd5', 'e5'];
  let count = 0;
  for (const name of centre) {
    const sq = (name.charCodeAt(1) - 49) * 16 + (name.charCodeAt(0) - 97);
    const p = state.board[sq];
    if (p && colorOf(p) === color && typeOf(p) === PAWN) count++;
  }
  return count;
}

function isDevelopingMove(state, move) {
  const type = typeOf(move.piece);
  if (type !== KNIGHT && type !== BISHOP) return false;
  const homeRank = colorOf(move.piece) === WHITE ? 0 : 7;
  return rankOf(move.from) === homeRank && rankOf(move.to) !== homeRank;
}

function attacksCentre(move) {
  const centreSquares = [51, 52, 67, 68]; // d4 e4 d5 e5 in 0x88
  return centreSquares.includes(move.to);
}

// ---------------------------------------------------------------------------
// Grading
// ---------------------------------------------------------------------------

const THRESHOLDS = [
  { max: 10, grade: GRADES.best },
  { max: 30, grade: GRADES.excellent },
  { max: 70, grade: GRADES.good },
  { max: 140, grade: GRADES.inaccuracy },
  { max: 300, grade: GRADES.mistake },
  { max: Infinity, grade: GRADES.blunder },
];

export function gradeFromLoss(lossCp, { onlyMove = false, alreadyLost = false, inBook = false } = {}) {
  if (onlyMove) return GRADES.forced;
  if (inBook && lossCp <= 70) return GRADES.book;
  // Don't pile on when the game is already decided — the lesson has been learned.
  const scaled = alreadyLost ? lossCp / 2 : lossCp;
  return THRESHOLDS.find((t) => scaled <= t.max).grade;
}

// ---------------------------------------------------------------------------
// The main review routine
// ---------------------------------------------------------------------------

/**
 * @param stateBefore  position with the mover to move (not mutated permanently)
 * @param move         the move that was played
 * @param stateAfter   position after the move (opponent to move)
 * @param analysisBefore  result of analyzePosition(stateBefore)
 * @param opening      book entry matched so far, or null
 */
export function reviewMove({ stateBefore, move, san, stateAfter, analysisBefore, opening, sanHistory = [] }) {
  const moverColor = colorOf(move.piece);
  const entries = analysisBefore.moves;
  const bestEntry = entries[0];
  const playedEntry = entries.find((e) => e.move.from === move.from && e.move.to === move.to
    && (e.move.promo || 0) === (move.promo || 0)) || { move, score: bestEntry.score };

  const scoreBest = bestEntry.score;
  const scorePlayed = playedEntry.score;
  const lossCp = Math.max(0, scoreBest - scorePlayed);
  const onlyMove = entries.length === 1;
  const alreadyLost = scoreBest < -600;
  const inBook = Boolean(opening) && sanHistory.length <= opening.moves.split(' ').length;

  const grade = gradeFromLoss(lossCp, { onlyMove, alreadyLost, inBook });
  const bestSan = moveToSan(stateBefore, bestEntry.move);
  const isBest = bestEntry.move.from === move.from && bestEntry.move.to === move.to;

  const review = {
    san,
    grade,
    lossCp,
    scoreBest,
    scorePlayed,
    bestSan,
    bestMove: bestEntry.move,
    isBest,
    depth: analysisBefore.depth,
    moverColor,
    headline: '',
    points: [],
    theme: null,
    opening: opening || null,
  };

  // What the opponent can take now. Used for grading and for the explanation, so
  // it is computed once here and handed down.
  const threatsNow = threatsAgainst(stateAfter, moverColor);
  const worstThreat = threatsNow[0] || null;

  // A sacrifice the engine agrees with: they can win material on the square you
  // just moved to, and you are still doing well. That deserves better than "best".
  if (isBest && lossCp === 0 && !alreadyLost) {
    const counter = threatsNow.find((t) => t.square === move.to);
    if (counter && counter.gain >= 200 && scorePlayed >= 60) review.grade = GRADES.brilliant;
  }

  // Leaving a whole piece en prise is a blunder in anyone's language, even when the
  // engine's evaluation swing is smaller than the usual blunder threshold.
  const hangsAPiece = worstThreat && worstThreat.gain >= 200
    && !(biggestThreat(stateBefore, moverColor)?.gain >= worstThreat.gain);
  if (hangsAPiece && lossCp >= 120 && !alreadyLost
    && ['inaccuracy', 'mistake'].includes(review.grade.key)) {
    review.grade = GRADES.blunder;
  }

  const badMove = ['inaccuracy', 'mistake', 'blunder'].includes(review.grade.key);
  if (badMove) explainMistake(review, { stateBefore, move, stateAfter, bestEntry, scorePlayed, scoreBest, moverColor, threatsNow });
  else explainGoodMove(review, { stateBefore, move, stateAfter, moverColor, opening, sanHistory, isBest });

  return review;
}

function explainMistake(review, { stateBefore, move, stateAfter, bestEntry, scorePlayed, scoreBest, moverColor, threatsNow }) {
  const points = [];
  const them = moverColor === WHITE ? 'Black' : 'White';
  let theme = 'positional';

  // Walking into mate is the headline whatever else is going on.
  if (scorePlayed < -MATE_THRESHOLD && scoreBest > -MATE_THRESHOLD) {
    review.headline = `${review.san} allows mate in ${mateDistance(scorePlayed)}.`;
    theme = 'king-safety';
  } else if (scoreBest > MATE_THRESHOLD && scorePlayed < MATE_THRESHOLD) {
    review.headline = `You had forced mate here — ${review.bestSan} mates in ${mateDistance(scoreBest)}.`;
    theme = 'missed-tactic';
  }

  // 1. Did the move put the piece somewhere it can simply be taken?
  const threats = threatsNow || threatsAgainst(stateAfter, moverColor);
  const onMovedPiece = threats.find((t) => t.square === move.to);
  const elsewhere = threats.find((t) => t.square !== move.to);

  if (onMovedPiece && onMovedPiece.gain >= 90) {
    const word = pieceWord(stateAfter.board[move.to] || move.piece);
    points.push(`Your ${word} on ${squareName(move.to)} can just be taken: ${them} plays ${onMovedPiece.san} and wins ${materialWord(onMovedPiece.gain)}.`);
    if (!review.headline) review.headline = `${review.san} hangs your ${word}.`;
    theme = 'hanging-piece';
  } else if (elsewhere && elsewhere.gain >= 90) {
    const word = pieceWord(elsewhere.victim);
    points.push(`That left your ${word} on ${squareName(elsewhere.square)} undefended — ${them} plays ${elsewhere.san} and wins ${materialWord(elsewhere.gain)}.`);
    if (!review.headline) review.headline = `${review.san} leaves your ${word} hanging.`;
    theme = 'hanging-piece';
  }

  // 2. Was the move itself a losing capture?
  if (move.captured && theme !== 'hanging-piece') {
    const exchange = see(stateBefore, move);
    if (exchange < -60) {
      points.push(`The capture on ${squareName(move.to)} loses material — ${squareName(move.to)} is defended, so the trade costs you about ${materialWord(exchange)}.`);
      if (!review.headline) review.headline = `${review.san} loses material to the recapture.`;
      theme = 'bad-trade';
    }
  }

  // 3. What does the opponent get to do now?
  const replyFork = findForkingReply(stateAfter);
  if (replyFork) {
    points.push(`${them} answers with ${replyFork.san}, forking ${replyFork.description}.`);
    if (!review.headline) review.headline = `${review.san} runs into ${replyFork.san}.`;
    theme = theme === 'positional' ? 'allowed-tactic' : theme;
  }

  // 4. What you missed.
  const bestMove = bestEntry.move;
  const bestIsCapture = Boolean(bestMove.captured);
  if (scoreBest > MATE_THRESHOLD) {
    points.push(`${review.bestSan} forces mate in ${mateDistance(scoreBest)}.`);
    theme = 'missed-tactic';
  } else if (bestIsCapture && see(stateBefore, bestMove) >= 90) {
    points.push(`${review.bestSan} was free material — ${squareName(bestMove.to)} was not properly defended.`);
    if (!review.headline) review.headline = `You missed ${review.bestSan}: there was free material on ${squareName(bestMove.to)}.`;
    theme = 'missed-tactic';
  } else if (bestMove.castle) {
    points.push(`${review.bestSan} was better: castling tucks the king away and connects the rooks.`);
    theme = 'king-safety';
  } else {
    const threatBefore = biggestThreat(stateBefore, moverColor);
    if (threatBefore && threatBefore.gain >= 90) {
      points.push(`Your ${pieceWord(threatBefore.victim)} on ${squareName(threatBefore.square)} was already attacked — ${review.bestSan} was the way to deal with it.`);
      theme = theme === 'positional' ? 'hanging-piece' : theme;
    } else {
      points.push(`${review.bestSan} was stronger here (${formatScore(scoreBest)} against ${formatScore(scorePlayed)}).`);
    }
  }

  if (!review.headline) {
    review.headline = `${review.san} gives up about ${(review.lossCp / 100).toFixed(1)} pawns of advantage.`;
  }
  review.points = points;
  review.theme = theme;
  review.tip = TIPS[theme] || null;
}

function explainGoodMove(review, { stateBefore, move, stateAfter, moverColor, opening, sanHistory, isBest }) {
  const points = [];
  const them = moverColor === WHITE ? 'Black' : 'White';

  if (review.grade.key === 'book' && opening) {
    review.headline = `${opening.name}.`;
    points.push(opening.idea);
    review.points = points;
    review.theme = 'opening';
    return;
  }

  if (move.captured) {
    const exchange = see(stateBefore, move);
    if (exchange >= 90) points.push(`Good — that wins ${materialWord(exchange)}.`);
    else if (exchange >= 0) points.push('A fair trade: you come out even or better on the exchange.');
  }

  if (move.castle) points.push('King safety sorted, and the rook joins the game. Almost always worth doing early.');
  if (isDevelopingMove(stateBefore, move)) points.push('A developing move — every piece you bring out makes your whole position stronger.');
  if (typeOf(move.piece) === PAWN && attacksCentre(move)) points.push('Taking space in the centre. Central pawns cramp the opponent and open lines for your pieces.');

  // Did the move rescue something that was hanging?
  const threatBefore = biggestThreat(stateBefore, moverColor);
  const threatAfter = threatsAgainst(stateAfter, moverColor);
  if (threatBefore && threatBefore.gain >= 90 && !threatAfter.some((t) => t.gain >= threatBefore.gain - 20)) {
    points.push(`That dealt with the threat to your ${pieceWord(threatBefore.victim)} on ${squareName(threatBefore.square)}.`);
  }

  // Did it create a threat of its own?
  const ourThreats = threatsAgainst(stateAfter, opposite(moverColor));
  const newThreat = ourThreats[0];
  if (newThreat && newThreat.gain >= 90) {
    points.push(`It also threatens ${newThreat.san}, winning ${materialWord(newThreat.gain)} — see if ${them} spots it.`);
  }

  const fork = detectFork(stateAfter, move);
  if (fork) {
    points.push(`Nice: your ${pieceWord(fork.by)} now hits ${fork.targets.map((t) => `the ${pieceWord(t.piece)} on ${squareName(t.sq)}`).join(' and ')}.`);
  }

  if (inCheck(stateAfter) && points.length === 0) {
    points.push('Check. Just make sure a check is actually doing something — pushing the king somewhere it wants to go helps them, not you.');
  }

  if (!points.length) {
    points.push(isBest
      ? 'The engine picks the same move. Nothing to fix here.'
      : `Perfectly reasonable — only ${(review.lossCp / 100).toFixed(2)} pawns behind ${review.bestSan}.`);
  }

  review.headline = isBest ? `${review.san} is the best move.` : `${review.san} is fine.`;
  review.points = points;
  review.theme = 'solid';
}

function findForkingReply(stateAfter) {
  // Cheap tactical peek: does any single opponent reply fork two valuable targets?
  const working = stateAfter;
  for (const reply of legalMoves(working)) {
    makeMove(working, reply);
    const fork = detectFork(working, reply);
    let description = null;
    if (fork) {
      const hitsKing = fork.targets.some((t) => typeOf(t.piece) === KING);
      const valuable = fork.targets.filter((t) => typeOf(t.piece) !== KING);
      if (hitsKing && valuable.length) {
        description = `your king and the ${pieceWord(valuable[0].piece)} on ${squareName(valuable[0].sq)}`;
      } else if (valuable.length >= 2) {
        description = `your ${pieceWord(valuable[0].piece)} on ${squareName(valuable[0].sq)} and ${pieceWord(valuable[1].piece)} on ${squareName(valuable[1].sq)}`;
      }
    }
    unmakeMove(working);
    if (description) {
      const san = moveToSan(working, reply);
      return { move: reply, san, description };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Standing advice: what to think about in this position, right now
// ---------------------------------------------------------------------------

export function positionalTips(state, color, sanHistory) {
  const tips = [];
  const phase = gamePhase(state);
  const moveNumber = state.fullmove;
  const isTurn = state.turn === color;
  const threats = threatsAgainst(state, color);

  if (threats.length && threats[0].gain >= 90) {
    const t = threats[0];
    tips.push({
      urgent: true,
      text: `Careful: your ${pieceWord(t.victim)} on ${squareName(t.square)} is hanging (${t.san} wins ${materialWord(t.gain)}). Defend it, move it, or make a bigger threat.`,
    });
  }

  // Only worth pointing out on your own turn — otherwise they move first and it is gone.
  const ourChances = isTurn ? threatsAgainst(state, opposite(color)) : [];
  if (ourChances.length && ourChances[0].gain >= 90) {
    tips.push({ urgent: false, text: `There is free material on the board for you — look hard at ${squareName(ourChances[0].square)}.` });
  }

  if (phase > 0.75 && moveNumber <= 15) {
    const developed = developedCount(state, color);
    const castled = hasCastled(sanHistory, color);
    if (developed < 3) {
      tips.push({
        urgent: false,
        text: `${developed === 1 ? 'Only 1 of your 4 minor pieces is' : `Only ${developed} of your 4 minor pieces are`} out. Knights and bishops first — rooks and the queen come later.`,
      });
    }
    if (!castled && moveNumber >= 6) tips.push({ urgent: false, text: 'Get castled. A king in the centre is the single most common reason club games fall apart.' });
    if (centrePawns(state, color) === 0 && moveNumber >= 4) tips.push({ urgent: false, text: 'You have no pawn in the centre. Whoever controls d4/e4/d5/e5 usually controls the game.' });
  } else if (phase > 0.35) {
    tips.push({ urgent: false, text: 'Middlegame checklist: which of your pieces is doing the least? Improve that one. Open files belong to rooks.' });
  } else {
    tips.push({ urgent: false, text: 'Endgame: activate your king — it is a fighting piece now — and push passed pawns.' });
  }

  const balance = materialBalance(state) * (color === WHITE ? 1 : -1);
  if (balance >= 200) tips.push({ urgent: false, text: 'You are up material. Trade pieces (not pawns) — every trade makes your extra material count for more.' });
  else if (balance <= -200) tips.push({ urgent: false, text: 'You are down material. Avoid trades, keep pieces on, and create complications where they can go wrong.' });

  return tips.slice(0, 3);
}

// ---------------------------------------------------------------------------
// Lessons, themes and progression
// ---------------------------------------------------------------------------

export const TIPS = {
  'hanging-piece': 'Before every move, ask: after I play this, what can be captured? Scan your undefended pieces first.',
  'missed-tactic': 'Look at every check, capture and threat before deciding. Tactics live in forcing moves.',
  'bad-trade': 'Count the defenders before you capture. If they have one more defender than you have attackers, the capture loses.',
  'king-safety': 'Castle early, keep the pawns in front of your king where they are, and count attackers around it.',
  'allowed-tactic': "Check your opponent's forcing replies — knight forks and discovered attacks appear out of nowhere.",
  positional: 'Improve your worst-placed piece and fight for open files and the centre.',
};

export const LESSONS = {
  'hanging-piece': {
    title: 'Stop leaving pieces en prise',
    body: 'This is the number one rating-killer below 1600, and it is pure habit, not talent. After you pick a move, pause and do a blunder-check: list every piece of yours that the opponent attacks, and make sure each one is defended or moving.',
    drill: 'Turn on "Show threats" for a few games. Once you can predict the highlights before flipping it on, turn it off.',
  },
  'missed-tactic': {
    title: 'Find the forcing moves first',
    body: 'Strong players scan checks, captures and threats — in that order — before anything else. Most tactics you miss are only one or two moves deep; you did not lack calculation, you just never looked.',
    drill: 'Each turn, name every check and capture you have before you touch a piece. It takes ten seconds and finds most tactics.',
  },
  'bad-trade': {
    title: 'Count before you capture',
    body: 'A capture is only good if you win the exchange sequence. Count your attackers on the square and their defenders, and remember to count from the least valuable piece up.',
    drill: 'Before any capture, say the whole sequence out loud: "I take, they take, I take..." and add up the material.',
  },
  'king-safety': {
    title: 'Look after your king',
    body: 'Castle by about move ten unless you have a concrete reason not to. Do not push the pawns in front of your castled king without a purpose, and when your opponent aims three pieces at your king, defend before you counterattack.',
    drill: 'Ask every move: how many pieces are attacking the area around my king versus defending it?',
  },
  'allowed-tactic': {
    title: 'Ask what they threaten',
    body: 'After every opponent move, answer one question before you plan anything: what does that move attack? Half of all club-level blunders are answers to a threat the player never noticed.',
    drill: 'Say the threat out loud after each of their moves. If there is none, say "no threat" — then plan freely.',
  },
  positional: {
    title: 'Improve your worst piece',
    body: 'When there is no tactic, find the piece doing the least work and give it a better square. Rooks want open files, knights want protected outposts, bishops want long open diagonals.',
    drill: 'Name your worst piece every move. Over a game you will find several free improvements.',
  },
  opening: {
    title: 'Opening principles beat memorisation',
    body: 'Control the centre, develop knights and bishops toward it, castle, then connect your rooks. You do not need theory to get a good position — you need to do those four things before your opponent does.',
    drill: 'Play the first eight moves with only those four goals in mind, then check the coach for what the opening was called.',
  },
};

export const RANKS = [
  { level: 1, name: 'Pawn Pusher', xp: 0, focus: 'Finish games without hanging pieces.' },
  { level: 2, name: 'Piece Counter', xp: 120, focus: 'Blunder-check every move before you play it.' },
  { level: 3, name: 'Tactician in Training', xp: 300, focus: 'Scan checks, captures and threats each turn.' },
  { level: 4, name: 'Solid Club Player', xp: 550, focus: 'Castle early and keep your king safe.' },
  { level: 5, name: 'Positional Thinker', xp: 900, focus: 'Improve your worst piece when there is no tactic.' },
  { level: 6, name: 'Sharp Attacker', xp: 1350, focus: 'Build threats with more than one piece at a time.' },
  { level: 7, name: 'Endgame Grinder', xp: 1900, focus: 'Activate the king and create passed pawns.' },
  { level: 8, name: 'Calculating Machine', xp: 2600, focus: 'Calculate forcing lines to the end before committing.' },
  { level: 9, name: 'Strategist', xp: 3400, focus: 'Play for long-term structural advantages.' },
  { level: 10, name: 'Coach Slayer', xp: 4400, focus: 'Beat the top level with 90% accuracy.' },
];

export function rankFor(xp) {
  let current = RANKS[0];
  for (const rank of RANKS) if (xp >= rank.xp) current = rank;
  const next = RANKS.find((r) => r.xp > xp) || null;
  const span = next ? next.xp - current.xp : 1;
  const into = next ? xp - current.xp : 1;
  return { rank: current, next, progress: Math.max(0, Math.min(1, into / span)) };
}

// Maps average centipawn loss to a friendly accuracy percentage.
export function accuracyFromAcpl(acpl) {
  if (!Number.isFinite(acpl)) return 0;
  const value = 103 * Math.exp(-0.0045 * acpl) - 3;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function summariseGame(reviews) {
  const counts = { best: 0, excellent: 0, good: 0, book: 0, forced: 0, inaccuracy: 0, mistake: 0, blunder: 0, brilliant: 0 };
  const themes = {};
  let totalLoss = 0;
  let graded = 0;

  for (const review of reviews) {
    counts[review.grade.key] = (counts[review.grade.key] || 0) + 1;
    if (review.grade.key !== 'forced') {
      totalLoss += Math.min(review.lossCp, 1000);
      graded++;
    }
    if (review.theme && review.theme !== 'solid' && review.theme !== 'opening') {
      themes[review.theme] = (themes[review.theme] || 0) + 1;
    }
  }

  const acpl = graded ? Math.round(totalLoss / graded) : 0;
  const topThemes = Object.entries(themes).sort((a, b) => b[1] - a[1]).map(([theme, count]) => ({ theme, count }));

  return {
    counts,
    acpl,
    accuracy: accuracyFromAcpl(acpl),
    moves: reviews.length,
    topThemes,
    lessons: topThemes.slice(0, 2).map(({ theme }) => LESSONS[theme]).filter(Boolean),
  };
}

export function xpForGame({ result, accuracy, levelId, blunders }) {
  const base = result === 'win' ? 60 : result === 'draw' ? 35 : 20;
  const accuracyBonus = Math.round(accuracy / 2);
  const levelBonus = levelId * 6;
  const cleanBonus = blunders === 0 ? 30 : 0;
  return Math.max(5, base + accuracyBonus + levelBonus + cleanBonus - blunders * 4);
}

// Suggests moving up or down a level based on the last few games.
export function recommendLevel(history, currentLevel) {
  const recent = history.slice(-3);
  if (recent.length < 3) return null;
  const avgAccuracy = recent.reduce((sum, g) => sum + g.accuracy, 0) / recent.length;
  const wins = recent.filter((g) => g.result === 'win').length;
  const blunders = recent.reduce((sum, g) => sum + g.blunders, 0);

  if (wins >= 2 && avgAccuracy >= 80 && currentLevel < 6) {
    return { direction: 'up', level: currentLevel + 1, reason: `You have won ${wins} of your last 3 at ${avgAccuracy.toFixed(0)}% accuracy. Time to move up.` };
  }
  if (wins === 0 && blunders >= 8 && currentLevel > 1) {
    return { direction: 'down', level: currentLevel - 1, reason: 'Lots of blunders and no wins lately. Drop a level and rebuild confidence — you learn more from games you can win.' };
  }
  return null;
}
