'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  WHITE, BLACK, START_FEN, createState, cloneState, makeMove, legalMoves, moveToSan,
  gameStatus, opposite, inCheck,
} from './engine.js';
import { analyzePositionAsync, chooseEngineMoveAsync, levelById, LEVELS } from './search.js';
import {
  reviewMove, summariseGame, positionalTips, threatsAgainst, rankFor, xpForGame,
  recommendLevel, GRADES,
} from './coach.js';
import { identifyOpening } from './openings.js';

const STORAGE_KEY = 'chess-coach.progress.v1';
const COACH_DEPTH = 4;
const COACH_TIME_MS = 900;

const emptyProgress = () => ({ xp: 0, games: [], totals: { wins: 0, draws: 0, losses: 0, blunders: 0, moves: 0 } });

function loadProgress() {
  if (typeof window === 'undefined') return emptyProgress();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyProgress();
    const parsed = JSON.parse(raw);
    return { ...emptyProgress(), ...parsed, totals: { ...emptyProgress().totals, ...(parsed.totals || {}) } };
  } catch {
    return emptyProgress();
  }
}

function saveProgress(progress) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    /* storage full or blocked — progress just won't persist */
  }
}

export function useCoachGame() {
  const [humanColor, setHumanColor] = useState(WHITE);
  const [level, setLevel] = useState(3);
  const [coachMode, setCoachMode] = useState(true);
  const [showThreats, setShowThreats] = useState(false);

  const [nodes, setNodes] = useState(() => [{ state: createState(START_FEN), san: null, move: null, review: null }]);
  const [thinking, setThinking] = useState(null); // 'coach' | 'engine' | 'hint'
  const [pendingBlunder, setPendingBlunder] = useState(null);
  const [hint, setHint] = useState(null);
  const [opponentSlip, setOpponentSlip] = useState(null);
  const [report, setReport] = useState(null);
  const [resigned, setResigned] = useState(false);
  const [progress, setProgress] = useState(emptyProgress);
  const [progressLoaded, setProgressLoaded] = useState(false);

  const generation = useRef(0);
  const busy = useRef(false);
  const endHandled = useRef(null);
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;

  useEffect(() => {
    setProgress(loadProgress());
    setProgressLoaded(true);
  }, []);

  const current = nodes[nodes.length - 1];
  const state = current.state;
  const sanHistory = useMemo(() => nodes.slice(1).map((n) => n.san), [nodes]);
  const naturalStatus = useMemo(() => gameStatus(state), [state]);
  const status = useMemo(() => (
    resigned && !naturalStatus
      ? { result: humanColor === WHITE ? '0-1' : '1-0', reason: 'resignation', winner: opposite(humanColor) }
      : naturalStatus
  ), [resigned, naturalStatus, humanColor]);
  const turn = state.turn;
  const humanToMove = turn === humanColor && !status && !pendingBlunder;

  const opening = useMemo(() => identifyOpening(sanHistory), [sanHistory]);

  const legal = useMemo(() => (status ? [] : legalMoves(state)), [state, status]);

  const threats = useMemo(() => {
    if (!showThreats || status) return [];
    return threatsAgainst(state, humanColor);
  }, [state, showThreats, humanColor, status]);

  const tips = useMemo(() => {
    if (status) return [];
    return positionalTips(state, humanColor, sanHistory);
  }, [state, humanColor, sanHistory, status]);

  const humanReviews = useMemo(
    () => nodes.filter((n) => n.review && n.review.moverColor === humanColor).map((n) => n.review),
    [nodes, humanColor],
  );

  const liveSummary = useMemo(() => summariseGame(humanReviews), [humanReviews]);
  const rank = useMemo(() => rankFor(progress.xp), [progress.xp]);
  const suggestion = useMemo(() => recommendLevel(progress.games, level), [progress.games, level]);

  const lastReview = useMemo(() => {
    for (let i = nodes.length - 1; i >= 0; i--) {
      if (nodes[i].review && nodes[i].review.moverColor === humanColor) return nodes[i].review;
    }
    return null;
  }, [nodes, humanColor]);

  // --- engine turn ---------------------------------------------------------

  const runEngineMove = useCallback(async (fromNodes, options = {}) => {
    const { color = humanColor, levelId = level } = options;
    const myGeneration = generation.current;
    const node = fromNodes[fromNodes.length - 1];
    if (gameStatus(node.state)) return;

    setThinking('engine');
    const working = cloneState(node.state);
    const { move } = await chooseEngineMoveAsync(working, levelId);
    if (myGeneration !== generation.current) return;
    if (!move) { setThinking(null); return; }

    const before = node.state;
    const san = moveToSan(cloneState(before), move);
    const after = cloneState(before);
    makeMove(after, move);

    const nextNodes = [...fromNodes, { state: after, san, move, review: null }];
    setNodes(nextNodes);

    // Did they leave something loose? That is a teaching moment, not a giveaway.
    const chances = threatsAgainst(after, opposite(color));
    setOpponentSlip(chances.length && chances[0].gain >= 150
      ? { square: chances[0].square, gain: chances[0].gain }
      : null);
    setThinking(null);
  }, [level, humanColor]);

  // --- human turn ----------------------------------------------------------

  const applyHumanMove = useCallback(async (move) => {
    if (busy.current) return;
    busy.current = true;
    const myGeneration = generation.current;
    const baseNodes = nodesRef.current;
    const node = baseNodes[baseNodes.length - 1];
    const before = node.state;

    setHint(null);
    setOpponentSlip(null);
    setThinking('coach');

    const san = moveToSan(cloneState(before), move);
    const after = cloneState(before);
    makeMove(after, move);

    const analysisBefore = await analyzePositionAsync(cloneState(before), {
      maxDepth: COACH_DEPTH, timeLimitMs: COACH_TIME_MS,
    });
    if (myGeneration !== generation.current) { busy.current = false; return; }

    const historyWithMove = [...baseNodes.slice(1).map((n) => n.san), san];
    const review = reviewMove({
      stateBefore: cloneState(before),
      move,
      san,
      stateAfter: cloneState(after),
      analysisBefore,
      opening: identifyOpening(historyWithMove),
      sanHistory: historyWithMove,
    });

    const nextNodes = [...baseNodes, { state: after, san, move, review }];
    setNodes(nextNodes);
    setThinking(null);
    busy.current = false;

    const seriousMistake = review.grade.key === 'blunder' || review.grade.key === 'mistake';
    if (coachMode && seriousMistake) {
      setPendingBlunder({ review, nodes: nextNodes, baseNodes });
      return;
    }
    if (!gameStatus(after)) await runEngineMove(nextNodes);
  }, [coachMode, runEngineMove]);

  const playMove = useCallback((from, to, promo = 0) => {
    if (!humanToMove || thinking) return false;
    const candidates = legal.filter((m) => m.from === from && m.to === to);
    if (!candidates.length) return false;
    const move = promo ? candidates.find((m) => m.promo === promo) : candidates[0];
    if (!move) return false;
    applyHumanMove(move);
    return true;
  }, [humanToMove, thinking, legal, applyHumanMove]);

  const needsPromotion = useCallback((from, to) => {
    const candidates = legal.filter((m) => m.from === from && m.to === to);
    return candidates.length > 1 && candidates.every((m) => m.promo);
  }, [legal]);

  // --- blunder guard -------------------------------------------------------

  const keepMove = useCallback(async () => {
    const pending = pendingBlunder;
    setPendingBlunder(null);
    if (!pending) return;
    if (!gameStatus(pending.nodes[pending.nodes.length - 1].state)) {
      await runEngineMove(pending.nodes);
    }
  }, [pendingBlunder, runEngineMove]);

  const retryMove = useCallback(() => {
    const pending = pendingBlunder;
    setPendingBlunder(null);
    if (!pending) return;
    generation.current++;
    setNodes(pending.baseNodes);
    setHint(null);
  }, [pendingBlunder]);

  // --- hints, undo, new game ----------------------------------------------

  const requestHint = useCallback(async () => {
    if (!humanToMove || thinking) return;
    const myGeneration = generation.current;
    setThinking('hint');
    const analysis = await analyzePositionAsync(cloneState(state), { maxDepth: COACH_DEPTH, timeLimitMs: COACH_TIME_MS });
    if (myGeneration !== generation.current) return;
    setThinking(null);
    if (!analysis.moves.length) return;
    const best = analysis.moves[0].move;
    setHint((previous) => ({
      from: best.from,
      to: best.to,
      move: best,
      san: moveToSan(cloneState(state), best),
      level: previous && previous.from === best.from ? 2 : 1,
    }));
  }, [humanToMove, thinking, state]);

  const resign = useCallback(() => {
    if (nodesRef.current.length < 2) return;
    setResigned(true);
  }, []);

  const undo = useCallback(() => {
    generation.current++;
    busy.current = false;
    endHandled.current = null;
    setResigned(false);
    setPendingBlunder(null);
    setHint(null);
    setOpponentSlip(null);
    setThinking(null);
    setNodes((previous) => {
      // Step back to the last position where it is the human's turn again.
      let next = previous;
      while (next.length > 1) {
        next = next.slice(0, -1);
        if (next[next.length - 1].state.turn === humanColor) break;
      }
      return next;
    });
  }, [humanColor]);

  const newGame = useCallback((color = humanColor, startLevel = level) => {
    generation.current++;
    busy.current = false;
    endHandled.current = null;
    const fresh = [{ state: createState(START_FEN), san: null, move: null, review: null }];
    setResigned(false);
    setHumanColor(color);
    setLevel(startLevel);
    setNodes(fresh);
    setPendingBlunder(null);
    setHint(null);
    setOpponentSlip(null);
    setReport(null);
    setThinking(null);
    if (color === BLACK) {
      // Engine opens as White.
      setTimeout(() => runEngineMove(fresh, { color, levelId: startLevel }), 250);
    }
  }, [humanColor, level, runEngineMove]);

  // --- end of game ---------------------------------------------------------

  // Scoring a finished game must happen exactly once, so it is keyed on the final
  // position rather than left to a state updater (which React may run twice).
  useEffect(() => {
    if (!status || !progressLoaded) return;
    const token = `${nodes.length}:${status.reason}:${status.result}`;
    if (endHandled.current === token) return;
    endHandled.current = token;

    const summary = summariseGame(humanReviews);
    const result = status.winner === null ? 'draw' : (status.winner === humanColor ? 'win' : 'loss');
    const blunders = summary.counts.blunder || 0;
    const xp = xpForGame({ result, accuracy: summary.accuracy, levelId: level, blunders });

    const gameRecord = {
      result,
      accuracy: summary.accuracy,
      acpl: summary.acpl,
      blunders,
      mistakes: summary.counts.mistake || 0,
      level,
      moves: summary.moves,
      themes: summary.topThemes,
      reason: status.reason,
    };

    const beforeRank = rankFor(progress.xp).rank.level;
    const updated = {
      xp: progress.xp + xp,
      games: [...progress.games, gameRecord].slice(-30),
      totals: {
        wins: progress.totals.wins + (result === 'win' ? 1 : 0),
        draws: progress.totals.draws + (result === 'draw' ? 1 : 0),
        losses: progress.totals.losses + (result === 'loss' ? 1 : 0),
        blunders: progress.totals.blunders + blunders,
        moves: progress.totals.moves + summary.moves,
      },
    };
    setProgress(updated);
    saveProgress(updated);

    const afterRank = rankFor(updated.xp).rank;
    setReport({ ...summary, result, status, xp, levelUp: afterRank.level > beforeRank ? afterRank : null });
  }, [status, nodes.length, humanReviews, humanColor, level, progress, progressLoaded]);

  const resetProgress = useCallback(() => {
    const fresh = emptyProgress();
    setProgress(fresh);
    saveProgress(fresh);
  }, []);

  return {
    // position
    state, nodes, sanHistory, status, turn, humanColor, legal, opening,
    inCheck: !status && inCheck(state),
    lastMove: current.move,
    // interaction
    playMove, needsPromotion, humanToMove, thinking,
    hint, requestHint, undo, resign, newGame, setHumanColor,
    // coach
    lastReview, tips, threats, showThreats, setShowThreats,
    coachMode, setCoachMode, pendingBlunder, keepMove, retryMove,
    opponentSlip, liveSummary,
    // progression
    level, setLevel, levels: LEVELS, levelInfo: levelById(level),
    progress, rank, suggestion, report, setReport, resetProgress, progressLoaded,
    GRADES,
  };
}
