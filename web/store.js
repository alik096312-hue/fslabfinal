import { configureStore, createSlice } from "@reduxjs/toolkit";
import { useSelector } from "react-redux";
export const routes = ["Stage", "Score", "Policy", "Journal"];
function route() {
  const [page, q] = location.hash.slice(1).split("?"),
    u = new URLSearchParams(q);
  return {
    page: routes.find((x) => x.toLowerCase() === page) || routes[0],
    id: /^[a-z0-9-]{1,40}$/.test(u.get("show") || "") ? u.get("show") : "night",
    at: /^(0|[1-9]\d*)$/.test(u.get("at") || "") ? u.get("at") : "",
  };
}
const frameDefaults = {
  selected: [],
  remove: false,
  target: "",
  stall: -1,
  preview: null,
  plan: null,
  evidence: "",
};
const initialState = {
  ...route(),
  ...frameDefaults,
  events: [],
  show: null,
  role: "director",
  token: "",
  busy: false,
  playing: false,
  notice: "",
  error: "",
  offline: false,
  draft: "",
  child: "",
  proposal: null,
  retry: null,
};
const desk = createSlice({
  name: "studio",
  initialState,
  reducers: {
    change: (s, a) => ({ ...s, ...a.payload }),
    reset: (s, a) => ({ ...initialState, ...route(), error: a.payload }),
  },
});
const store = configureStore({ reducer: desk.reducer });
export default store;
export const read = store.getState,
  useDesk = () =>
    useSelector((s) => s, {
      devModeChecks: { identityFunctionCheck: "never" },
    });
export const set = (patch) => store.dispatch(desk.actions.change(patch));
let generation = 0,
  serial = 0;
function exit(message = "") {
  generation++;
  store.dispatch(desk.actions.reset(message));
}
export function link(page, id = read().id, at = read().at) {
  return (
    "#" + page.toLowerCase() + "?show=" + id + (at !== "" ? "&at=" + at : "")
  );
}
export function pin(at, playing = false, page = read().page) {
  set({ playing });
  location.hash = link(page, read().id, at);
}
window.addEventListener("hashchange", () => {
  const n = route(),
    s = read(),
    switched = n.id !== s.id;
  if (switched || n.at !== s.at) {
    generation++;
    set({
      ...frameDefaults,
      ...n,
      show: null,
      error: "",
      notice: "",
      busy: false,
      retry: null,
      ...(switched
        ? { events: [], proposal: null, draft: "", playing: false, child: "" }
        : {}),
    });
    if (read().token) refresh();
  } else set(n);
});
async function api(path, body) {
  const { token } = read(),
    gen = generation;
  let r;
  try {
    r = await fetch("/" + path, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(90000),
    });
  } catch {
    if (gen === generation) set({ offline: true });
    throw Error("No reply. Check the connection.");
  }
  const data = await r.json().catch(() => ({}));
  if (gen !== generation) throw Error("View changed");
  if (r.status === 401 && token)
    exit("Session expired. Sign in to return to this view.");
  if (!r.ok) {
    if (r.status >= 500) set({ offline: true });
    const err = Error("Refused · " + (data.message || r.status));
    err.status = r.status;
    throw err;
  }
  return { data, request: r.headers.get("x-request-id") };
}
async function task(fn) {
  if (read().busy) return;
  const gen = generation;
  serial++;
  set({ busy: true, error: "", notice: "" });
  try {
    await fn();
  } catch (e) {
    if (gen === generation) set({ error: e.message });
  } finally {
    if (gen === generation) set({ busy: false });
  }
}
export function login(name, password, id) {
  return task(async () => {
    const { data } = await api("login", { name, password });
    const s = read(),
      at = id === s.id ? s.at : "";
    history.replaceState(null, "", link(s.page, id, at));
    set({ role: name, token: data.token, id, at });
    await refresh();
  });
}
export const logout = () =>
  task(async () => {
    await api("api/logout", {});
    exit();
  });
const path = () => "api/show/" + read().id;
const query = () => (read().at === "" ? "" : "?at=" + read().at);
const frameQuery = () => "?at=" + read().show.version;
export async function refresh() {
  const gen = generation,
    req = ++serial;
  try {
    const [{ data: show }, { data: events }] = await Promise.all([
      api(path() + query()),
      api(path() + "/events"),
    ]);
    if (gen !== generation || req !== serial) return;
    const s = read();
    const changed = show.version !== s.show?.version;
    set({
      show,
      events,
      offline: false,
      ...(s.offline ? { error: "" } : {}),
      ...(changed
        ? {
            ...frameDefaults,
            target: (show.pending?.length ? show.pending : show.cells).join(
              ", ",
            ),
            draft: s.draft || JSON.stringify(show.score, null, 2),
          }
        : {}),
    });
  } catch (e) {
    if (gen === generation && req === serial)
      set({ error: e.message, playing: false });
  }
}
setInterval(() => {
  const s = read();
  if (s.token && !s.busy && !s.playing) refresh();
}, 3500);
window.addEventListener("online", () => read().token && refresh());
window.addEventListener("offline", () =>
  set({ offline: true, playing: false }),
);
export const move = () => read().target.trim().split(/[ ,]+/).map(Number);
export const preview = () =>
  task(async () =>
    set({
      preview: (
        await api(path() + "/check" + frameQuery(), {
          target: move(),
          stall: read().stall,
        })
      ).data,
    }),
  );
export const calculate = () =>
  task(async () =>
    set({ plan: (await api(path() + "/plan" + frameQuery())).data }),
  );
export const solve = (repair) =>
  task(async () => {
    const draft = read().draft;
    const { data } = await api("api/solve", {
      score: JSON.parse(draft),
      repair,
    });
    if (draft === read().draft) set({ proposal: data });
  });
function send(id, command) {
  return task(async () => {
    const gen = generation;
    let reply;
    try {
      reply = await api("api/show/" + id, command);
    } catch (e) {
      if (gen !== generation) return;
      set({ retry: e.status < 500 ? null : { id, command } });
      if (e.status === 409) await refresh();
      throw e;
    }
    set({
      notice:
        "Accepted " +
        command.action +
        " · v" +
        reply.data.version +
        " · request " +
        reply.request,
      retry: null,
    });
    if (id !== read().id) location.hash = link("Stage", id, "");
    else await refresh();
  });
}
export function commit(action, payload = {}, id = read().id) {
  const s = read();
  return send(id, {
    action,
    key: Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join(""),
    version: id === s.id ? s.show.version : 0,
    ...(s.evidence ? { evidence: s.evidence } : {}),
    ...payload,
  });
}
export const retry = () => send(read().retry.id, read().retry.command);
