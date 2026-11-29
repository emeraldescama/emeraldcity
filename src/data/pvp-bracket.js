export function generateBracket(ids) {
  const size = 2 ** Math.ceil(Math.log2(ids.length));
  let seeds = [1, 2];
  for (let count = 4; count <= size; count *= 2) {
    seeds = seeds.flatMap(seed => [seed, count + 1 - seed]);
  }
  return { seeds: seeds.map(seed => ids[seed - 1] ?? null), results: {} };
}

export function resolveBracket(bracket) {
  const rounds = [];
  let slots = bracket.seeds.map(id => ({ id, ready: true }));
  let semifinalLosers = [];
  while (slots.length > 1) {
    const round = rounds.length;
    const matches = [];
    const next = [];
    for (let i = 0; i < slots.length; i += 2) {
      const [a, b] = slots.slice(i, i + 2);
      const key = `${round}-${i / 2}`;
      const match = { key, a: a.id, b: b.id, ready: a.ready && b.ready, waitingA: !a.ready, waitingB: !b.ready };
      Object.assign(match, resolveMatch(match, bracket.results[key]));
      matches.push(match);
      next.push({ id: match.winner, ready: Boolean(match.winner) });
    }
    if (matches.length === 2) semifinalLosers = matches.map(match => match.loser);
    rounds.push(matches);
    slots = next;
  }
  const final = rounds.at(-1)[0];
  const participantCount = bracket.seeds.filter(Boolean).length;
  const third = participantCount >= 4 ? {
    key: 'third', a: semifinalLosers[0], b: semifinalLosers[1],
    ready: semifinalLosers.every(Boolean),
  } : null;
  if (third) Object.assign(third, resolveMatch(third, bracket.results.third));
  return { rounds, third, podium: [final.winner, final.loser, third?.winner ?? (participantCount === 3 ? semifinalLosers.find(Boolean) ?? null : null)] };
}

function resolveMatch(match, score) {
  const { a, b, ready } = match;
  if (ready && Boolean(a) !== Boolean(b) && match.key !== 'third') {
    return { winner: a ?? b, loser: null, score: null, bye: true };
  }
  if (ready && a && b && score?.a === a && score?.b === b) {
    return { winner: score.winsA === 2 ? a : b, loser: score.winsA === 2 ? b : a, score, bye: false };
  }
  return { winner: null, loser: null, score: null, bye: false };
}
