//! 프런트엔드로 보내는 리플레이 모델. `src/types.ts` 와 필드가 일치해야 한다.

use serde::Serialize;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Replay {
    pub build: String,
    /// 예: `/Game/Maps/Infinity/Infinity`
    pub map_path: String,
    pub duration_ms: u32,
    pub players: Vec<Player>,
    pub events: Vec<Event>,
    /// 시간순.
    pub shots: Vec<Shot>,
    /// 플레이어가 플레이어에게 준 피해. 시간순.
    pub hits: Vec<Hit>,
    /// 플레이어가 들었거나 피해를 준 장비.
    pub items: Vec<Item>,
    /// 해석 품질에 대한 안내. 비어 있으면 알려진 문제가 없다.
    pub warnings: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Player {
    /// 0 또는 1. 첫 라운드 시작 위치로 추정하며, 추정 불가 시 `None`.
    pub team: Option<u8>,
    /// 에이전트 UUID (header 의 playerLoadouts).
    pub character_id: Option<String>,
    pub track: Track,
    /// 값은 `Replay::items` 의 인덱스. 장비가 없으면 -1.
    pub equipped: Series,
    /// 보유 크레딧.
    pub money: Series,
    /// 누적 어시스트.
    pub assists: Series,
    /// 누적 전투 점수.
    pub score: Series,
}

/// 값이 바뀐 시점만 담은 시계열. 두 배열의 길이가 같다.
#[derive(Debug, Default, Serialize)]
pub struct Series {
    pub t: Vec<u32>,
    pub v: Vec<i32>,
}

impl Series {
    /// 시간순으로 호출해야 한다.
    pub fn push(&mut self, t: u32, v: i32) {
        if self.v.last() != Some(&v) {
            self.t.push(t);
            self.v.push(v);
        }
    }
}

/// 장비 액터 하나.
#[derive(Debug, Serialize)]
pub struct Item {
    pub name: String,
    /// `sidearm`, `smg`, `shotgun`, `rifle`, `sniper`, `machineGun`, `melee`,
    /// `ability`, `bomb`, `unarmed`, `other`.
    pub category: &'static str,
    pub magazine: Series,
    pub reserve: Series,
}

#[derive(Debug, Serialize)]
pub struct Hit {
    pub t: u32,
    pub attacker: usize,
    pub victim: usize,
    /// 남은 체력으로 자르기 전의 피해량.
    pub damage: f32,
    /// 0 몸통, 1 머리, 2 다리. 그 밖의 값은 부위가 없는 피해.
    pub region: Option<u8>,
    pub killed: bool,
    /// `Replay::items` 의 인덱스.
    pub item: Option<usize>,
}

/// 한 번의 발사. 탄착 지점은 알 수 없고 방향만 있다.
#[derive(Debug, Serialize)]
pub struct Shot {
    pub t: u32,
    /// `Replay::players` 의 인덱스.
    pub player: usize,
    /// 발사체별 수평 방향 (월드 좌표, 도). 산탄총은 여러 개다.
    pub yaws: Vec<f32>,
}

/// 시간순 위치 표본. 모든 배열의 길이가 같다.
#[derive(Debug, Default, Serialize)]
pub struct Track {
    pub t: Vec<u32>,
    /// 월드 좌표 (cm).
    pub x: Vec<i32>,
    pub y: Vec<i32>,
    pub z: Vec<i32>,
    /// 도 단위, 0..360.
    pub yaw: Vec<u16>,
}

#[derive(Debug, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Event {
    RoundStart {
        t: u32,
    },
    SwitchTeams {
        t: u32,
    },
    /// `killer`/`victim` 은 `Replay::players` 의 인덱스.
    Death {
        t: u32,
        killer: Option<usize>,
        victim: Option<usize>,
    },
    Ultimate {
        t: u32,
        player: Option<usize>,
    },
    Revive {
        t: u32,
        player: usize,
    },
    SpikePlanted {
        t: u32,
        position: Option<[i32; 2]>,
    },
    SpikeDefused {
        t: u32,
    },
    SpikeExploded {
        t: u32,
    },
}

impl Event {
    pub fn time(&self) -> u32 {
        match *self {
            Event::RoundStart { t }
            | Event::SwitchTeams { t }
            | Event::Death { t, .. }
            | Event::Ultimate { t, .. }
            | Event::Revive { t, .. }
            | Event::SpikePlanted { t, .. }
            | Event::SpikeDefused { t }
            | Event::SpikeExploded { t } => t,
        }
    }
}
