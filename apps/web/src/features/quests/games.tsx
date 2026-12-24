/* The eight mini-games. Each only collects an answer; the server judges it. */
import { useEffect, useRef, useState } from "react";
import {
  arrangeHolds,
  findCell,
  markerAt,
  move,
  pressLight,
  stars,
  verifyAnswer,
  type ArrangeRule,
  type Direction,
  type QuestGame,
} from "@frostbound/contracts";

type Props<G extends QuestGame["game"]> = {
  play: Extract<QuestGame, { game: G }>;
  onSubmit: (answer: unknown) => void;
};

const Submit = ({
  disabled,
  onClick,
}: {
  disabled?: boolean;
  onClick: () => void;
}) => (
  <button
    type="button"
    className="fb-quest__submit"
    disabled={disabled}
    onClick={onClick}
  >
    Hand it in
  </button>
);

function Sort({ play, onSubmit }: Props<"sort">) {
  const [chosen, setChosen] = useState<(number | null)[]>(() =>
    play.items.map(() => null),
  );
  return (
    <>
      <ul className="fb-quest__list">
        {play.items.map(([label], i) => (
          <li key={label}>
            <span>{label}</span>
            <span role="group" aria-label={label}>
              {play.bins.map((bin, b) => (
                <button
                  key={bin}
                  type="button"
                  aria-pressed={chosen[i] === b}
                  onClick={() =>
                    setChosen(chosen.map((c, j) => (j === i ? b : c)))
                  }
                >
                  {bin}
                </button>
              ))}
            </span>
          </li>
        ))}
      </ul>
      <Submit
        disabled={chosen.includes(null)}
        onClick={() => onSubmit(chosen)}
      />
    </>
  );
}

