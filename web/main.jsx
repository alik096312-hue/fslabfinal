import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import store, {
  useDesk,
  set,
  login,
  logout,
  routes,
  link,
  pin,
  move,
  commit,
  preview,
  calculate,
  solve,
  retry,
  refresh,
} from "./store";
import {
  label,
  pose,
  outcome,
  Scene,
  Caretaker,
  Emblem,
  audience,
} from "./shadows";
import "./style.css";

const fmt = (x) => JSON.stringify(x, null, 2);
const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
function Export({ value, name, children }) {
  const [url, U] = useState("");
  useEffect(() => {
    const u = URL.createObjectURL(
      new Blob([fmt(value)], { type: "application/json" }),
    );
    U(u);
    return () => URL.revokeObjectURL(u);
  }, [value]);
  return (
    <a download={name + ".json"} href={url}>
      {children}
    </a>
  );
}
function Status() {
  const { error, notice, offline, busy, retry: r } = useDesk();
  return (
    <>
      {offline && (
        <div role="alert">
          Offline or service unavailable. Last known frame shown.{" "}
          <button onClick={refresh}>Reconnect</button>
        </div>
      )}
      {error && <div role="alert">{error}</div>}
      {r && (
        <button disabled={busy} onClick={retry}>
          Retry same {r.command.action} key
        </button>
      )}
      <div role="status">{busy ? "Working…" : notice}</div>
    </>
  );
}
function Login() {
  const { role, id, busy } = useDesk();
  return (
    <main className="login">
      <div>
        <b className="brand">◈ Parallax / 04</b>
        <h1>Shadow studio</h1>
        <Emblem />
      </div>
      <form
        className="panel"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          login(role, f.get("password"), f.get("show"));
        }}
      >
        <h2>Enter the tower</h2>
        <label>
          Desk
          <select value={role} onChange={(e) => set({ role: e.target.value })}>
            {["director", "operator", "critic"].map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        <label>
          Show
          <input
            name="show"
            required
            maxLength={40}
            pattern="[a-z0-9\-]{1,40}"
            defaultValue={id}
          />
        </label>
        <label>
          Access phrase
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </label>
        <button className="primary" disabled={busy}>
          Enter studio
        </button>
        <Status />
      </form>
    </main>
  );
}
function Timeline() {
  const { events, playing, at, show: s } = useDesk();
  const last = events.length;
  useEffect(() => {
    if (!playing || !s) return;
    const timer = setTimeout(() => {
      if (s.version >= last) set({ playing: false });
      else pin(s.version + 1, true);
    }, 1350);
    return () => clearTimeout(timer);
  }, [playing, s?.version, last]);
  return (
    <div className="timeline">
      <label>
        Version{" "}
        <select value={at} onChange={(e) => pin(e.target.value)}>
          <option value="">Live</option>
          {[0, ...events.map((e) => e.version)].map((v) => (
            <option key={v} value={v}>
              v{v}
            </option>
          ))}
        </select>
      </label>
      <button onClick={() => pin(0, true)}>Replay</button>
      <button disabled={!playing} onClick={() => set({ playing: false })}>
        Pause
      </button>
      <button disabled={!s?.version} onClick={() => pin(s.version - 1)}>
        Back
      </button>
      <button
        disabled={!s || s.version >= last}
        onClick={() => pin(s.version + 1)}
      >
        Step
      </button>
      <button onClick={() => pin("")}>Go live</button>
    </div>
  );
}
function Actions() {
  const {
    show: s,
    role,
    at,
    target,
    stall,
    busy,
    preview: v,
    plan: p,
    evidence,
    offline,
  } = useDesk();
  const last = s.tick === s.score.haze.length,
    write = at === "" && !offline,
    live = s.phase === "Live",
    pending = s.phase === "Pending",
    director = role === "director";
  const canAct =
    (director && (live || s.phase === "Dark")) ||
    (pending && role === "operator") ||
    (s.phase === "Review" && role === "critic");
  const next = p?.plan?.path[0];
  const change = (patch) => set({ preview: null, ...patch });
  return (
    <section className="panel controls">
      <h2>{role} desk</h2>
      {pending && (
        <>
          <h3>Pending beat {s.tick + 1}</h3>
          {s.pending.map((c, i) => (
            <div key={i}>
              {label(i)} · {s.cells[i]} → {c} {c === s.cells[i] ? "(wait)" : ""}
            </div>
          ))}
          <p>Only the operator may confirm this frame.</p>
        </>
      )}
      {live && !last && (
        <p>
          {director
            ? "Queue one guaranteed instruction."
            : "Waiting for the director to queue a frame."}
        </p>
      )}
      {s.phase === "Dark" && <p>Director opens a certified score to begin.</p>}
      {s.phase === "Review" && (
        <p>
          Inspect the <a href={link("Journal")}>critic report</a> before
          publication. The service verifies the performance on publish.
        </p>
      )}
      {s.phase === "Published" && (
        <p>
          Publication locked. <a href={link("Journal")}>View report</a>
        </p>
      )}
      <fieldset disabled={!write || busy}>
        {canAct && write && (
          <label>
            Evidence note (optional)
            <input
              value={evidence}
              maxLength={512}
              onChange={(e) => set({ evidence: e.target.value })}
            />
          </label>
        )}
        {director && s.phase === "Dark" && (
          <button className="primary" onClick={() => commit("open")}>
            Open show
          </button>
        )}
        {pending &&
          role === "operator" &&
          [
            -1,
            ...s.pending.flatMap((c, i) =>
              c !== s.cells[i] && !s.fault ? [i] : [],
            ),
          ].map((i) => (
            <button
              key={i}
              className={i < 0 ? "primary" : ""}
              onClick={() => commit("record", { stall: i })}
            >
              Record · {outcome(i)}
            </button>
          ))}
        {director && live && last && (
          <button className="primary" onClick={() => commit("submit")}>
            Submit for review
          </button>
        )}
        {role === "critic" && s.phase === "Review" && (
          <button className="primary" onClick={() => commit("publish")}>
            Verify and publish
          </button>
        )}
      </fieldset>
      {!last && (
        <fieldset disabled={busy}>
          <hr />
          <h3>Rehearsal</h3>
          <button onClick={calculate}>Calculate route</button>
          {p && (
            <>
              <p>
                {p.geometric} geometric · {p.targets.length} guaranteed ·{" "}
                <a href={link("Policy")}>Policy</a>
              </p>
              {next && (
                <button
                  onClick={() => change({ target: next.join(", "), stall: -1 })}
                >
                  Use preferred · {next.join(", ")}
                </button>
              )}
              {p.targets.length > 0 && (
                <label>
                  Admissible targets
                  <select
                    value={
                      p.targets.find((t) => same(t, move()))?.join(", ") || ""
                    }
                    onChange={(e) =>
                      change({ target: e.target.value, stall: -1 })
                    }
                  >
                    <option value="">Choose…</option>
                    {p.targets.map((t) => (
                      <option key={t.join()}>{t.join(", ")}</option>
                    ))}
                  </select>
                </label>
              )}
            </>
          )}
          <label>
            Target cells in label order
            <input
              value={target}
              onChange={(e) => change({ target: e.target.value })}
            />
          </label>
          {director && live && (
            <button
              className="primary"
              disabled={!write || !target}
              onClick={() => commit("queue", { target: move() })}
            >
              Queue frame
            </button>
          )}
          <label>
            Private outcome
            <select
              value={stall}
              onChange={(e) => change({ stall: Number(e.target.value) })}
            >
              {[-1, ...s.cells.map((_, i) => i)].map((i) => (
                <option key={i} value={i}>
                  {outcome(i)}
                </option>
              ))}
            </select>
          </label>
          <button onClick={preview}>Preview</button>
          {v && (
            <p role="status">
              {v.reason || "Valid frame"} ·{" "}
              {v.guaranteed ? "Guaranteed" : "Not guaranteed"}{" "}
              <a
                href="#preview"
                onClick={(e) => {
                  e.preventDefault();
                  document.getElementById("preview")?.scrollIntoView();
                }}
              >
                Inspect preview
              </a>
            </p>
          )}
        </fieldset>
      )}
    </section>
  );
}
function Stage() {
  const { show: s, selected, remove, preview: v, events } = useDesk();
  const previous = events.find((e) => e.version === s.version - 1)?.snapshot;
  const current = events.find((e) => e.version === s.version);
  return (
    <>
      <div className="desk">
        <div>
          <div className="beats">
            {Array.from({ length: s.score.haze.length + 1 }, (_, i) => {
              const ev = events.find(
                (e) =>
                  e.command.action === (i ? "record" : "open") &&
                  e.snapshot.tick === i,
              );
              return (
                <button
                  key={i}
                  aria-current={s.tick === i ? "step" : undefined}
                  disabled={!ev && !!i}
                  onClick={() => pin(ev?.version || 0)}
                >
                  {i}
                  {s.score.cues.some((c) => c.tick === i) ? " ◆" : ""}
                </button>
              );
            })}
          </div>
          <p>
            ◆ Cue · Select a cube or ray.{" "}
            {selected.length
              ? "Highlighted " + selected.map(label).join(", ")
              : "× Blocked cell"}
          </p>
          {selected.length > 0 && (
            <>
              <button onClick={() => set({ selected: [], remove: false })}>
                Clear
              </button>
              {selected.length === 1 && (
                <button onClick={() => set({ remove: !remove })}>
                  {remove
                    ? "Restore"
                    : "Private removal of " + label(selected[0])}
                </button>
              )}
            </>
          )}
          {remove && <h3>Private removal · live frame unchanged</h3>}
          <Scene
            cells={s.cells.map((p, i) =>
              remove && selected.includes(i) ? null : p,
            )}
            old={s.tick ? s.previous : []}
            score={s.score}
            tick={s.tick}
            selected={selected}
            select={(a) => set({ selected: a, remove: false })}
          />
          {current?.command.action === "record" && (
            <p>
              Planned {pose(previous?.pending)} → realised {pose(s.cells)} ·{" "}
              {outcome(current.command.stall)}
            </p>
          )}
        </div>
        <Actions />
      </div>
      {v && (
        <section className="panel preview" id="preview">
          <h2>Private preview · beat {s.tick + 1}</h2>
          <p>
            {pose(v.target)} → {pose(v.cells)} · {outcome(v.stall)} · requested
            movers {v.moving?.map(label).join(", ") || "none"}
          </p>
          <p>
            {v.reason || "Valid outcome"} ·{" "}
            {v.guaranteed ? "Guaranteed" : "Not guaranteed"}
          </p>
          {v.features && (
            <p>
              Contrast {v.features.contrast} · focus {v.features.focus} · haze{" "}
              {v.features.haze} · visibility {(v.p * 100).toFixed(2)}%{" "}
              {v.frame &&
                " · charge " +
                  (v.frame.energy - s.energy) +
                  " / " +
                  (v.frame.loss - s.loss)}
            </p>
          )}
          {v.cells && (
            <Scene
              cells={v.cells}
              old={s.cells}
              score={s.score}
              tick={s.tick + 1}
            />
          )}
        </section>
      )}
      <Caretaker />
    </>
  );
}
function Edge({ cert, e, path, depth, loss }) {
  const [expanded, expand] = useState(false);
  return (
    <details onToggle={(event) => expand(event.currentTarget.open)}>
      <summary>
        {loss && pose(e.target) + " · "}
        {outcome(e.stall)} {e.to && "→ " + pose(cert.nodes[e.to].cells)}
      </summary>
      {expanded &&
        (e.reason || (
          <Branch cert={cert} id={e.to} path={path} depth={depth + 1} />
        ))}
    </details>
  );
}
function Branch({ cert, id, path, depth = 0 }) {
  const n = cert.nodes[id];
  if (!n) return null;
  return (
    <div className="branch">
      <strong>
        Beat {n.tick} · {pose(n.cells)}
      </strong>{" "}
      · {n.fault ? "stall spent" : "stall available"} ·{" "}
      {n.value?.join(" / ") || "losing"}
      {n.target && (
        <p>
          Beat {n.tick + 1} request · {pose(n.target)}{" "}
          {!same(path[depth], n.target) && "· changed from uninterrupted plan"}
        </p>
      )}
      {n.bound && (
        <p>
          Even uninterrupted execution cannot reach beat {n.bound} and return in
          time.
        </p>
      )}
      {n.edges?.map((e, i) => (
        <Edge
          cert={cert}
          e={e}
          path={path}
          depth={depth}
          key={i}
          loss={!n.target}
        />
      ))}
    </div>
  );
}
function Policy({ result: p, score }) {
  const { id, show: s } = useDesk();
  if (!p) return null;
  return (
    <div className="panel">
      <h2>{p.plan ? "Guaranteed policy" : "No guarantee"}</h2>
      <p>
        {p.geometric} geometric · {p.targets.length} admissible · {p.states}{" "}
        states · {p.elapsedMs.toFixed(1)} ms · peak{" "}
        {(p.peakKiB / 1024).toFixed(1)} MiB · model{" "}
        {p.modelVersion || s.model?.version}
      </p>
      {p.plan && (
        <>
          <p>
            Additional energy / loss · worst {p.plan.cost.join(" / ")} ·
            uninterrupted {p.uninterrupted?.join(" / ")}
          </p>
          <h3>Worst witness</h3>
          {p.worst?.map((e) => (
            <div key={e.tick}>
              {e.tick} · {pose(e.target)} → {outcome(e.stall)} → {pose(e.cells)}{" "}
              · cumulative {e.cost.join(" / ")}
            </div>
          ))}
          <h3>Uninterrupted targets</h3>
          {p.plan.path.map((t, i) => (
            <span key={i}>[{t.join(", ")}] </span>
          ))}
        </>
      )}
      <h3>Static placements</h3>
      {p.placements.map((x) => (
        <div key={x.tick}>
          Beat {x.tick} · {x.occupied} occupied sets · {x.assignments} labelled
          assignments
        </div>
      ))}
      {p.certificate && (
        <>
          <Export
            name={id + "-proof"}
            value={{
              score,
              model: p.model || s.model,
              certificate: p.certificate,
              worst: p.worst,
              values: p.values,
              version: p.version,
              root: p.certificate.nodes[p.certificate.root],
            }}
          >
            Export proof
          </Export>
          {
            <>
              <h3>
                {p.plan ? "Explore outcomes" : "Explore rejected targets"}
              </h3>
              <Branch
                cert={p.certificate}
                id={p.certificate.root}
                path={p.plan?.path || []}
              />
            </>
          }
        </>
      )}
    </div>
  );
}
function Editor() {
  const { show: s, role, id, draft, child, busy, proposal: p } = useDesk();
  const update = (draft) => set({ draft, proposal: null });
  let score;
  try {
    score = JSON.parse(draft);
  } catch {}
  const r = p?.repair;
  return (
    <>
      <div className="desk">
        <div className="panel">
          <label>
            Private score · JSON
            <textarea
              rows="19"
              value={draft}
              onChange={(e) => update(e.target.value)}
              spellCheck={false}
            />
          </label>
          <button onClick={() => update(fmt(s.score))}>
            Reset to original
          </button>
          <button
            className="primary"
            disabled={busy}
            onClick={() => solve(false)}
          >
            Analyse draft
          </button>
          <button disabled={busy} onClick={() => solve(true)}>
            Find minimum repair
          </button>
        </div>
        <div className="panel">
          <h2>Cue editor</h2>
          <p>
            Toggle pixels before analysis. Only opening a new show saves a
            revision.
          </p>
          {Array.isArray(score?.cues) &&
            score.cues.map((c, i) => (
              <details key={i} open={i === 0}>
                <summary>Beat {String(c?.tick)}</summary>
                {[0, 1, 2].map((k) => {
                  const m = c?.masks?.[k];
                  if (!Array.isArray(m)) return null;
                  return (
                    <div key={k}>
                      <h3>{audience[k]}</h3>
                      {Array.from({ length: k === 2 ? 9 : 6 }, (_, j) => (
                        <button
                          key={j}
                          aria-pressed={m.includes(j)}
                          onClick={() => {
                            c.masks[k] = m.includes(j)
                              ? m.filter((p) => p !== j)
                              : [...m, j].sort((a, b) => a - b);
                            update(fmt(score));
                          }}
                        >
                          {j}
                        </button>
                      ))}
                    </div>
                  );
                })}
              </details>
            ))}
        </div>
      </div>
      {p && <Policy result={p} score={score} />}
      {r && (
        <div className="panel">
          <h2>Proposed changes</h2>
          {r.edits.map(([t, k, j]) => (
            <div key={[t, k, j].join()}>
              Beat {t} · {audience[k]} · pixel {j} · [
              {score.cues.find((c) => c.tick === t).masks[k].join(", ")}] → [
              {r.score.cues.find((c) => c.tick === t).masks[k].join(", ")}]
            </div>
          ))}
        </div>
      )}
      {(r || p?.plan) && role === "director" && (
        <form
          className="panel"
          onSubmit={(e) => {
            e.preventDefault();
            commit("open", { score: r?.score || score, parent: id }, child);
          }}
        >
          <label>
            New show linked to {id}
            <input
              pattern="[a-z0-9\-]{1,40}"
              required
              value={child}
              onChange={(e) => set({ child: e.target.value })}
            />
          </label>
          <button className="primary" disabled={busy || id === child}>
            Accept and open revision
          </button>
        </form>
      )}
    </>
  );
}
function Journal() {
  const { show: s, id, events } = useDesk(),
    visible = events.filter((e) => e.version <= s.version);
  return (
    <section className="panel report">
      <h2>
        Critic report · {id} · v{s.version}
      </h2>
      <p>
        {s.phase} · {s.preferred ? "Preferred path" : "Admissible alternative"}{" "}
        · energy {s.energy} · loss {s.loss}
      </p>
      <p>
        {s.phase === "Published"
          ? "Publication accepted after replay, guarantee verification and comparison of each decision with its stored snapshot."
          : "Publication not yet accepted."}{" "}
        Model {s.model?.version}. Release {s.release}.{" "}
        {s.parent && "Parent " + s.parent}
      </p>
      <Export name={id + "-v" + s.version} value={visible}>
        Export journal
      </Export>{" "}
      <button onClick={() => window.print()}>Print report</button>
      {visible.map((e, i) => (
        <article key={e.version}>
          <button onClick={() => pin(e.version, false, "Stage")}>
            Inspect v{e.version}
          </button>
          <b>
            v{e.version} · {e.actor} / {e.command.action}
          </b>{" "}
          · {e.at}
          <div>
            Beat {e.snapshot.tick} · {pose(e.snapshot.cells)} · energy{" "}
            {e.snapshot.energy} · loss {e.snapshot.loss}
          </div>
          {e.command.target && <div>Requested {pose(e.command.target)}</div>}
          {e.command.action === "record" && (
            <div>
              {outcome(e.command.stall)} · planned{" "}
              {pose(visible[i - 1]?.snapshot.pending)}
            </div>
          )}
          {e.command.action === "queue" &&
            visible[i - 1]?.snapshot.preferred &&
            !e.snapshot.preferred && (
              <p>
                First admissible departure from the preferred policy at beat{" "}
                {e.snapshot.tick + 1}.
              </p>
            )}
          <small>
            Key {e.command.key} · request{" "}
            {e.requestId || e.request || "unavailable"} · {e.command.evidence}
          </small>
        </article>
      ))}
      <h3>Opening score</h3>
      <pre>{JSON.stringify(s.score)}</pre>
    </section>
  );
}
function Studio() {
  const { token, id, role, at, page, show: s, plan, busy } = useDesk();
  if (!token) return <Login />;
  return (
    <main>
      <header>
        <b className="brand">◈ Parallax / {id}</b>
        <nav>
          {routes.map((r) => (
            <a
              key={r}
              aria-current={page === r ? "page" : undefined}
              href={link(r)}
            >
              {r}
            </a>
          ))}
        </nav>
        <span>
          {role} <button onClick={logout}>Sign out</button>
        </span>
      </header>
      <Status />
      {at !== "" && (
        <div className="pinned">
          Pinned history · v{at} · read only{" "}
          <button onClick={() => pin("")}>Return live</button>
        </div>
      )}
      {!s ? (
        <p>
          Loading frame… <button onClick={() => pin("")}>Live</button>
        </p>
      ) : (
        <>
          <div className="title">
            <h1>{s.score.title}</h1>
            <strong data-testid="phase">
              {s.phase} · v{s.version}
            </strong>
          </div>
          <div className="rail">
            <span>
              Beat {s.tick} / {s.score.haze.length}
            </span>
            <span>Energy {s.energy}</span>
            <span>Loss {s.loss}</span>
            <span>Stall {s.fault ? "used" : "available"}</span>
          </div>
        </>
      )}
      <Timeline />
      {s &&
        (page === "Stage" ? (
          <Stage />
        ) : page === "Score" ? (
          <Editor />
        ) : page === "Policy" ? (
          <>
            <button className="primary" disabled={busy} onClick={calculate}>
              Calculate policy from v{s.version}
            </button>
            <Policy result={plan} score={s.score} />
          </>
        ) : (
          <Journal />
        ))}
    </main>
  );
}
createRoot(document.getElementById("root")).render(
  <Provider store={store}>
    <Studio />
  </Provider>,
);
