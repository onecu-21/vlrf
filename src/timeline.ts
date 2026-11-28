/**
 * 두 단계 타임라인. 위는 라운드 선택, 아래는 현재 라운드만 크게 보여 준다.
 * 플레이어를 선택하면 그 플레이어의 킬/데스/부활만 표시한다.
 */
import type { Replay, ReplayEvent } from "./types";

export interface Round {
  /** 0 부터 시작. 첫 라운드 전 구간은 -1. */
  index: number;
  start: number;
  end: number;
  events: ReplayEvent[];
}

export interface Tally {
  kills: number;
  deaths: number;
}

export interface Mark {
  t: number;
  type: "kill" | "death" | "revive" | "plant" | "defuse" | "explode";
  /** 색을 정할 플레이어. */
  player: number | null;
  text: string;
}

export function splitRounds(replay: Replay): Round[] {
  const starts = replay.events.filter((e) => e.kind === "roundStart").map((e) => e.t);
  const bounds = starts.length && starts[0] === 0 ? starts : [0, ...starts];
  const offset = bounds.length - starts.length;
  return bounds.map((start, i) => {
    const end = bounds[i + 1] ?? Math.max(start + 1, replay.durationMs);
    const last = i === bounds.length - 1;
    return {
      index: i - offset,
      start,
      end,
      events: replay.events.filter((e) => e.t >= start && (e.t < end || last)),
    };
  });
}

export function roundAt(rounds: Round[], t: number): Round {
  return rounds.findLast((r) => r.start <= t) ?? rounds[0];
}

export function tally(events: ReplayEvent[], player: number): Tally {
  const result = { kills: 0, deaths: 0 };
  for (const e of events) {
    if (e.kind !== "death") continue;
    if (e.victim === player) result.deaths++;
    else if (e.killer === player) result.kills++;
  }
  return result;
}

export function marksFor(
  round: Round,
  selected: number | null,
  name: (index: number | null) => string,
): Mark[] {
  return round.events.flatMap((e): Mark[] => {
    switch (e.kind) {
      case "death": {
        const text = `${name(e.killer)} → ${name(e.victim)}`;
        if (selected === null) return [{ t: e.t, type: "death", player: e.victim, text }];
        if (e.victim === selected) return [{ t: e.t, type: "death", player: e.victim, text }];
        if (e.killer === selected) return [{ t: e.t, type: "kill", player: e.victim, text }];
        return [];
      }
      case "revive":
        return selected === null || selected === e.player
          ? [{ t: e.t, type: "revive", player: e.player, text: `${name(e.player)} 부활` }]
          : [];
      case "spikePlanted":
        return [{ t: e.t, type: "plant", player: null, text: "스파이크 설치" }];
      case "spikeDefused":
        return [{ t: e.t, type: "defuse", player: null, text: "스파이크 해체" }];
      case "spikeExploded":
        return [{ t: e.t, type: "explode", player: null, text: "스파이크 폭발" }];
      default:
        return [];
    }
  });
}