function Sequence({ play, onSubmit }: Props<"sequence">) {
  const [shown, setShown] = useState<number | null>(null);
  const [entered, setEntered] = useState<number[] | null>(null);
  useEffect(() => {
    if (shown === null) return;
    const timer = setTimeout(() => {
      if (shown + 1 < play.sequence.length) setShown(shown + 1);
      else {
        setShown(null);
        setEntered([]);
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [play, shown]);

  if (entered === null)
    return (
      <>
        <p className="fb-quest__stage" aria-live="assertive">
          {shown === null ? (
            "?"
          ) : (
            <span key={shown}>{play.symbols[play.sequence[shown]!]}</span>
          )}
        </p>
        <button
          type="button"
          className="fb-quest__submit"
          disabled={shown !== null}
          onClick={() => setShown(0)}
        >
          Show me
        </button>
      </>
    );
  return (
    <>
      <p className="fb-quest__note">
        {play.reverse ? "Now backwards: " : "Your turn: "}
        {entered.map((s) => play.symbols[s]).join(" ")}
      </p>
      <div className="fb-quest__row">
        {play.symbols.map((symbol, i) => (
          <button
            key={symbol}
            type="button"
            disabled={entered.length >= play.sequence.length}
            onClick={() => setEntered([...entered, i])}
          >
            {symbol}
          </button>
        ))}
        <button type="button" onClick={() => setEntered(entered.slice(0, -1))}>
          Undo
        </button>
      </div>
      <Submit
        disabled={entered.length !== play.sequence.length}
        onClick={() => onSubmit(entered)}
      />
    </>
  );
}

function Pick({ play, onSubmit }: Props<"pick">) {
  const [counts, setCounts] = useState(() => play.items.map(() => 0));
  const total = play.items.reduce((sum, [, v], i) => sum + v * counts[i]!, 0);
  const pieces = counts.reduce((sum, n) => sum + n, 0);
  const change = (i: number, by: number) =>
    setCounts(counts.map((n, j) => (j === i ? n + by : n)));
  return (
    <>
      <ul className="fb-quest__list">
        {play.items.map(([label, value, max], i) => (
          <li key={label}>
            <span>
              {label} · {value} {play.unit}
              {play.must.includes(i) ? " (needed)" : ""}
            </span>
            <span>
              <button
                type="button"
                aria-label={`Remove ${label}`}
                disabled={!counts[i]}
                onClick={() => change(i, -1)}
              >
                −
              </button>
              <output>{counts[i]}</output>
              <button
                type="button"
                aria-label={`Add ${label}`}
                disabled={counts[i]! >= max || pieces >= play.maxPieces}
                onClick={() => change(i, 1)}
              >
                +
              </button>
            </span>
          </li>
        ))}
      </ul>
      <p className="fb-quest__note" aria-live="polite">
        {total} of {play.target} {play.unit} · {pieces}/{play.maxPieces} items
      </p>
      <Submit
        disabled={total !== play.target}
        onClick={() => onSubmit(counts)}
      />
    </>
  );
}

function Pairs({ play, onSubmit }: Props<"pairs">) {
  const [turns, setTurns] = useState<number[]>([]);
  const [up, setUp] = useState<number[]>([]);
  const found = new Set<number>();
  for (let i = 0; i < turns.length; i += 2) {
    const [a, b] = [turns[i]!, turns[i + 1]!];
    if (play.cards[a] === play.cards[b]) found.add(a).add(b);
  }
  useEffect(() => {
    if (up.length < 2) return;
    const timer = setTimeout(() => {
      setUp([]);
      setTurns((all) => [...all, ...up]);
    }, 700);
    return () => clearTimeout(timer);
  }, [up]);
  const done = found.size === play.cards.length;
  const spent = turns.length / 2 >= play.maxTurns && !done;
  return (
    <>
      <div className="fb-quest__grid" style={{ "--cols": 4 } as object}>
        {play.cards.map((face, i) => {
          const open = up.includes(i) || found.has(i);
          return (
            <button
              key={i}
              type="button"
              aria-label={open ? face : `Card ${i + 1}, face down`}
              data-card={open ? "face" : "back"}
              data-found={found.has(i) ? "true" : undefined}
              disabled={open || spent || up.length === 2}
              onClick={() => setUp([...up, i])}
            >
              {open ? face : "❄"}
            </button>
          );
        })}
      </div>
      <p className="fb-quest__note" aria-live="polite">
        Turn {turns.length / 2} of {play.maxTurns}
      </p>
      {spent && (
        <button
          type="button"
          className="fb-quest__submit"
          onClick={() => setTurns([])}
        >
          Out of turns: start again
        </button>
      )}
      <Submit disabled={!done} onClick={() => onSubmit(turns)} />
    </>
  );
}

function Lights({ play, onSubmit }: Props<"lights">) {
  const start = () =>
    Array.from(
      { length: play.size * play.size },
      (_, i) => !play.dark.includes(i),
    );
  const [board, setBoard] = useState(start);
  const [presses, setPresses] = useState<number[]>([]);
  return (
    <>
      <div className="fb-quest__grid" style={{ "--cols": play.size } as object}>
        {board.map((lit, i) => (
          <button
            key={i}
            type="button"
            className={lit ? "is-lit" : undefined}
            aria-label={`Lamp ${i + 1}, ${lit ? "lit" : "dark"}`}
            disabled={presses.length >= play.maxMoves}
            onClick={() => {
              setBoard(pressLight(board, i, play.size));
              setPresses([...presses, i]);
            }}
          >
            {lit ? "💡" : "·"}
          </button>
        ))}
      </div>
      <p className="fb-quest__note">
        {presses.length} of {play.maxMoves} presses
      </p>
      <button
        type="button"
        onClick={() => {
          setBoard(start());
          setPresses([]);
        }}
      >
        Start again
      </button>
      <Submit
        disabled={!board.every(Boolean)}
        onClick={() => onSubmit(presses)}
      />
    </>
  );
}

const ARROWS: [Direction, string, string][] = [
  ["U", "↑", "ArrowUp"],
  ["L", "←", "ArrowLeft"],
  ["D", "↓", "ArrowDown"],
  ["R", "→", "ArrowRight"],
];

function Path({ play, onSubmit }: Props<"path">) {
  const [route, setRoute] = useState("");
  let at = findCell(play.map, "S");
  const left = new Set(stars(play.map));
  for (const step of route) {
    const next = move(play.map, at, step as Direction, play.ice);
    next.passed.forEach((cell) => left.delete(cell));
    at = next.at;
  }
  const step = (d: Direction) => {
    if (route.length < play.maxMoves) setRoute(route + d);
  };
  return (
    <div
      onKeyDown={(event) => {
        const arrow = ARROWS.find(([, , key]) => key === event.key);
        if (!arrow) return;
        event.preventDefault();
        step(arrow[0]);
      }}
    >
      <div
        className="fb-quest__map"
        style={{ "--cols": play.map[0]!.length } as object}
        role="img"
        aria-label={`You are at column ${at[0] + 1}, row ${at[1] + 1}. ${left.size} left to collect.`}
      >
        {play.map.flatMap((line, y) =>
          [...line].map((mark, x) => (
            <span key={`${x},${y}`} data-wall={mark === "#" || undefined}>
              {at[0] === x && at[1] === y
                ? "⛄"
                : left.has(`${x},${y}`)
                  ? "❄️"
                  : mark === "E"
                    ? "🏁"
                    : ""}
            </span>
          )),
        )}
      </div>
      <p className="fb-quest__note">
        {route.length} of {play.maxMoves} moves
        {play.ice ? " · icy: you slide until something stops you" : ""}
      </p>
      <div className="fb-quest__row">
        {ARROWS.map(([d, arrow]) => (
          <button
            key={d}
            type="button"
            aria-label={`Move ${arrow}`}
            onClick={() => step(d)}
          >
            {arrow}
          </button>
        ))}
        <button type="button" onClick={() => setRoute("")}>
          Start again
        </button>
      </div>
      <Submit
        disabled={!verifyAnswer(play, route)}
        onClick={() => onSubmit(route)}
      />
    </div>
  );
}

function Timing({ play, onSubmit }: Props<"timing">) {
  const [started, setStarted] = useState<number | null>(null);
  const [taps, setTaps] = useState<number[]>([]);
  const marker = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (started === null) return;
    let frame = 0;
    const draw = () => {
      const value = markerAt(performance.now() - started, play.periodMs);
      if (marker.current) marker.current.style.left = `${value * 100}%`;
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [play, started]);
  // Count hits exactly as the server will.
  let hits = 0;
  while (verifyAnswer({ ...play, hits: hits + 1, maxMisses: 99 }, taps)) hits++;
  const lost = taps.length - hits > play.maxMisses;
  const won = hits >= play.hits && !lost;
  return (
    <>
      <div className="fb-quest__meter">
        <span
          className="fb-quest__zone"
          style={{
            left: `${play.zone[0] * 100}%`,
            width: `${(play.zone[1] - play.zone[0]) * 100}%`,
          }}
        />
        <span className="fb-quest__marker" ref={marker} />
      </div>
      <p className="fb-quest__note" aria-live="polite">
        {hits}/{play.hits} hits · {taps.length - hits}/{play.maxMisses} misses
      </p>
      <button
        type="button"
        className="fb-quest__tap"
        disabled={won}
        onPointerDown={(event) => {
          event.preventDefault();
          if (started === null || lost) {
            setTaps([]);
            setStarted(performance.now());
          } else setTaps([...taps, Math.round(performance.now() - started)]);
        }}
        onKeyDown={(event) => {
          if (event.key !== " " && event.key !== "Enter") return;
          event.preventDefault();
          if (event.repeat) return;
          if (started === null || lost) {
            setTaps([]);
            setStarted(performance.now());
          } else setTaps([...taps, Math.round(performance.now() - started)]);
        }}
      >
        {started === null ? "Start" : lost ? "Missed: start again" : "Tap!"}
      </button>
      <Submit disabled={!won} onClick={() => onSubmit(taps)} />
    </>
  );
}

export function ruleText(rule: ArrangeRule, pieces: string[]): string {
  const a = pieces[rule.a]!;
  switch (rule.kind) {
    case "touch":
      return `${a} sits next to ${pieces[rule.b]}.`;
    case "apart":
      return `${a} does not sit next to ${pieces[rule.b]}.`;
    case "edge":
      return `${a} is on the outer edge.`;
    case "corner":
      return `${a} is in a corner.`;
    case "row":
      return `${a} is in row ${rule.row + 1}.`;
    case "column":
      return `${a} is in column ${rule.column + 1}.`;
    case "leftOf":
      return `${a} is further left than ${pieces[rule.b]}.`;
  }
}

function Arrange({ play, onSubmit }: Props<"arrange">) {
  const [cells, setCells] = useState<(number | null)[]>(() =>
    play.pieces.map(() => null),
  );
  const [holding, setHolding] = useState(0);
  const complete = !cells.includes(null);
  const place = (cell: number) => {
    const next = cells.map((c, i) =>
      i === holding ? cell : c === cell ? null : c,
    );
    setCells(next);
    const free = next.indexOf(null);
    if (free >= 0) setHolding(free);
  };
  return (
    <>
      <div className="fb-quest__row" role="group" aria-label="Pieces">
        {play.pieces.map((piece, i) => (
          <button
            key={piece}
            type="button"
            aria-pressed={holding === i}
            onClick={() => setHolding(i)}
          >
            {piece}
          </button>
        ))}
      </div>
      <div className="fb-quest__grid" style={{ "--cols": play.cols } as object}>
        {Array.from({ length: play.cols * play.rows }, (_, cell) => {
          const piece = play.pieces[cells.indexOf(cell)];
          return (
            <button
              key={cell}
              type="button"
              aria-label={`Row ${Math.floor(cell / play.cols) + 1}, column ${(cell % play.cols) + 1}: ${piece ?? "empty"}`}
              onClick={() => place(cell)}
            >
              {piece ?? ""}
            </button>
          );
        })}
      </div>
      <ul className="fb-quest__rules">
        {play.rules.map((rule, i) => (
          <li
            key={i}
            data-held={
              (complete &&
                arrangeHolds(rule, cells as number[], play.cols, play.rows)) ||
              undefined
            }
          >
            {ruleText(rule, play.pieces)}
          </li>
        ))}
      </ul>
      <Submit
        disabled={!complete || !verifyAnswer(play, cells)}
        onClick={() => onSubmit(cells)}
      />
    </>
  );
}

export function MiniGame({
  play,
  onSubmit,
}: {
  play: QuestGame;
  onSubmit: (answer: unknown) => void;
}) {
  switch (play.game) {
    case "sort":
      return <Sort play={play} onSubmit={onSubmit} />;
    case "sequence":
      return <Sequence play={play} onSubmit={onSubmit} />;
    case "pick":
      return <Pick play={play} onSubmit={onSubmit} />;
    case "pairs":
      return <Pairs play={play} onSubmit={onSubmit} />;
    case "lights":
      return <Lights play={play} onSubmit={onSubmit} />;
    case "path":
      return <Path play={play} onSubmit={onSubmit} />;
    case "timing":
      return <Timing play={play} onSubmit={onSubmit} />;
    case "arrange":
      return <Arrange play={play} onSubmit={onSubmit} />;
  }
}
