// A small opening book. Not for move selection — purely so the coach can name what
// you are playing and tell you the idea behind it while you are still in known territory.

const BOOK = [
  { moves: 'e4', name: "King's Pawn Opening", idea: 'Grabs the centre and opens lines for the bishop and queen. The most direct way to fight for the middle of the board.' },
  { moves: 'd4', name: "Queen's Pawn Opening", idea: 'Takes the centre with a pawn that is already defended by the queen. Usually leads to slower, more strategic play than 1.e4.' },
  { moves: 'c4', name: 'English Opening', idea: 'Fights for d5 from the side. Flexible: you decide on your central setup later.' },
  { moves: 'Nf3', name: 'Réti Opening', idea: 'Develops first and keeps every central pawn option open.' },

  { moves: 'e4 e5', name: 'Open Game', idea: 'Both sides stake a claim in the centre. Expect fast development and early tactics.' },
  { moves: 'e4 e5 Nf3', name: "King's Knight Opening", idea: 'Develops with a threat — the knight hits e5 straight away.' },
  { moves: 'e4 e5 Nf3 Nc6', name: 'Open Game', idea: 'Black defends e5 with a developing move. Textbook opening play from both sides.' },
  { moves: 'e4 e5 Nf3 Nc6 Bb5', name: 'Ruy López', idea: 'Pressures the knight that defends e5. One of the oldest and most respected openings.' },
  { moves: 'e4 e5 Nf3 Nc6 Bc4', name: 'Italian Game', idea: 'Bishop eyes f7, the weakest square in the black camp. Great opening for learning attacking play.' },
  { moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5', name: 'Giuoco Piano', idea: 'The "quiet game". Both bishops aim at the weak f-pawns; build up before you strike.' },
  { moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6', name: 'Two Knights Defence', idea: 'Black ignores the threat to f7 and counterattacks e4. Sharp lines follow.' },
  { moves: 'e4 e5 Nf3 Nc6 d4', name: 'Scotch Game', idea: 'Opens the centre immediately. Good if you like clear, forcing play.' },
  { moves: 'e4 e5 Nf3 Nf6', name: 'Petrov Defence', idea: 'Counterattack instead of defence. Solid, and slightly drawish at high level.' },
  { moves: 'e4 e5 Nc3', name: 'Vienna Game', idea: 'Develops and supports a later f4 push.' },
  { moves: 'e4 e5 Bc4', name: "Bishop's Opening", idea: 'Straight at f7. Often transposes into the Italian.' },
  { moves: 'e4 e5 f4', name: "King's Gambit", idea: 'Offers a pawn to rip open the f-file and seize the centre. Fun, risky, not for the faint-hearted.' },

  { moves: 'e4 c5', name: 'Sicilian Defence', idea: 'Black trades a wing pawn for a centre pawn and plays for a win with the black pieces. The most popular answer to 1.e4.' },
  { moves: 'e4 c5 Nf3 d6', name: 'Sicilian, Najdorf territory', idea: 'Black builds a small but rock-solid centre and prepares queenside counterplay.' },
  { moves: 'e4 c5 Nf3 Nc6', name: 'Sicilian, Old Sicilian', idea: 'Develops with pressure on d4 before committing the pawns.' },
  { moves: 'e4 c5 Nf3 e6', name: 'Sicilian, Paulsen', idea: 'Flexible setup that keeps the d-pawn free to go to d5 in one go.' },
  { moves: 'e4 c5 c3', name: 'Sicilian, Alapin', idea: 'Prepares d4 with pawn support. A calm, very playable anti-Sicilian.' },
  { moves: 'e4 e6', name: 'French Defence', idea: 'Solid, but the light-squared bishop can get stuck behind the pawn chain. Free it early.' },
  { moves: 'e4 c6', name: 'Caro-Kann Defence', idea: 'Like the French, but Black develops the light-squared bishop before locking the centre. Very sound.' },
  { moves: 'e4 d5', name: 'Scandinavian Defence', idea: 'Immediate central strike. Simple to learn, but the black queen comes out early and can be chased.' },
  { moves: 'e4 d6', name: 'Pirc Defence', idea: 'Lets White build a big centre, then attacks it with pieces. Requires accurate play.' },
  { moves: 'e4 Nf6', name: 'Alekhine Defence', idea: 'Provokes White into overextending, then hits the advanced pawns.' },
  { moves: 'e4 g6', name: 'Modern Defence', idea: 'Fianchetto first, worry about the centre later.' },

  { moves: 'd4 d5', name: 'Closed Game', idea: 'Symmetrical and solid. Play usually revolves around the c4 and e4 breaks.' },
  { moves: 'd4 d5 c4', name: "Queen's Gambit", idea: 'Not a real gambit — you can always win the pawn back. Offers a wing pawn to deflect the d5 defender.' },
  { moves: 'd4 d5 c4 e6', name: "Queen's Gambit Declined", idea: 'Rock solid. The cost is a passive light-squared bishop, so plan how to develop it.' },
  { moves: 'd4 d5 c4 c6', name: 'Slav Defence', idea: 'Defends d5 while keeping the c8 bishop free — the main reason people prefer it to the QGD.' },
  { moves: 'd4 d5 c4 dxc4', name: "Queen's Gambit Accepted", idea: "Grabbing the pawn is fine, but don't try to hold it. Give it back and develop." },
  { moves: 'd4 Nf6', name: 'Indian Defence', idea: 'Controls e4 with a piece instead of a pawn, keeping options open.' },
  { moves: 'd4 Nf6 c4 e6', name: 'Indian Defence', idea: 'Heading for the Nimzo-Indian or Queen\'s Indian — flexible, high-quality systems.' },
  { moves: 'd4 Nf6 c4 e6 Nc3 Bb4', name: 'Nimzo-Indian Defence', idea: 'Pins the knight and fights for e4 with pieces. One of the best defences ever devised.' },
  { moves: 'd4 Nf6 c4 g6', name: "King's Indian / Grünfeld", idea: 'Fianchetto and let White take the centre — then blow it up with c5 or e5.' },
  { moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6', name: "King's Indian Defence", idea: 'Black castles and attacks on the kingside while White expands on the queenside. Double-edged race.' },
  { moves: 'd4 Nf6 c4 g6 Nc3 d5', name: 'Grünfeld Defence', idea: 'Invites a huge white centre and then chips away at it. Very concrete.' },
  { moves: 'd4 f5', name: 'Dutch Defence', idea: 'Aggressive kingside play, at the cost of weakening the king a little.' },
  { moves: 'd4 e6', name: 'Horwitz Defence', idea: 'Flexible move order that can transpose to the French or Queen\'s Gambit Declined.' },
];

// Longest matching prefix wins, so the deepest known line is the one that gets named.
export function identifyOpening(sanMoves) {
  const played = sanMoves.join(' ');
  let best = null;
  for (const entry of BOOK) {
    if (played === entry.moves || played.startsWith(`${entry.moves} `)) {
      if (!best || entry.moves.length > best.moves.length) best = entry;
    }
  }
  return best;
}

// How many plies of the named line have been followed.
export function bookDepth(entry) {
  return entry ? entry.moves.split(' ').length : 0;
}
