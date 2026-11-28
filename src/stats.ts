/** 현재 시각까지의 플레이어별 스탯. */
import { type Frame, lastIndexAtOrBefore } from "./state";
import type { Item, Replay, Series } from "./types";

/**
 * - `valorant`: 총기 적중 중 머리 적중의 비율.
 * - `cs2`: 처치 중 머리를 맞혀 끝낸 처치의 비율.
 */
export type HsStyle = "valorant" | "cs2";

export interface Ratio {
  part: number;
  total: number;
}

export interface Stats {
  kills: number;
  deaths: number;
  assists: number;
  /** 라운드가 시작되기 전에는 null. */
  adr: number | null;
  acs: number | null;
  damage: number;
  hits: { head: number; body: number; leg: number };
  hs: Record<HsStyle, Ratio>;
  firstKills: number;
  firstDeaths: number;
  ultimates: number;
  money: number | null;
  weaponKills: { name: string; kills: number; headshots: number }[];
  held: Held | null;
  /** 이번 라운드에 마지막으로 든 주무기와 보조무기. */
  primary: string | null;
  sidearm: string | null;
}

export interface Held {
  item: Item;
  magazine: number | null;
  reserve: number | null;
}

const HEAD = 1;
const BODY = 0;
const LEG = 2;
const PRIMARY = ["smg", "shotgun", "rifle", "sniper", "machineGun"];
const isGun = (item: Item) => item.category === "sidearm" || PRIMARY.includes(item.category);

function valueAt(series: Series, t: number): number | null {
  const i = lastIndexAtOrBefore(series.t, t);
  return i < 0 ? null : series.v[i];
}

export const percentOf = ({ part, total }: Ratio) =>
  total === 0 ? "–" : `${Math.round((part / total) * 100)}%`;

export function statsAt(replay: Replay, frame: Frame, t: number): Stats[] {
  const stats: Stats[] = replay.players.map((player, i) => ({
    kills: frame.kills[i],
    deaths: frame.deaths[i],
    assists: valueAt(player.assists, t) ?? 0,
    adr: null,
    acs: null,
    damage: 0,
    hits: { head: 0, body: 0, leg: 0 },
    hs: { valorant: { part: 0, total: 0 }, cs2: { part: 0, total: 0 } },
    firstKills: 0,
    firstDeaths: 0,
    ultimates: 0,
    money: valueAt(player.money, t),
    weaponKills: [],
    held: null,
    primary: null,
    sidearm: null,
  }));

  for (const hit of replay.hits) {
    if (hit.t > t) break;
    const team = replay.players[hit.attacker].team;
    // 자해와 아군 피해는 스탯에서 제외한다.
    if (hit.attacker === hit.victim) continue;
    if (team !== null && team === replay.players[hit.victim].team) continue;

    const s = stats[hit.attacker];
    const item = hit.item === null ? null : replay.items[hit.item];
    s.damage += hit.damage;
    if (item && isGun(item)) {
      if (hit.region === HEAD) s.hits.head++;
      else if (hit.region === BODY) s.hits.body++;
      else if (hit.region === LEG) s.hits.leg++;
    }
    if (hit.killed) {
      const headshot = hit.region === HEAD ? 1 : 0;
      s.hs.cs2.total++;
      s.hs.cs2.part += headshot;
      const name = item?.name ?? "기타";
      let entry = s.weaponKills.find((w) => w.name === name);
      if (!entry) s.weaponKills.push((entry = { name, kills: 0, headshots: 0 }));
      entry.kills++;
      entry.headshots += headshot;
    }
  }

  let rounds = 0;
  let awaitingFirstBlood = false;
  for (const event of replay.events) {
    if (event.t > t) break;
    if (event.kind === "roundStart") {
      rounds++;
      awaitingFirstBlood = true;
    } else if (event.kind === "death" && awaitingFirstBlood && event.killer !== event.victim) {
      awaitingFirstBlood = false;
      if (event.killer !== null) stats[event.killer].firstKills++;
      if (event.victim !== null) stats[event.victim].firstDeaths++;
    } else if (event.kind === "ultimate" && event.player !== null) {
      stats[event.player].ultimates++;
    }
  }

  replay.players.forEach((player, i) => {
    const s = stats[i];
    const { head, body, leg } = s.hits;
    s.hs.valorant = { part: head, total: head + body + leg };
    s.weaponKills.sort((a, b) => b.kills - a.kills);
    if (rounds > 0) {
      s.adr = s.damage / rounds;
      const score = valueAt(player.score, t);
      s.acs = score === null ? null : score / rounds;
    }

    const { equipped } = player;
    const current = valueAt(equipped, t);
    if (current !== null && current >= 0) {
      const item = replay.items[current];
      s.held = { item, magazine: valueAt(item.magazine, t), reserve: valueAt(item.reserve, t) };
    }
    // 라운드 시작 시점에 들고 있던 것부터 지금까지.
    const from = Math.max(0, lastIndexAtOrBefore(equipped.t, frame.roundStart));
    for (let j = from; j < equipped.t.length && equipped.t[j] <= t; j++) {
      const item = replay.items[equipped.v[j]];
      if (!item) continue;
      if (item.category === "sidearm") s.sidearm = item.name;
      else if (PRIMARY.includes(item.category)) s.primary = item.name;
    }
  });
  return stats;
}
