import React, { useState } from "react";
export const label = (i) => "ABCD"[i];
export const audience = ["East", "West", "Roof", "Salt wall"];
const pixel = (p, k) => {
  const x = p % 3,
    y = Math.floor(p / 3) % 3,
    z = Math.floor(p / 9);
  return [x + 3 * z, y + 3 * z, x + 3 * y, x + y + 5 * z, p][k];
};
export const pose = (a) => a?.map((p, i) => label(i) + " " + p).join(" · ");
export const outcome = (i) =>
  i === -1 ? "Full execution" : "Stall " + label(i);
const ray = (cells, k, p) =>
  cells.flatMap((v, i) => (v != null && pixel(v, k) === p ? [i] : []));
export function Grid({
  cells,
  old = [],
  k,
  start = 0,
  name,
  marked = [],
  selected = [],
  select,
  blocked = [],
}) {
  const width = k === 3 ? 5 : 3;
  return (
    <div className="panel grid">
      <h3>{name || audience[k]}</h3>
      <div
        className="pixels"
        style={{ gridTemplateColumns: "repeat(" + width + ", 1fr)" }}
      >
        {Array.from(
          { length: width * (k === 2 || k === 4 ? 3 : 2) },
          (_, j) => {
            const p = j + start,
              now = ray(cells, k, p),
              before = ray(old, k, p),
              both = [...new Set([...now, ...before])];
            const status = now.length
              ? before.length
                ? "shared"
                : "fresh"
              : before.length
                ? "retained"
                : blocked.includes(p)
                  ? "blocked"
                  : "empty";
            const desc =
              (name || audience[k]) +
              " " +
              p +
              " " +
              status +
              " " +
              now.map(label).join("") +
              (before.length
                ? " previously " + before.map(label).join("")
                : "") +
              (marked.includes(p) ? " outlined" : "");
            const props = {
              className:
                status +
                (marked.includes(p) ? " marked" : "") +
                (both.some((i) => selected.includes(i)) ? " lit" : ""),
              title: desc,
              "aria-label": desc,
            };
            const content = (
              <>
                {p}
                <b>
                  {blocked.includes(p)
                    ? "×"
                    : now.map(label).join("") || before.map(label).join("")}
                </b>
              </>
            );
            return select ? (
              <button
                type="button"
                key={p}
                {...props}
                disabled={!both.length}
                onClick={() => select(both)}
              >
                {content}
              </button>
            ) : (
              <span key={p} {...props}>
                {content}
              </span>
            );
          },
        )}
      </div>
    </div>
  );
}
export function Walls({ cells, old = [], seal, selected, select }) {
  const marks = Array.from({ length: 10 }, (_, i) => i).filter(
    (i) => ray([...cells, ...old], 3, i).length,
  );
  return (
    <>
      <div className="walls">
        <Grid
          k={3}
          name="Previous"
          cells={old}
          marked={seal}
          selected={selected}
          select={select}
        />
        <Grid
          k={3}
          name="Current"
          cells={cells}
          marked={seal}
          selected={selected}
          select={select}
        />
        <Grid
          k={3}
          name="Exposure"
          cells={cells}
          old={old}
          marked={seal}
          selected={selected}
          select={select}
        />
      </div>
      <p>
        <strong>
          {seal.every((p) => marks.includes(p)) ? "Seal breach" : "Seal clear"}
        </strong>{" "}
        · {marks.join(", ")} &nbsp; <i className="fresh" /> Fresh &nbsp;{" "}
        <i className="retained" /> Retained &nbsp; <i className="shared" />{" "}
        Shared
      </p>
    </>
  );
}
export function Scene({ cells, old, score, tick, selected = [], select }) {
  const cue = score.cues.find((c) => c.tick === tick);
  return (
    <>
      <div className="levels">
        {[0, 1].map((z) => (
          <Grid
            key={z}
            name={"Level " + z}
            cells={cells}
            k={4}
            start={z * 9}
            blocked={score.blocked}
            selected={selected}
            select={select}
          />
        ))}
        <div className="coords panel">
          <h3>Position · x y z</h3>
          {cells.map((c, i) => (
            <div key={i}>
              <b>{label(i)}</b>{" "}
              {c == null
                ? "removed"
                : [c % 3, Math.floor(c / 3) % 3, Math.floor(c / 9)].join(" ")}
            </div>
          ))}
        </div>
      </div>
      <div className="levels">
        {[0, 1, 2].map((k) => (
          <Grid
            key={k}
            k={k}
            cells={cells}
            marked={cue?.masks[k]}
            selected={selected}
            select={select}
          />
        ))}
      </div>
      {cue && (
        <p>
          Cue {tick} outlined.{" "}
          {cue.masks
            .map((m, k) => {
              const actual = [
                  ...new Set(
                    cells.filter((c) => c != null).map((c) => pixel(c, k)),
                  ),
                ],
                a = m.filter((p) => !actual.includes(p)),
                b = actual.filter((p) => !m.includes(p));
              return (
                audience[k] +
                (a.length || b.length
                  ? " missing [" + a + "] extra [" + b + "]"
                  : " matches")
              );
            })
            .join(" · ")}
        </p>
      )}
      <h3>Salt wall · seal outlined</h3>
      <Walls
        old={old}
        cells={cells}
        seal={score.seal}
        selected={selected}
        select={select}
      />
    </>
  );
}
export function Caretaker() {
  const home = [0, 2, 16],
    seal = [0, 1, 2];
  return (
    <section className="panel">
      <h2>Caretaker’s studio</h2>
      <p>
        Independent set · {pose(home)} · no blocks · seal 0, 1, 2. A is sent to
        3. Wall pixel = x + y + 5z.
      </p>
      {[[3, 2, 16], home].map((cells, i) => (
        <div key={i}>
          <h3>
            {i ? "A stalls" : "Full execution"} · {pose(cells)}
          </h3>
          <Walls old={home} cells={cells} seal={seal} />
        </div>
      ))}
      <p>
        A leaves mark 0 behind for one beat. When A reaches 3, the new mark 1
        completes the seal with B’s 2. A stalled motor leaves no mark at 1. The
        same instruction produces either photograph. The operator’s receipt
        tells us which movement actually happened.
      </p>
    </section>
  );
}
export function Emblem() {
  return (
    <svg viewBox="0 0 360 270" width="100%" aria-hidden="true">
      <defs>
        <g id="cube">
          <path d="M0 0l44 -24 44 24 -44 24Z" fill="#e3fcfa" />
          <path d="M0 0v50l44 24v-50Z" fill="#69d7ca" />
          <path d="M88 0v50l-44 24v-50Z" fill="#33848d" />
        </g>
      </defs>
      <g stroke="#617785" fill="none">
        {[0, 1, 2, 3].map((n) => (
          <g key={n}>
            <path d={`M${34 + 48 * n} ${170 - 26 * n}l144 78`} />
            <path d={`M${34 + 48 * n} ${170 + 26 * n}l144 -78`} />
          </g>
        ))}
      </g>
      <use href="#cube" x="50" y="116" />
      <use href="#cube" x="202" y="143" />
      <use href="#cube" x="131" y="33" />
    </svg>
  );
}
