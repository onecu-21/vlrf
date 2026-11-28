import * as platform from "@platform";
import { fitProjection, loadAgents, loadMap, loadWeapons } from "./assets";
import { $, element } from "./dom";
import { icon, type IconName, mountIcons } from "./icons";
import { invalidatePanel, renderPanel } from "./panel";
import { Renderer, type Scene } from "./renderer";
import { type Frame, frameAt } from "./state";
import type { HsStyle } from "./stats";
import { marksFor, type Round, roundAt, splitRounds, tally } from "./timeline";
import type { ReplayEvent } from "./types";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-sans-kr/400.css";
import "@fontsource/ibm-plex-sans-kr/600.css";
import "./style.scss";

const openButton = $<HTMLButtonElement>("open");
const playButton = $<HTMLButtonElement>("play");
const prevButton = $<HTMLButtonElement>("prev-round");
const nextButton = $<HTMLButtonElement>("next-round");
const track = $("track");
const speed = $<HTMLSelectElement>("speed");
const trails = $<HTMLButtonElement>("trails");
const shots = $<HTMLButtonElement>("shots");
const emptyButton = $<HTMLButtonElement>("empty-open");
let hsStyle: HsStyle = localStorage.getItem("hsStyle") === "cs2" ? "cs2" : "valorant";
const isOn = (toggle: HTMLButtonElement) => toggle.getAttribute("aria-checked") === "true";

let scene: Scene | null = null;
let rounds: Round[] = [];
/** 타임라인도 내용이 바뀔 때만 다시 만든다. */
let timelineKey = "";
let time = 0;
let playing = false;
let loading = false;
let selected: number | null = null;
/** 처치 목록은 내용이 바뀔 때만 다시 만든다. */
let feedKey = "";
let lastTick: number | null = null;
let queued = false;

const renderer = new Renderer($<HTMLCanvasElement>("map"), requestRender);

function requestRender() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(tick);
}

function tick(now: number) {
  queued = false;
  if (playing && scene) {
    if (lastTick !== null) time += (now - lastTick) * Number(speed.value);
    if (time >= scene.replay.durationMs) {
      time = scene.replay.durationMs;
      setPlaying(false);
    }
  }
  lastTick = playing ? now : null;
  render();
  if (playing) requestRender();
}

function render() {
  const frame = scene ? frameAt(scene.replay, time) : null;
  renderer.draw(scene, frame, time, {
    trails: isOn(trails),
    shots: isOn(shots),
    speed: Number(speed.value),
    selected,
  });
  if (!scene || !frame) return;
  renderTimeline(scene);
  $("clock").textContent = `${clock(time)} / ${clock(scene.replay.durationMs)}`;
  $("round").hidden = false;
  $("round").textContent =
    frame.round < 0 ? "경기 시작 전" : `라운드 ${frame.round + 1} · ${clock(time - frame.roundStart)}`;
  renderSidebar(scene, frame);
}

