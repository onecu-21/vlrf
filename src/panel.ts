/** 오른쪽 패널의 점수판과 선택한 플레이어의 상세 정보. */
import { $, element } from "./dom";
import type { Scene } from "./renderer";
import type { Frame } from "./state";
import { type HsStyle, percentOf, type Stats, statsAt } from "./stats";

export interface PanelOptions {
  hsStyle: HsStyle;
  selected: number | null;
  name: (index: number) => string;
  teamClass: (index: number) => string;
  onSelect: (index: number) => void;
}

/** 내용이 바뀔 때만 DOM 을 다시 만든다. */
let boardKey = "";
let detailKey = "";

export function invalidatePanel() {
  boardKey = detailKey = "";
}

export function renderPanel(
  scene: Scene,
  frame: Frame,
  t: number,
  options: PanelOptions,
) {
  const stats = statsAt(scene.replay, frame, t);
  renderBoard(scene, frame, stats, options);
  renderDetail(scene, stats, options);
}

function weapon(scene: Scene, name: string): HTMLElement {
  const icon = scene.weapons.get(name.toLowerCase());
  const node = element("span", "weapon");
  if (icon) {
    const image = icon.cloneNode() as HTMLImageElement;
    image.alt = name;
    node.append(image);
  }
  node.append(element("span", "", name));
  node.title = name;
  return node;
}

function renderBoard(scene: Scene, frame: Frame, stats: Stats[], options: PanelOptions) {
  const rows = scene.replay.players
    .map((player, index) => ({
      index,
      team: player.team,
      icon: player.characterId ? scene.agents.get(player.characterId)?.icon : null,
      dead: frame.dead[index],
      held: stats[index].held?.item.name ?? "–",
      kda: `${stats[index].kills} / ${stats[index].deaths} / ${stats[index].assists}`,
      hs: percentOf(stats[index].hs[options.hsStyle]),
    }))
    .sort((a, b) => (a.team ?? 2) - (b.team ?? 2));
  const key = JSON.stringify([
    options.selected,
    options.hsStyle,
    scene.agents.size,
    scene.weapons.size,
    rows.map((r) => [r.index, r.dead, r.held, r.kda, r.hs]),
  ]);
  if (key === boardKey) return;
  boardKey = key;

  $("players").replaceChildren(
    ...rows.map((row, position) => {
      const item = element("tr", options.teamClass(row.index));
      const selected = options.selected === row.index;
      item.classList.toggle("dead", row.dead);
      item.classList.toggle("cds--data-table--selected", selected);
      item.classList.toggle("team-start", position > 0 && rows[position - 1].team !== row.team);
      item.tabIndex = 0;
      item.setAttribute("aria-selected", String(selected));

      const badge = row.icon ? (row.icon.cloneNode() as HTMLElement) : element("span", "");
      badge.classList.add("avatar");
      const who = element("span", "who");
      who.append(
        element("span", "name", `${row.index + 1}. ${options.name(row.index)}`),
        weapon(scene, row.held),
      );
      const player = element("div", "player");
      player.append(badge, who);
      const cell = element("td", "");
      cell.append(player);
      item.append(cell, element("td", "num", row.kda), element("td", "num", row.hs));

      // 재생 중에는 행이 자주 다시 만들어지므로 누르는 즉시 반응한다.
      item.onpointerdown = () => options.onSelect(row.index);
      item.onkeydown = (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        e.stopPropagation();
        options.onSelect(row.index);
      };
      return item;
    }),
  );
}

function renderDetail(scene: Scene, stats: Stats[], options: PanelOptions) {
  const { selected, hsStyle } = options;
  const s = selected === null ? null : stats[selected];
  const key = JSON.stringify([
    selected,
    hsStyle,
    scene.weapons.size,
    scene.agents.size,
    s && { ...s, held: s.held && [s.held.item.name, s.held.magazine, s.held.reserve] },
  ]);
  if (key === detailKey) return;
  detailKey = key;

  const detail = $("detail");
  if (selected === null || !s) {
    detail.replaceChildren(element("p", "hint", "플레이어를 선택하면 상세 정보가 표시됩니다."));
    return;
  }

  const held = element("div", "cds--tile held");
  if (s.held) {
    held.append(weapon(scene, s.held.item.name));
    if (s.held.magazine !== null) {
      held.append(element("b", "ammo", `${s.held.magazine} / ${s.held.reserve ?? "–"}`));
    }
  } else {
    held.append(element("span", "hint", "든 장비 없음"));
  }

  const tile = (label: string, value: string, className = "") => {
    const node = element("div", `cds--tile ${className}`);
    node.append(element("small", "", label), element("b", "", value));
    return node;
  };
  const rounded = (value: number | null) => (value === null ? "–" : value.toFixed(0));
  const hsTile = (style: HsStyle, label: string) => {
    const ratio = s.hs[style];
    const unit = style === "valorant" ? "적중" : "처치";
    const node = tile(label, percentOf(ratio), style === hsStyle ? "active" : "");
    node.append(element("small", "", `머리 ${ratio.part} / ${unit} ${ratio.total}`));
    return node;
  };

  const loadout = element("div", "tiles two");
  loadout.append(
    tile("크레딧", s.money === null ? "–" : s.money.toLocaleString("ko-KR")),
    tile("궁극기 사용", String(s.ultimates)),
    tile("이번 라운드 주무기", s.primary ?? "–"),
    tile("이번 라운드 보조무기", s.sidearm ?? "–"),
  );

  const combat = element("div", "tiles");
  combat.append(
    tile("ACS", rounded(s.acs)),
    tile("ADR", rounded(s.adr)),
    tile("K/D", s.deaths === 0 ? String(s.kills) : (s.kills / s.deaths).toFixed(2)),
    tile("총 피해", s.damage.toFixed(0)),
    tile("선취점", String(s.firstKills)),
    tile("선데스", String(s.firstDeaths)),
  );

  const headshots = element("div", "tiles two");
  headshots.append(hsTile("valorant", "HS% 발로란트"), hsTile("cs2", "HS% CS2"));

  const total = s.hs.valorant.total;
  const regions = element("div", "regions");
  for (const [label, count] of [
    ["머리", s.hits.head],
    ["몸통", s.hits.body],
    ["다리", s.hits.leg],
  ] as const) {
    const share = total === 0 ? 0 : (count / total) * 100;
    const bar = element("div", "cds--progress-bar cds--progress-bar--small");
    const heading = element("div", "cds--progress-bar__label");
    heading.append(
      element("span", "", label),
      element("span", "num", `${count} (${share.toFixed(0)}%)`),
    );
    const track = element("div", "cds--progress-bar__track");
    const fill = element("div", "cds--progress-bar__bar");
    fill.style.transform = `scaleX(${share / 100})`;
    track.append(fill);
    bar.append(heading, track);
    regions.append(bar);
  }

  const kills = element("ul", "weapon-kills");
  kills.append(
    ...s.weaponKills.map((entry) => {
      const row = element("li", "");
      row.append(
        weapon(scene, entry.name),
        element("span", "num", `${entry.kills}킬 · 헤드 ${entry.headshots}`),
      );
      return row;
    }),
  );
  if (s.weaponKills.length === 0) kills.append(element("li", "hint", "아직 처치가 없습니다."));

  detail.replaceChildren(
    element("h2", options.teamClass(selected), `${selected + 1}. ${options.name(selected)}`),
    held,
    loadout,
    element("h2", "", "전투 (현재 시각까지)"),
    combat,
    headshots,
    element("h2", "", "총기 적중 부위"),
    regions,
    element("h2", "", "무기별 처치"),
    kills,
  );
}
