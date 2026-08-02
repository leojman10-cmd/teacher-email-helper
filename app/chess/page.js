'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  WHITE, BLACK, KING, QUEEN, ROOK, BISHOP, KNIGHT, PAWN,
  colorOf, typeOf, squareName,
} from './lib/engine.js';
import { formatScore, describeAdvantage, LESSONS, RANKS } from './lib/coach.js';
import { useCoachGame } from './lib/useCoachGame.js';

const GLYPH = {
  [KING]: '♚', [QUEEN]: '♛', [ROOK]: '♜', [BISHOP]: '♝', [KNIGHT]: '♞', [PAWN]: '♟',
};

const RANKS_DESC = [7, 6, 5, 4, 3, 2, 1, 0];
const FILES_ASC = [0, 1, 2, 3, 4, 5, 6, 7];

function Piece({ piece }) {
  if (!piece) return null;
  return (
    <span className={`piece ${colorOf(piece) === WHITE ? 'white' : 'black'}`}>
      {GLYPH[typeOf(piece)]}
    </span>
  );
}

export default function ChessCoachPage() {
  const game = useCoachGame();
  const {
    state, nodes, status, humanColor, legal, opening, lastMove, thinking,
    playMove, needsPromotion, humanToMove, hint, requestHint, undo, resign, newGame,
    lastReview, tips, threats, showThreats, setShowThreats, coachMode, setCoachMode,
    pendingBlunder, keepMove, retryMove, opponentSlip, liveSummary,
    level, setLevel, levels, levelInfo, rank, suggestion, report, setReport,
    progress, resetProgress,
  } = game;

  const [selected, setSelected] = useState(null);
  const [promotion, setPromotion] = useState(null);
  const [flipManual, setFlipManual] = useState(null);
  const [viewIndex, setViewIndex] = useState(null);
  const [showRanks, setShowRanks] = useState(false);

  const flipped = flipManual === null ? humanColor === BLACK : flipManual;
  const liveIndex = nodes.length - 1;
  const browsing = viewIndex !== null && viewIndex !== liveIndex;
  const viewNode = nodes[browsing ? viewIndex : liveIndex];
  const boardState = viewNode.state;

  useEffect(() => { setViewIndex(null); setSelected(null); }, [nodes.length]);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') { setSelected(null); setPromotion(null); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const targets = useMemo(() => {
    if (selected === null || browsing) return new Map();
    const map = new Map();
    for (const move of legal) {
      if (move.from !== selected) continue;
      map.set(move.to, Boolean(move.captured) || move.ep);
    }
    return map;
  }, [selected, legal, browsing]);

  const threatSquares = useMemo(() => new Set(threats.map((t) => t.square)), [threats]);

  const onSquareClick = useCallback((sq) => {
    if (browsing || !humanToMove || thinking) return;
    const piece = boardState.board[sq];

    if (selected !== null && targets.has(sq)) {
      if (needsPromotion(selected, sq)) setPromotion({ from: selected, to: sq });
      else playMove(selected, sq);
      setSelected(null);
      return;
    }
    if (piece && colorOf(piece) === humanColor) {
      setSelected(sq === selected ? null : sq);
      return;
    }
    setSelected(null);
  }, [browsing, humanToMove, thinking, boardState, selected, targets, needsPromotion, playMove, humanColor]);

  const checkedKingSquare = useMemo(() => {
    if (browsing || !game.inCheck) return null;
    return boardState.kings[boardState.turn];
  }, [browsing, game.inCheck, boardState]);

  const ranks = flipped ? [...RANKS_DESC].reverse() : RANKS_DESC;
  const files = flipped ? [...FILES_ASC].reverse() : FILES_ASC;

  const reviewToShow = browsing ? viewNode.review : (pendingBlunder ? null : lastReview);
  const statusText = status
    ? describeStatus(status, humanColor)
    : thinking === 'engine' ? 'Opponent is thinking…'
      : thinking === 'coach' ? 'Coach is checking your move…'
        : thinking === 'hint' ? 'Looking for the best move…'
          : humanToMove ? 'Your move' : 'Waiting…';

  return (
    <main className="chess-page">
      <div className="chess-shell">
        <header className="chess-header">
          <div>
            <h1>Chess Coach</h1>
            <p className="subtitle">
              Every move you play gets graded and explained. Play, read the feedback, repeat.
            </p>
          </div>
          <div className="header-controls">
            <select
              className="btn"
              value={level}
              onChange={(event) => setLevel(Number(event.target.value))}
              title={levelInfo.blurb}
            >
              {levels.map((l) => (
                <option key={l.id} value={l.id}>{`Level ${l.id} · ${l.name}`}</option>
              ))}
            </select>
            <button className="btn" onClick={() => newGame(humanColor)}>New game</button>
            <button className="btn" onClick={() => newGame(humanColor === WHITE ? BLACK : WHITE)}>
              Switch sides
            </button>
          </div>
        </header>

        <div className="chess-layout">
          <section className="board-wrap">
            {browsing && (
              <div className="viewing-banner">
                <span>Reviewing move {viewIndex} of {liveIndex}. The board is paused.</span>
                <button className="btn subtle" onClick={() => setViewIndex(null)}>Back to game</button>
              </div>
            )}

            <div className={`board${browsing ? ' viewing' : ''}`}>
              {ranks.flatMap((rank_) => files.map((file) => {
                const sq = rank_ * 16 + file;
                const piece = boardState.board[sq];
                const isDark = (rank_ + file) % 2 === 0;
                const isTarget = targets.has(sq);
                const classes = ['square'];
                if (isDark) classes.push('dark');
                if (!browsing && humanToMove) classes.push('playable');
                if (viewNode.move && (viewNode.move.from === sq || viewNode.move.to === sq)) classes.push('last-move');
                if (sq === selected) classes.push('selected');
                if (sq === checkedKingSquare) classes.push('check-square');
                if (hint && !browsing && hint.from === sq) classes.push('hint-from');
                if (hint && !browsing && hint.level >= 2 && hint.to === sq) classes.push('hint-to');

                return (
                  <div
                    key={sq}
                    className={classes.join(' ')}
                    data-square={squareName(sq)}
                    onClick={() => onSquareClick(sq)}
                    role="button"
                    tabIndex={-1}
                    aria-label={`${squareName(sq)}${piece ? ` ${GLYPH[typeOf(piece)]}` : ' empty'}`}
                  >
                    {isTarget && <span className={`move-dot${targets.get(sq) ? ' capture' : ''}`} />}
                    <Piece piece={piece} />
                    {showThreats && !browsing && threatSquares.has(sq) && <span className="threat-flag">⚠️</span>}
                    {file === (flipped ? 7 : 0) && <span className="coords rank">{rank_ + 1}</span>}
                    {rank_ === (flipped ? 7 : 0) && (
                      <span className="coords file">{String.fromCharCode(97 + file)}</span>
                    )}
                  </div>
                );
              }))}
            </div>

            <div className="board-status">
              <span className={`turn-pill${thinking ? ' thinking' : ''}`}>
                <span className="dot" />
                {statusText}
              </span>
              {opening && !status && <span>{opening.name}</span>}
            </div>

            <div className="board-buttons">
              <button className="btn" onClick={requestHint} disabled={!humanToMove || Boolean(thinking)}>
                {hint ? 'Bigger hint' : 'Hint'}
              </button>
              <button className="btn" onClick={undo} disabled={nodes.length < 2 || Boolean(thinking)}>
                Take back
              </button>
              <button className="btn" onClick={resign} disabled={nodes.length < 2 || Boolean(status)}>
                Resign
              </button>
              <button
                className={`btn${showThreats ? ' active' : ''}`}
                onClick={() => setShowThreats(!showThreats)}
                title="Flag your pieces that can be captured right now"
              >
                Show threats
              </button>
              <button
                className={`btn${coachMode ? ' active' : ''}`}
                onClick={() => setCoachMode(!coachMode)}
                title="Warn me before a mistake goes through, and let me retry"
              >
                Blunder guard
              </button>
              <button className="btn subtle" onClick={() => setFlipManual(!flipped)}>Flip board</button>
            </div>

            {hint && !browsing && (
              <div className="card">
                <h2>Hint</h2>
                <p style={{ fontSize: 14, lineHeight: 1.5, margin: 0 }}>
                  {hint.level >= 2
                    ? `Play ${hint.san}.`
                    : `Look at the piece on ${squareName(hint.from)}. Press hint again to see the whole move.`}
                </p>
              </div>
            )}
          </section>

          <section className="panel">
            <CoachCard
              review={reviewToShow}
              browsing={browsing}
              opponentSlip={opponentSlip}
              opening={opening}
              humanColor={humanColor}
              thinking={thinking}
            />

            {!status && !browsing && tips.length > 0 && (
              <div className="card">
                <h2>What to think about</h2>
                <ul className="tips-list">
                  {tips.map((tip, index) => (
                    <li key={index} className={tip.urgent ? 'urgent' : ''}>
                      <span className="marker">{tip.urgent ? '⚠' : '•'}</span>
                      <span>{tip.text}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <MoveList
              nodes={nodes}
              activeIndex={browsing ? viewIndex : liveIndex}
              onSelect={setViewIndex}
            />

            <ProgressCard
              rank={rank}
              progress={progress}
              liveSummary={liveSummary}
              suggestion={suggestion}
              onAcceptSuggestion={(next) => setLevel(next)}
              onShowRanks={() => setShowRanks(true)}
              onReset={resetProgress}
            />
          </section>
        </div>
      </div>

      {promotion && (
        <PromotionModal
          color={humanColor}
          onPick={(type) => { playMove(promotion.from, promotion.to, type); setPromotion(null); }}
          onCancel={() => setPromotion(null)}
        />
      )}

      {pendingBlunder && (
        <BlunderModal review={pendingBlunder.review} onKeep={keepMove} onRetry={retryMove} />
      )}

      {report && (
        <ReportModal
          report={report}
          level={level}
          onClose={() => setReport(null)}
          onRematch={() => newGame(humanColor)}
          onSwitch={() => newGame(humanColor === WHITE ? BLACK : WHITE)}
        />
      )}

      {showRanks && <RanksModal current={rank} onClose={() => setShowRanks(false)} />}
    </main>
  );
}

function describeEnding(status) {
  if (status.reason === 'checkmate') return 'Checkmate.';
  if (status.reason === 'resignation') return 'You resigned.';
  return `Draw by ${status.reason}.`;
}

function describeStatus(status, humanColor) {
  if (status.reason === 'checkmate') {
    return status.winner === humanColor ? 'Checkmate — you win!' : 'Checkmate — you lost this one.';
  }
  if (status.reason === 'resignation') return 'You resigned.';
  return `Draw by ${status.reason}.`;
}

function CoachCard({ review, browsing, opponentSlip, opening, humanColor, thinking }) {
  if (!review) {
    return (
      <div className="card">
        <h2>Coach</h2>
        <p style={{ fontSize: 13.5, lineHeight: 1.6, color: '#cfd4dd', margin: 0 }}>
          {thinking === 'coach'
            ? 'Checking that move against every alternative…'
            : opening
              ? `${opening.name}: ${opening.idea}`
              : 'Make a move and I will grade it, tell you what the best move was, and explain why.'}
        </p>
        {opponentSlip && (
          <div className="coach-tip">
            Your opponent just left something loose around <strong>{squareName(opponentSlip.square)}</strong>. There is
            material to win here — find it before you play anything else.
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="card">
      <h2>{browsing ? 'Move review' : 'Your last move'}</h2>
      <span className={`grade-badge tone-${review.grade.tone}`}>
        <span>{review.grade.symbol}</span>
        {review.grade.label}
      </span>
      <p className="coach-headline">{review.headline}</p>
      <ul className="coach-points">
        {review.points.map((point, index) => <li key={index}>{point}</li>)}
      </ul>
      {review.tip && <div className="coach-tip"><strong>Habit to build:</strong> {review.tip}</div>}
      <div className="eval-line">
        <span>Best was {review.bestSan} ({formatScore(review.scoreBest)})</span>
        <span>{describeAdvantage(review.scorePlayed, review.moverColor)}</span>
      </div>
      {opponentSlip && !browsing && (
        <div className="coach-tip">
          They just left something loose around <strong>{squareName(opponentSlip.square)}</strong>. Look for the win.
        </div>
      )}
    </div>
  );
}

function MoveList({ nodes, activeIndex, onSelect }) {
  const rows = [];
  for (let i = 1; i < nodes.length; i += 2) {
    rows.push({ number: Math.ceil(i / 2), white: { node: nodes[i], index: i }, black: nodes[i + 1] ? { node: nodes[i + 1], index: i + 1 } : null });
  }

  return (
    <div className="card">
      <h2>Moves</h2>
      {rows.length === 0 ? (
        <p style={{ fontSize: 13, color: '#9aa3b2', margin: 0 }}>No moves yet.</p>
      ) : (
        <div className="moves">
          {rows.map((row) => (
            <div className="move-row" key={row.number}>
              <span className="no">{row.number}.</span>
              <MoveCell entry={row.white} activeIndex={activeIndex} onSelect={onSelect} />
              <MoveCell entry={row.black} activeIndex={activeIndex} onSelect={onSelect} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function MoveCell({ entry, activeIndex, onSelect }) {
  if (!entry) return <span />;
  const { node, index } = entry;
  const review = node.review;
  return (
    <button
      className={`move-cell${activeIndex === index ? ' active' : ''}`}
      onClick={() => onSelect(index)}
    >
      <span>{node.san}</span>
      {review && <span className={`sym tone-${review.grade.tone}`}>{review.grade.symbol}</span>}
    </button>
  );
}

function ProgressCard({ rank, progress, liveSummary, suggestion, onAcceptSuggestion, onShowRanks, onReset }) {
  const { totals, games } = progress;
  const recent = games.slice(-5);
  const avgAccuracy = recent.length
    ? Math.round(recent.reduce((sum, g) => sum + g.accuracy, 0) / recent.length)
    : null;

  return (
    <div className="card">
      <h2>Your progress</h2>
      <div className="rank-row">
        <span className="rank-name">{rank.rank.name}</span>
        <span className="rank-level">Level {rank.rank.level} · {progress.xp} XP</span>
      </div>
      <div className="xp-bar">
        <div className="xp-fill" style={{ width: `${Math.round(rank.progress * 100)}%` }} />
      </div>
      <p className="focus-line">
        <strong>Focus:</strong> {rank.rank.focus}
        {rank.next && <span style={{ color: '#9aa3b2' }}> · {rank.next.xp - progress.xp} XP to {rank.next.name}</span>}
      </p>

      <div className="stat-grid">
        <div className="stat">
          <div className="value">{totals.wins}/{totals.draws}/{totals.losses}</div>
          <div className="label">W / D / L</div>
        </div>
        <div className="stat">
          <div className="value">{avgAccuracy === null ? '—' : `${avgAccuracy}%`}</div>
          <div className="label">Accuracy (5)</div>
        </div>
        <div className="stat">
          <div className="value">{liveSummary.moves ? `${liveSummary.accuracy}%` : '—'}</div>
          <div className="label">This game</div>
        </div>
      </div>

      {suggestion && (
        <div className="suggestion">
          <span>{suggestion.reason}</span>
          <button className="btn primary" onClick={() => onAcceptSuggestion(suggestion.level)}>
            {suggestion.direction === 'up' ? `Move up to level ${suggestion.level}` : `Drop to level ${suggestion.level}`}
          </button>
        </div>
      )}

      <div className="board-buttons" style={{ marginTop: 14 }}>
        <button className="btn subtle" onClick={onShowRanks}>See all ranks</button>
        <button className="btn subtle" onClick={onReset}>Reset progress</button>
      </div>
    </div>
  );
}

function PromotionModal({ color, onPick, onCancel }) {
  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" onClick={(event) => event.stopPropagation()}>
        <h3>Promote to</h3>
        <p>The queen is right almost every time — pick a knight only when it comes with check or a fork.</p>
        <div className="promo-choices">
          {[QUEEN, ROOK, BISHOP, KNIGHT].map((type) => (
            <button key={type} className="promo-choice" onClick={() => onPick(type)}>
              <span className={colorOf(color | type) === WHITE ? 'piece white' : 'piece black'}>{GLYPH[type]}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function BlunderModal({ review, onKeep, onRetry }) {
  return (
    <div className="modal-backdrop">
      <div className="modal">
        <span className={`grade-badge tone-${review.grade.tone}`}>
          <span>{review.grade.symbol}</span>
          {review.grade.label} spotted
        </span>
        <h3 style={{ marginTop: 12 }}>{review.headline}</h3>
        <ul className="coach-points" style={{ marginTop: 10 }}>
          {review.points.map((point, index) => <li key={index}>{point}</li>)}
        </ul>
        {review.tip && <div className="coach-tip"><strong>Habit to build:</strong> {review.tip}</div>}
        <div className="modal-actions">
          <button className="btn primary" onClick={onRetry}>Take it back and try again</button>
          <button className="btn" onClick={onKeep}>Play it anyway</button>
        </div>
        <p style={{ fontSize: 12, color: '#9aa3b2', marginTop: 12 }}>
          Turn this off with the “Blunder guard” button when you want an honest game.
        </p>
      </div>
    </div>
  );
}

function ReportModal({ report, level, onClose, onRematch, onSwitch }) {
  const { counts } = report;
  const headline = report.result === 'win' ? 'You won!' : report.result === 'draw' ? 'Drawn game.' : 'You lost this one.';

  return (
    <div className="modal-backdrop">
      <div className="modal">
        <h3>{headline}</h3>
        <p>{describeEnding(report.status)} Level {level}.</p>

        <div className="report-grid">
          <div className="stat"><div className="value">{report.accuracy}%</div><div className="label">Accuracy</div></div>
          <div className="stat"><div className="value">{report.acpl}</div><div className="label">Avg loss (cp)</div></div>
          <div className="stat"><div className="value">{counts.blunder || 0}</div><div className="label">Blunders</div></div>
          <div className="stat"><div className="value">{counts.mistake || 0}</div><div className="label">Mistakes</div></div>
          <div className="stat"><div className="value">{(counts.best || 0) + (counts.excellent || 0) + (counts.brilliant || 0)}</div><div className="label">Top moves</div></div>
          <div className="stat"><div className="value">+{report.xp}</div><div className="label">XP earned</div></div>
        </div>

        {report.levelUp && (
          <div className="level-up">
            <strong>New rank: {report.levelUp.name}.</strong> {report.levelUp.focus}
          </div>
        )}

        {report.lessons.length > 0 ? (
          report.lessons.map((lesson) => (
            <div className="lesson" key={lesson.title}>
              <h4>{lesson.title}</h4>
              <p>{lesson.body}</p>
              <div className="drill"><strong>Drill:</strong> {lesson.drill}</div>
            </div>
          ))
        ) : (
          <div className="lesson">
            <h4>{LESSONS.positional.title}</h4>
            <p>Nothing went badly wrong in that game — no recurring mistake to fix. {LESSONS.positional.body}</p>
            <div className="drill"><strong>Drill:</strong> {LESSONS.positional.drill}</div>
          </div>
        )}

        <div className="modal-actions">
          <button className="btn primary" onClick={onRematch}>Play again</button>
          <button className="btn" onClick={onSwitch}>Switch sides</button>
          <button className="btn subtle" onClick={onClose}>Review the moves</button>
        </div>
      </div>
    </div>
  );
}

function RanksModal({ current, onClose }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(event) => event.stopPropagation()}>
        <h3>Ranks</h3>
        <p>XP comes from finishing games — more for winning, playing accurately, avoiding blunders and beating higher levels.</p>
        <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {RANKS.map((r) => (
            <div
              key={r.level}
              className="lesson"
              style={{ marginTop: 0, borderLeftColor: r.level === current.rank.level ? '#7aa2f7' : '#2a2f3a' }}
            >
              <h4>{r.level}. {r.name} <span style={{ color: '#9aa3b2', fontWeight: 400 }}>· {r.xp} XP</span></h4>
              <p style={{ margin: 0 }}>{r.focus}</p>
            </div>
          ))}
        </div>
        <div className="modal-actions">
          <button className="btn primary" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
