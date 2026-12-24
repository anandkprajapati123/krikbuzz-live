import React, { useState } from 'react';
import {
  Activity,
  ArrowRight,
  ChartColumn,
  ListFilter,
  Radio,
  Rows3,
  Target,
  Zap,
} from 'lucide-react';
import { Crest } from './Brand.jsx';

const abbr = ['DEL', 'MUM'];
const colors = ['#6944e6', '#11a8ba'];
const striker = (
  <span className="strike" title="On strike" aria-label="On strike">
    *
  </span>
);
const rate = (player) => (player.balls ? ((player.runs * 100) / player.balls).toFixed(1) : '–');
const total = (card) => card.runs + '/' + card.wickets;
const legal = (n) => Math.floor(n / 6) + '.' + (n % 6);
const labels = {
  0: 'Dot ball',
  1: 'Single',
  2: 'Two runs',
  3: 'Three runs',
  4: 'Four',
  6: 'Six',
  W: 'Wicket',
  WD: 'Wide',
  NB: 'No-ball',
};

function Team({ match, i }) {
  const c = match.cards[i];
  const waiting = match.innings === 1 && i === 1;
  return (
    <div className={'team team' + i}>
      <Crest index={i} />
      <div>
        <div className="team-name">{c.team}</div>
        {waiting ? (
          <div className="waiting">Yet to bat</div>
        ) : (
          <div className="numbers" aria-live="polite" aria-atomic="true">
            <b>{total(c)}</b>
            <span>({c.overs} ov)</span>
          </div>
        )}
      </div>
    </div>
  );
}

export function Hero({ match: m, connection }) {
  const c = m.cards[m.innings - 1];
  return (
    <section className="hero" aria-label="Match summary">
      <div className="hero-top">
        <div className={'signal ' + (connection === 'Live' ? 'on' : '')}>
          <i />
          {connection}
        </div>
        <span>
          DEMO MATCH <b>·</b> T{m.maxOvers} <b>·</b> ROUND {m.roundId}
        </span>
        <span>{m.innings === 1 ? '1ST' : '2ND'} INNINGS</span>
      </div>
      <div className="teams">
        <Team match={m} i={0} />
        <em>VS</em>
        <Team match={m} i={1} />
      </div>
      <div className="stats">
        <div role="status">
          <Target size={17} />
          {m.result ||
            (m.innings === 1
              ? c.team + ' are batting first'
              : 'Mumbai need ' + m.needed + ' from ' + m.ballsLeft + ' balls')}
        </div>
        <div>
          <span>
            CRR <b>{c.runRate.toFixed(2)}</b>
          </span>
          {m.target && (
            <span>
              Target <b>{m.target}</b>
            </span>
          )}
          {m.requiredRate !== null && (
            <span>
              RRR <b>{m.requiredRate.toFixed(2)}</b>
            </span>
          )}
          {!m.target && (
            <span>
              Balls left <b>{m.ballsLeft}</b>
            </span>
          )}
        </div>
      </div>
    </section>
  );
}

function Chip({ outcome }) {
  return (
    <span className={'chip c' + outcome} title={labels[outcome]} aria-label={labels[outcome]}>
      {outcome === '0' ? '•' : outcome}
    </span>
  );
}

