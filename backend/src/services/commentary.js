// Each outcome has safe phrases that don't assume a shot direction, fielder or location.
// The LLM combines an opening with a fact from the delivery. Cache by normalized outcome.
const phrases = {
  0: ['Dot ball', 'No run', 'Nothing added'],
  1: ['A single', 'One run', 'Just the one'],
  2: ['Two runs', 'A pair of runs', 'Two to the total'],
  3: ['Three runs', 'A triple', 'Three to the total'],
  4: ['Four', 'A boundary for four', 'Four runs'],
  6: ['Six', 'A maximum', 'Six runs'],
  W: ['Bowled', 'Wicket', 'Out bowled'],
  WD: ['Wide', 'A wide delivery', 'Wide ball'],
  NB: ['No-ball', 'An illegal delivery', 'No-ball called'],
};
function endings(outcome) {
  if (outcome === 'W') return ['BOWLER removes BATTER', 'BATTER is bowled by BOWLER'];
  if (outcome === 'WD' || outcome === 'NB')
    return ['BOWLER concedes an extra', 'another delivery for BOWLER'];
  if (outcome === '0') return ['BOWLER keeps BATTER quiet', 'BATTER gets nothing off BOWLER'];
  return ['BATTER adds to the total off BOWLER', 'BATTER scores off BOWLER'];
}
export function renderLine(template, ball) {
  return template.replaceAll('BATTER', ball.batter).replaceAll('BOWLER', ball.bowler);
}
export function localLine(ball) {
  return renderLine(phrases[ball.outcome][0] + '! ' + endings(ball.outcome)[0] + '.', ball);
}
export function createWriter(model) {
  const cache = new Map(),
    pending = new Map(),
    retryAt = new Map();
  async function compose(ball) {
    const openings = phrases[ball.outcome],
      clauses = endings(ball.outcome);
    const prompt =
      'Write one cricket commentary line for a delivery. Compose the line from the allowed phrases, keeping the placeholders BATTER and BOWLER unchanged. Use the delivery data only.';
    const context = {
      runs: ball.runs,
      extras: ball.extras,
      isWicket: ball.isWicket,
      outcome: ball.outcome,
    };
    const raw = await model.complete(
      prompt,
      'Delivery: ' +
        JSON.stringify(context) +
        '\nChoose one opening: ' +
        openings.join(' | ') +
        '\nChoose one ending: ' +
        clauses.join(' | ') +
        '\nCombine one opening and one ending exactly, in the format "opening! ending." Return only the resulting sentence.\nCommentary:',
      55
    );
    const normalize = (s) =>
      s
        .toLowerCase()
        .replace(/[|.!?,:;"“”\s–—-]+/g, ' ')
        .trim();
    // Small models sometimes return the ending first or repeat a clause.
    // Accept only fully recognized text. Supply the factual opening if omitted.
    const text = normalize(raw);
    for (const opening of openings)
      for (const clause of clauses) {
        const line = opening + '! ' + clause + '.';
        if (text === normalize(line) || text === normalize(clause + ' ' + opening)) return line;
        if (text === normalize(clause) || clauses.some((c) => text === normalize(clause + ' ' + c)))
          return openings[0] + '! ' + clause + '.';
      }
    throw Error('Unverified commentary');
  }
  return async function write(ball) {
    if (model.enabled) {
      const key = ball.outcome;
      if (Date.now() < retryAt.get(key))
        return { commentary: localLine(ball), commentarySource: 'local' };
      try {
        if (!cache.has(key)) {
          if (!pending.has(key))
            pending.set(
              key,
              compose(ball).finally(() => pending.delete(key))
            );
          cache.set(key, await pending.get(key));
        }
        return { commentary: renderLine(cache.get(key), ball), commentarySource: 'llm' };
      } catch {
        retryAt.set(key, Date.now() + 60000);
      }
    }
    return { commentary: localLine(ball), commentarySource: 'local' };
  };
}
