/**
 * 미니맵 이미지, 좌표 변환 상수, 에이전트·무기의 이름과 아이콘은 VRF 에 없어서
 * valorant-api.com 에서 받는다. 요청에는 리플레이 내용이 담기지 않으며,
 * 실패해도 재생은 된다.
 */
import type { Replay } from "./types";

const API = "https://valorant-api.com/v1";

/** 월드 좌표(cm) → 미니맵 단위 좌표 [0, 1]. */
export type Projection = (x: number, y: number) => [number, number];

export interface MapAsset {
  name: string | null;
  image: HTMLImageElement | null;
  project: Projection;
}

export interface Agent {
  name: string;
  icon: HTMLImageElement | null;
}

interface ApiMap {
  mapUrl: string;
  displayName: string;
  displayIcon: string | null;
  xMultiplier: number;
  yMultiplier: number;
  xScalarToAdd: number;
  yScalarToAdd: number;
}

async function getData<T>(path: string): Promise<T> {
  const response = await fetch(`${API}${path}`, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return (await response.json()).data as T;
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

/** 맵 상수를 못 받았을 때: 모든 이동 위치가 들어오도록 맞춘다. 축 방향은 미니맵과 같다. */
export function fitProjection(replay: Replay): Projection {
  let [minX, maxX, minY, maxY] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const { track } of replay.players) {
    for (let i = 0; i < track.t.length; i++) {
      minX = Math.min(minX, track.x[i]);
      maxX = Math.max(maxX, track.x[i]);
      minY = Math.min(minY, track.y[i]);
      maxY = Math.max(maxY, track.y[i]);
    }
  }
  const span = Math.max(maxX - minX, maxY - minY, 1) * 1.08;
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  return (x, y) => [0.5 + (y - midY) / span, 0.5 - (x - midX) / span];
}

export async function loadMap(replay: Replay): Promise<MapAsset> {
  const maps = await getData<ApiMap[]>("/maps");
  const map = maps.find((m) => m.mapUrl.toLowerCase() === replay.mapPath.toLowerCase());
  if (!map?.xMultiplier || !map.yMultiplier || !map.displayIcon) {
    throw new Error(`미니맵 정보가 없는 맵입니다: ${replay.mapPath}`);
  }
  const image = await loadImage(map.displayIcon);
  if (!image) throw new Error("미니맵 이미지를 받지 못했습니다.");
  return {
    name: map.displayName,
    image,
    // 축이 교차한다: u 는 y, v 는 x 에서 나온다.
    project: (x, y) => [
      y * map.xMultiplier + map.xScalarToAdd,
      x * map.yMultiplier + map.yScalarToAdd,
    ],
  };
}

/** 무기 이름(소문자) → 아이콘. */
export async function loadWeapons(replay: Replay): Promise<Map<string, HTMLImageElement>> {
  const wanted = new Set(replay.items.map((item) => item.name.toLowerCase()));
  const all = await getData<{ displayName: string; displayIcon: string | null }[]>("/weapons");
  const entries = await Promise.all(
    all
      .filter((w) => wanted.has(w.displayName.toLowerCase()))
      .map(async (w) => {
        const image = w.displayIcon ? await loadImage(w.displayIcon) : null;
        return image ? ([w.displayName.toLowerCase(), image] as const) : null;
      }),
  );
  return new Map(entries.filter((e) => e !== null));
}

export async function loadAgents(replay: Replay): Promise<Map<string, Agent>> {
  const wanted = new Set(replay.players.flatMap((p) => p.characterId ?? []));
  const all = await getData<{ uuid: string; displayName: string; displayIcon: string }[]>(
    "/agents?isPlayableCharacter=true",
  );
  const entries = await Promise.all(
    all
      .filter((a) => wanted.has(a.uuid.toLowerCase()))
      .map(async (a) => {
        const agent: Agent = { name: a.displayName, icon: await loadImage(a.displayIcon) };
        return [a.uuid.toLowerCase(), agent] as const;
      }),
  );
  return new Map(entries);
}