export function Current({ match: m, navigate }) {
  const c = m.cards[m.innings - 1];
  const all = m.balls.filter((b) => b.innings === m.innings);
  const over = all.at(-1)?.over || 1;
  const group = all.filter((b) => b.over === over);
  const runs = group.reduce((n, b) => n + b.runs, 0);
  const remaining = 6 - group.filter((b) => b.isLegal).length;
  const playerIds = [c.striker, c.partner].filter((i) => !c.players[i].out);
  return (
    <section className="panel">
      <div className="panel-title">
        <h2>
          <Zap />
          At the crease
        </h2>
        <button className="link" onClick={() => navigate('Scorecard')}>
          Full scorecard <ArrowRight />
        </button>
      </div>
      <table>
        <thead>
          <tr>
            <th>Batter</th>
            <th>R</th>
            <th>B</th>
            <th>4s</th>
            <th>6s</th>
            <th>SR</th>
          </tr>
        </thead>
        <tbody>
          {playerIds.map((i) => (
            <Batter key={i} p={c.players[i]} balls={all} active={c.striker === i && !m.result} />
          ))}
        </tbody>
      </table>
      <div className="over">
        <div className="over-title">
          <b>Over {over}</b>
          <span>
            {runs} {runs === 1 ? 'run' : 'runs'}
          </span>
          {c.freeHit && <span className="free">Free hit</span>}
        </div>
        <div className="chips">
          {group.map((b) => (
            <Chip key={b.seq} outcome={b.outcome} />
          ))}
          {Array.from({ length: remaining }, (_, i) => (
            <span key={'empty' + i} className="blank" />
          ))}
        </div>
      </div>
    </section>
  );
}

function Batter({ p, balls, active }) {
  const count = (value) => balls.filter((b) => b.batter === p.name && b.outcome === value).length;
  return (
    <tr>
      <th scope="row">
        {p.name}
        {active && striker}
        {p.out && <small>bowled</small>}
      </th>
      <td>
        <b>{p.runs}</b>
      </td>
      <td>{p.balls}</td>
      <td>{count('4')}</td>
      <td>{count('6')}</td>
      <td>{rate(p)}</td>
    </tr>
  );
}