function clock(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function playerName(current: Scene, index: number | null): string {
  if (index === null) return "알 수 없음";
  const id = current.replay.players[index].characterId;
  return (id && current.agents.get(id)?.name) || `플레이어 ${index + 1}`;
}

const teamClass = (current: Scene, index: number | null) => {
  const team = index === null ? null : current.replay.players[index].team;
  return team === null ? "team-unknown" : `team${team}`;
};

function describe(current: Scene, event: ReplayEvent): (Node | string)[] {
  const who = (i: number | null) => element("span", teamClass(current, i), playerName(current, i));
  switch (event.kind) {
    case "death": {
      if (event.killer === event.victim) return [who(event.victim), " 사망"];
      // 사망 직후에 기록되는 마지막 피해에서 무기와 부위를 찾는다.
      const blow = current.replay.hits.find(
        (h) => h.killed && h.victim === event.victim && Math.abs(h.t - event.t) <= 100,
      );
      const item = blow?.item == null ? null : current.replay.items[blow.item];
      const how = item ? ` [${item.name}${blow?.region === 1 ? " · 헤드" : ""}] ` : " → ";
      return [who(event.killer), how, who(event.victim)];
    }
    case "ultimate":
      return [who(event.player), " 궁극기"];
    case "revive":
      return [who(event.player), " 부활"];
    case "spikePlanted":
      return ["스파이크 설치"];
    case "spikeDefused":
      return ["스파이크 해체"];
    case "spikeExploded":
      return ["스파이크 폭발"];
    case "switchTeams":
      return ["공수 교대"];
    case "roundStart":
      return ["라운드 시작"];
  }
}

function renderSidebar(current: Scene, frame: Frame) {
  renderPanel(current, frame, time, {
    hsStyle,
    selected,
    name: (i) => playerName(current, i),
    teamClass: (i) => teamClass(current, i),
    onSelect: (i) => {
      selected = selected === i ? null : i;
      requestRender();
    },
  });

  const key = `${frame.round}:${frame.log.length}:${selected}:${current.agents.size}`;
  if (key === feedKey) return;
  feedKey = key;

  const involves = (e: ReplayEvent) =>
    selected === null ||
    (e.kind === "death" && (e.killer === selected || e.victim === selected)) ||
    ((e.kind === "revive" || e.kind === "ultimate") && e.player === selected) ||
    e.kind.startsWith("spike");
  $("feed-title").textContent =
    selected === null ? "이번 라운드" : `이번 라운드 · ${playerName(current, selected)}`;
  $("feed").replaceChildren(
    ...frame.log.filter(involves).reverse().map((event) => {
      const item = element("li", "");
      item.append(element("time", "", clock(event.t - frame.roundStart)));
      item.append(...describe(current, event));
      item.title = "3초 전으로 이동";
      item.onclick = () => jump(event.t - 3000);
      return item;
    }),
  );
}

/** 타임라인 위치(0..1)를 현재 라운드 안의 비율로 놓는다. */
const percent = (round: Round, t: number) =>
  `${Math.min(1, Math.max(0, (t - round.start) / (round.end - round.start))) * 100}%`;

function renderTimeline(current: Scene) {
  const round = roundAt(rounds, time);
  const position = percent(round, time);
  // 표시와 재생 위치는 좌우 12px 안쪽을 기준으로 한다.
  $("progress").style.width = `calc(12px + (100% - 24px) * ${parseFloat(position) / 100})`;
  $("playhead").style.left = $("progress").style.width;

  const key = `${round.index}:${selected}:${current.agents.size}`;
  if (key === timelineKey) return;
  timelineKey = key;

  const name = (i: number | null) => playerName(current, i);
  let swapped = false;
  const buttons: HTMLElement[] = [];
  for (const r of rounds) {
    if (r.index >= 0) {
      const button = element("button", r === round ? "current" : "", String(r.index + 1));
      button.classList.toggle("swap", swapped);
      swapped = false;
      if (selected !== null) {
        const { kills, deaths } = tally(r.events, selected);
        button.append(element("small", "", `${kills}/${deaths}`));
        button.title = `${r.index + 1}라운드 · ${name(selected)} ${kills}킬 ${deaths}데스`;
      }
      button.onclick = () => jump(r.start);
      buttons.push(button);
    }
    // 공수 교대 뒤의 첫 라운드를 띄워 표시한다.
    if (r.events.some((e) => e.kind === "switchTeams")) swapped = true;
  }
  $("rounds").replaceChildren(...buttons);
  $("rounds").querySelector(".current")?.scrollIntoView({ block: "nearest", inline: "nearest" });

  $("marks").replaceChildren(
    ...marksFor(round, selected, name).map((mark) => {
      const symbols: Record<typeof mark.type, IconName> = {
        kill: "caretUp",
        death: "close",
        revive: "add",
        plant: "flag",
        defuse: "checkmark",
        explode: "fire",
      };
      const team = mark.player === null ? "" : teamClass(current, mark.player);
      const button = element("button", `${mark.type} ${team}`);
      button.append(icon(symbols[mark.type]));
      button.setAttribute("aria-label", mark.text);
      button.style.left = percent(round, mark.t);
      button.title = `${clock(mark.t - round.start)} ${mark.text}`;
      button.onpointerdown = (e) => e.stopPropagation();
      button.onclick = () => jump(Math.max(round.start, mark.t - 2000));
      return button;
    }),
  );

  if (selected === null) {
    $("focus").textContent = "전체 플레이어 · 점수판에서 선택하면 그 플레이어의 K/D만 표시";
  } else {
    const match = tally(current.replay.events, selected);
    const now = tally(round.events, selected);
    $("focus").textContent =
      `${name(selected)} · 경기 ${match.kills}킬 ${match.deaths}데스` +
      (round.index < 0 ? "" : ` · 이번 라운드 ${now.kills}킬 ${now.deaths}데스`);
  }
}

/** 드래그하는 동안에는 라운드가 바뀌지 않도록 시작한 라운드에 고정한다. */
let scrubbing: Round | null = null;

function scrub(clientX: number) {
  if (!scrubbing) return;
  const box = $("marks").getBoundingClientRect();
  const ratio = Math.min(1, Math.max(0, (clientX - box.left) / box.width));
  const { start, end } = scrubbing;
  jump(Math.min(end - 1, start + ratio * (end - start)));
}

function setPlaying(value: boolean) {
  playing = value && scene !== null;
  showPlayState();
  requestRender();
}

function showPlayState() {
  playButton.replaceChildren(icon(playing ? "pause" : "play", "cds--btn__icon"));
  playButton.setAttribute("aria-label", playing ? "일시정지" : "재생");
  playButton.title = `${playing ? "일시정지" : "재생"} (Space)`;
}

function togglePlay() {
  if (!scene) return;
  if (!playing && time >= scene.replay.durationMs) time = 0;
  setPlaying(!playing);
}

function jump(target: number) {
  if (!scene) return;
  time = Math.min(scene.replay.durationMs, Math.max(0, target));
  requestRender();
}

function jumpRound(direction: 1 | -1) {
  if (!scene) return;
  const starts = rounds.filter((r) => r.index >= 0).map((r) => r.start);
  // 이전 버튼은 라운드 시작 직후에 누르면 앞 라운드로 간다.
  const target =
    direction === 1
      ? starts.find((t) => t > time)
      : (starts.findLast((t) => t < time - 2000) ?? 0);
  if (target !== undefined) jump(target);
}

function showStatus(messages: string[], kind: "info" | "warning" | "error" = "warning") {
  const status = $("status");
  status.hidden = messages.length === 0;
  const box = element(
    "div",
    `cds--inline-notification cds--inline-notification--low-contrast cds--inline-notification--${kind}`,
  );
  const symbol = { info: "information", warning: "warning", error: "error" } as const;
  const details = element("div", "cds--inline-notification__details");
  const text = element("div", "cds--inline-notification__text-wrapper");
  text.append(element("div", "cds--inline-notification__subtitle", messages.join(" · ")));
  details.append(icon(symbol[kind], "cds--inline-notification__icon"), text);
  box.append(details);
  status.replaceChildren(box);
}

function setOpening(value: boolean) {
  openButton.disabled = emptyButton.disabled = value;
}

function showInfo({ map, replay }: Scene) {
  $("info").textContent =
    `${map.name ?? replay.mapPath} · ${replay.build} · ${clock(replay.durationMs)}`;
}

/** 외부 자산은 늦게 도착해도 되며, 실패해도 재생을 막지 않는다. */
async function loadAssets(target: Scene) {
  const [map, agents, weapons] = await Promise.allSettled([
    loadMap(target.replay),
    loadAgents(target.replay),
    loadWeapons(target.replay),
  ]);
  // 그 사이에 다른 리플레이를 열었으면 버린다.
  if (scene !== target) return;
  if (map.status === "fulfilled") target.map = map.value;
  if (agents.status === "fulfilled") target.agents = agents.value;
  if (weapons.status === "fulfilled") target.weapons = weapons.value;
  const failures = [map, agents, weapons].flatMap((r) =>
    r.status === "rejected" ? [`외부 자산을 받지 못했습니다 (${r.reason})`] : [],
  );
  showInfo(target);
  showStatus([...target.replay.warnings, ...failures]);
  feedKey = "";
  timelineKey = "";
  invalidatePanel();
  requestRender();
}

async function load(source: platform.Source) {
  if (loading) return;
  loading = true;
  setOpening(true);
  setPlaying(false);
  showStatus(["리플레이를 해석하는 중…"], "info");
  try {
    const replay = await platform.load(source);
    const next: Scene = {
      replay,
      map: { name: null, image: null, project: fitProjection(replay) },
      agents: new Map(),
      weapons: new Map(),
    };
    scene = next;
    time = replay.events.find((e) => e.kind === "roundStart")?.t ?? 0;
    selected = null;
    feedKey = "";
    invalidatePanel();
    renderer.resetView();
    rounds = splitRounds(replay);
    timelineKey = "";
    $("playhead").hidden = false;
    $("empty").hidden = true;
    for (const control of [playButton, prevButton, nextButton]) control.disabled = false;
    showInfo(next);
    showStatus(replay.warnings);
    requestRender();

    // 외부 자산을 기다리는 동안에도 다른 파일을 열 수 있게 한다.
    void loadAssets(next);
  } catch (error) {
    showStatus([String(error)], "error");
  } finally {
    loading = false;
    setOpening(false);
  }
}

async function chooseFile() {
  const source = await platform.choose();
  if (source) await load(source);
}

openButton.onclick = emptyButton.onclick = chooseFile;
platform.onDrop((source) => void load(source));
$("about").replaceChildren(...platform.about());

playButton.onclick = togglePlay;
prevButton.onclick = () => jumpRound(-1);
nextButton.onclick = () => jumpRound(1);
track.onpointerdown = (e) => {
  if (!scene) return;
  scrubbing = roundAt(rounds, time);
  track.setPointerCapture(e.pointerId);
  scrub(e.clientX);
};
track.onpointermove = (e) => scrub(e.clientX);
track.onlostpointercapture = () => (scrubbing = null);
for (const toggle of [trails, shots]) {
  // Carbon 토글은 숨긴 버튼과 보이는 스위치로 이뤄져 컨테이너에서 클릭을 받는다.
  toggle.closest<HTMLElement>("[data-toggle]")!.onclick = () => {
    const on = !isOn(toggle);
    toggle.setAttribute("aria-checked", String(on));
    toggle.parentElement!
      .querySelector(".cds--toggle__switch")!
      .classList.toggle("cds--toggle__switch--checked", on);
    requestRender();
  };
}

const hsButtons = $("hs-style").querySelectorAll<HTMLButtonElement>("button");
function showHsStyle() {
  for (const button of hsButtons) {
    const active = button.dataset.value === hsStyle;
    button.classList.toggle("cds--content-switcher--selected", active);
    button.setAttribute("aria-selected", String(active));
  }
}
for (const button of hsButtons) {
  button.onclick = () => {
    hsStyle = button.dataset.value as HsStyle;
    localStorage.setItem("hsStyle", hsStyle);
    showHsStyle();
    requestRender();
  };
}

mountIcons(document);
showHsStyle();
showPlayState();
$("reset-view").onclick = () => {
  renderer.resetView();
  requestRender();
};
window.addEventListener("keydown", (e) => {
  // 목록 상자의 키 조작은 가로채지 않는다.
  if (e.target instanceof HTMLSelectElement) return;
  if (e.code === "Space") togglePlay();
  else if (e.code === "ArrowLeft") jump(time - 5000);
  else if (e.code === "ArrowRight") jump(time + 5000);
  else return;
  e.preventDefault();
});