export function Scorecard({ match: m }) {
  return m.cards.map((c, i) => {
    const balls = m.balls.filter((b) => b.innings === i + 1);
    const bowlers = [...new Set(balls.map((b) => b.bowler))];
    const waiting = m.innings === 1 && i === 1;
    return (
      <section className="panel scorecard" key={i}>
        <div className="panel-title">
          <h2>
            <Crest index={i} />
            {c.team}
          </h2>
          <b>{waiting ? 'Yet to bat' : total(c) + ' (' + c.overs + ')'}</b>
        </div>
        {!waiting && (
          <>
            <table>
              <thead>
                <tr>
                  <th>Batter</th>
                  <th>R</th>
                  <th>B</th>
                  <th>4s</th>
                  <th>6s</th>
                  <th>SR</th>
                </tr>
              </thead>
              <tbody>
                {c.players.map(
                  (p, j) =>
                    (p.out || j === c.striker || j === c.partner) && (
                      <Batter
                        key={j}
                        p={p}
                        balls={balls}
                        active={m.innings === i + 1 && !m.result && j === c.striker}
                      />
                    )
                )}
              </tbody>
            </table>
            <p className="extras">
              Extras <b>{c.extras}</b> · Wides {balls.filter((b) => b.outcome === 'WD').length} ·
              No-balls {balls.filter((b) => b.outcome === 'NB').length}
            </p>
            {bowlers.length > 0 && (
              <table>
                <thead>
                  <tr>
                    <th>Bowler</th>
                    <th>O</th>
                    <th>R</th>
                    <th>W</th>
                    <th>Econ</th>
                  </tr>
                </thead>
                <tbody>
                  {bowlers.map((name) => {
                    const own = balls.filter((b) => b.bowler === name);
                    const n = own.filter((b) => b.isLegal).length;
                    const r = own.reduce((sum, b) => sum + b.runs, 0);
                    return (
                      <tr key={name}>
                        <th scope="row">{name}</th>
                        <td>{legal(n)}</td>
                        <td>{r}</td>
                        <td>{own.filter((b) => b.isWicket).length}</td>
                        <td>{n ? ((6 * r) / n).toFixed(2) : '–'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </>
        )}
      </section>
    );
  });
}

export function Feed({ match: m, full, navigate }) {
  const [filter, setFilter] = useState('All balls');
  const [side, setSide] = useState('Both');
  const list = [...m.balls]
    .reverse()
    .filter(
      (b) =>
        (!full || side === 'Both' || b.innings === Number(side)) &&
        (filter === 'All balls' ||
          (filter === 'Wickets' && b.isWicket) ||
          (filter === 'Boundaries' && b.runs >= 4))
    );
  const shown = full ? list : list.slice(0, 6);
  return (
    <section className="panel feed">
      <div className="panel-title">
        <h2>
          <Radio />
          Ball by ball
        </h2>
        <div className="filters">
          {full && (
            <select
              aria-label="Filter innings"
              value={side}
              onChange={(e) => setSide(e.target.value)}
            >
              <option value="Both">Both innings</option>
              <option value="1">Delhi</option>
              <option value="2">Mumbai</option>
            </select>
          )}
          <label>
            <ListFilter size={15} />
            <select
              aria-label="Filter deliveries"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option>All balls</option>
              <option>Wickets</option>
              <option>Boundaries</option>
            </select>
          </label>
        </div>
      </div>
      {!shown.length && <p className="empty">No matching deliveries yet.</p>}
      <ol>
        {shown.map((b) => (
          <li key={b.seq}>
            <div className="ball-no">
              <b>
                {b.over - 1}.{b.ball}
              </b>
              <small>{abbr[b.innings - 1]}</small>
            </div>
            <Chip outcome={b.outcome} />
            <div className="detail">
              <b>
                {b.bowler} to {b.batter}
              </b>
              <small>
                {b.commentarySource === 'llm' && <span className="ai-line">AI</span>}
                {b.commentary || labels[b.outcome] + (b.extras ? ' · 1 extra' : '')}
              </small>
            </div>
            <small className="cursor">#{b.seq}</small>
          </li>
        ))}
      </ol>
      {!full && (
        <button className="link more" onClick={() => navigate('Ball by ball')}>
          View all deliveries <ArrowRight />
        </button>
      )}
    </section>
  );
}

export function Graph({ match: m }) {
  const series = Array.from({ length: m.maxOvers }, (_, i) =>
    [1, 2].map((innings) => {
      const balls = m.balls.filter((b) => b.over === i + 1 && b.innings === innings);
      return balls.length ? balls.reduce((sum, b) => sum + b.runs, 0) : null;
    })
  );
  const top = Math.max(20, Math.ceil(Math.max(...series.flat()) / 4) * 4);
  return (
    <section className="panel chart">
      <div className="panel-title">
        <h2>
          <ChartColumn />
          Runs by over
        </h2>
      </div>
      <div className="legend">
        {abbr.map((name, i) => (
          <span key={name}>
            <i style={{ background: colors[i] }} />
            {name}
          </span>
        ))}
      </div>
      <div className="plot">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="line" style={{ bottom: i * 25 + '%' }}>
            <span>{(i * top) / 4}</span>
          </div>
        ))}
        {series.map((pair, i) => (
          <div className="group" key={i}>
            {pair.map(
              (n, j) =>
                n !== null && (
                  <div
                    key={j}
                    className="bar"
                    title={abbr[j] + ', over ' + (i + 1) + ', ' + n + ' runs'}
                    style={{ height: (100 * n) / top + '%', background: colors[j] }}
                  >
                    <b>{n}</b>
                  </div>
                )
            )}
            <span>{i + 1}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function Info({ match: m }) {
  const balls = m.balls.filter((b) => b.innings === m.innings);
  const count = (code) => balls.filter((b) => b.outcome === code).length;
  return (
    <section className="panel info">
      <div className="panel-title">
        <h2>
          <Activity />
          Innings stats
        </h2>
        <small>{abbr[m.innings - 1]}</small>
      </div>
      <dl>
        {[
          ['Fours', count('4')],
          ['Sixes', count('6')],
          ['Dot balls', count('0')],
          ['Extras', count('WD') + count('NB')],
        ].map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <div className="tracking">
        <Rows3 size={16} />
        Latest sequence <b>#{m.seq}</b>
      </div>
    </section>
  );
}
