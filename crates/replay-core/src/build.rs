//! 디코더에서 모은 원시 관측값을 `Replay` 모델로 조립한다.

use std::collections::{BTreeMap, HashMap};

use crate::combat::CombatCollector;
use crate::model::{Event, Player, Replay, Series, Track};
use crate::shots::ShotCollector;

/// 캐릭터당 표본 최소 간격. 원본은 약 128 Hz 이고 약 16 Hz 로 줄인다.
const SAMPLE_INTERVAL_MS: u32 = 60;

/// 숨겨진 액터가 대기하는 위치. x 와 z 를 함께 검사해야 낙사와 구분된다.
const PARK_X: f32 = -50_000.0;
const PARK_Z: f32 = -49_900.0;
const PARK_RADIUS: f32 = 2_000.0;

/// 설치 이벤트와 TimedBomb 액터 생성 시각의 허용 오차.
const BOMB_MATCH_MS: u32 = 1_500;

/// 같은 플레이어의 부활 알림이 이 간격 안에 반복되면 하나로 본다.
const REVIVE_DEDUP_MS: u32 = 1_000;

#[derive(Clone, Copy)]
pub(crate) struct Sample {
    pub t: u32,
    pub x: f32,
    pub y: f32,
    pub z: f32,
    pub yaw: f32,
}

#[derive(Default)]
pub(crate) struct PlayerState {
    pub subject: Option<String>,
    /// 재접속하면 캐릭터가 새로 생기므로 여러 개일 수 있다.
    pub characters: Vec<u32>,
}

#[derive(Clone, Copy)]
pub(crate) enum RawKind {
    RoundStart,
    SwitchTeams,
    Death { killer: u32, victim: u32 },
    Ultimate { actor: u32 },
    Revive { actor: u32 },
    SpikePlanted,
    SpikeDefused,
    SpikeExploded,
}

#[derive(Default)]
pub(crate) struct Collector {
    pub build: String,
    pub map_path: String,
    pub duration_ms: u32,
    pub game_data: Vec<String>,
    /// PlayerState actor GUID 기준.
    pub states: BTreeMap<u32, PlayerState>,
    /// 캐릭터 GUID 기준.
    pub samples: HashMap<u32, Vec<Sample>>,
    pub events: Vec<(u32, RawKind)>,
    /// (생성 시각, 위치)
    pub bombs: Vec<(u32, [f32; 2])>,
    pub shots: ShotCollector,
    pub combat: CombatCollector,
}

impl Collector {
    pub fn push_sample(&mut self, character: u32, sample: Sample) {
        let finite = sample.x.is_finite() && sample.y.is_finite() && sample.z.is_finite();
        let parked =
            (sample.x - PARK_X).abs() <= PARK_RADIUS && (sample.z - PARK_Z).abs() <= PARK_RADIUS;
        if !finite || parked {
            return;
        }
        let track = self.samples.entry(character).or_default();
        if track
            .last()
            .is_none_or(|last| sample.t.abs_diff(last.t) >= SAMPLE_INTERVAL_MS)
        {
            track.push(sample);
        }
    }

    pub fn finish(mut self, mut warnings: Vec<String>) -> Result<Replay, String> {
        let agents = agents_by_subject(&self.game_data);
        let mut players = Vec::new();
        let mut by_guid = HashMap::new();

        for (state_guid, state) in &self.states {
            let mut samples: Vec<Sample> = state
                .characters
                .iter()
                .filter_map(|guid| self.samples.remove(guid))
                .flatten()
                .collect();
            if samples.is_empty() {
                continue;
            }
            samples.sort_by_key(|s| s.t);

            let index = players.len();
            by_guid.insert(*state_guid, index);
            by_guid.extend(state.characters.iter().map(|guid| (*guid, index)));

            let mut track = Track::default();
            for s in samples {
                track.t.push(s.t);
                track.x.push(s.x.round() as i32);
                track.y.push(s.y.round() as i32);
                track.z.push(s.z.round() as i32);
                track.yaw.push(s.yaw.rem_euclid(360.0) as u16);
            }
            players.push(Player {
                team: None,
                character_id: state
                    .subject
                    .as_ref()
                    .and_then(|subject| agents.get(subject).cloned()),
                track,
                equipped: Series::default(),
                money: Series::default(),
                assists: Series::default(),
                score: Series::default(),
            });
        }

        if players.is_empty() {
            return Err("플레이어 이동 데이터를 찾지 못했습니다.".into());
        }

        self.events.sort_by_key(|(t, _)| *t);
        let mut unresolved = 0_usize;
        let mut resolve = |guid: u32| {
            let found = by_guid.get(&guid).copied();
            if found.is_none() && guid != 0 {
                unresolved += 1;
            }
            found
        };
        let mut last_revive = HashMap::new();
        let events: Vec<Event> = self
            .events
            .iter()
            .filter_map(|&(t, kind)| {
                Some(match kind {
                    RawKind::Revive { actor } => {
                        let player = resolve(actor)?;
                        if last_revive
                            .insert(player, t)
                            .is_some_and(|previous| t - previous <= REVIVE_DEDUP_MS)
                        {
                            return None;
                        }
                        Event::Revive { t, player }
                    }
                    RawKind::RoundStart => Event::RoundStart { t },
                    RawKind::SwitchTeams => Event::SwitchTeams { t },
                    RawKind::Death { killer, victim } => Event::Death {
                        t,
                        killer: resolve(killer),
                        victim: resolve(victim),
                    },
                    RawKind::Ultimate { actor } => Event::Ultimate {
                        t,
                        player: resolve(actor),
                    },
                    RawKind::SpikePlanted => Event::SpikePlanted {
                        t,
                        position: self
                            .bombs
                            .iter()
                            .filter(|(spawned, _)| spawned.abs_diff(t) <= BOMB_MATCH_MS)
                            .min_by_key(|(spawned, _)| spawned.abs_diff(t))
                            .map(|(_, [x, y])| [x.round() as i32, y.round() as i32]),
                    },
                    RawKind::SpikeDefused => Event::SpikeDefused { t },
                    RawKind::SpikeExploded => Event::SpikeExploded { t },
                })
            })
            .collect();

        let shots = self.shots.resolve(&by_guid);
        if shots.is_empty() && self.shots.candidates() > 0 {
            warnings.push("사격 데이터를 해석하지 못했습니다.".into());
        }
        let (items, hits, series) =
            std::mem::take(&mut self.combat).resolve(&by_guid, players.len());
        for (player, series) in players.iter_mut().zip(series) {
            player.equipped = series.equipped;
            player.money = series.money;
            player.assists = series.assists;
            player.score = series.score;
        }

        if unresolved > 0 {
            warnings.push(format!(
                "이벤트의 객체 ID {unresolved}개를 플레이어에 연결하지 못했습니다."
            ));
        }
        if !assign_teams(&mut players, &events) {
            warnings.push("시작 위치로 팀을 구분하지 못했습니다.".into());
        }

        Ok(Replay {
            build: self.build,
            map_path: self.map_path,
            duration_ms: self.duration_ms,
            players,
            events,
            shots,
            hits,
            items,
            warnings,
        })
    }
}

/// header 의 game-specific data 중 playerLoadouts 문서에서 subject → characterId.
fn agents_by_subject(game_data: &[String]) -> HashMap<String, String> {
    game_data
        .iter()
        .filter_map(|text| {
            serde_json::from_str::<serde_json::Value>(text.trim_end_matches('\0')).ok()
        })
        .filter_map(|doc| doc.get("playerLoadouts")?.as_array().cloned())
        .flatten()
        .filter_map(|loadout| {
            Some((
                loadout.get("subject")?.as_str()?.to_owned(),
                loadout.get("characterId")?.as_str()?.to_lowercase(),
            ))
        })
        .collect()
}

/// 라운드 시작 직후에는 두 팀이 각자의 진영에 모여 있다. 가장 먼 두 플레이어를
/// 기준점으로 삼아 나머지를 가까운 쪽에 배정한다. 5:5 처럼 균등하게 갈리는 첫
/// 라운드를 사용한다.
fn assign_teams(players: &mut [Player], events: &[Event]) -> bool {
    if players.len() < 2 || players.len() % 2 != 0 {
        return false;
    }
    let starts = events.iter().filter_map(|e| match e {
        Event::RoundStart { t } => Some(*t),
        _ => None,
    });
    for start in starts {
        let positions: Option<Vec<(f64, f64)>> = players
            .iter()
            .map(|p| position_at(&p.track, start.saturating_add(2_000)))
            .collect();
        let Some(positions) = positions else { continue };
        let distance = |a: usize, b: usize| {
            (positions[a].0 - positions[b].0).hypot(positions[a].1 - positions[b].1)
        };
        let Some((a, b)) = (0..positions.len())
            .flat_map(|a| (a + 1..positions.len()).map(move |b| (a, b)))
            .max_by(|&(a, b), &(c, d)| distance(a, b).total_cmp(&distance(c, d)))
        else {
            continue;
        };
        let teams: Vec<u8> = (0..positions.len())
            .map(|i| u8::from(distance(i, b) < distance(i, a)))
            .collect();
        if teams.iter().filter(|&&team| team == 0).count() == players.len() / 2 {
            for (player, team) in players.iter_mut().zip(teams) {
                player.team = Some(team);
            }
            return true;
        }
    }
    false
}

fn position_at(track: &Track, time: u32) -> Option<(f64, f64)> {
    let index = track.t.partition_point(|&t| t <= time).checked_sub(1)?;
    Some((f64::from(track.x[index]), f64::from(track.y[index])))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample(t: u32, x: f32, y: f32) -> Sample {
        Sample {
            t,
            x,
            y,
            z: 0.0,
            yaw: 0.0,
        }
    }

    #[test]
    fn drops_parked_and_too_frequent_samples() {
        let mut c = Collector::default();
        c.push_sample(1, sample(0, 0.0, 0.0));
        c.push_sample(1, sample(8, 1.0, 0.0));
        c.push_sample(1, sample(64, 2.0, 0.0));
        c.push_sample(
            1,
            Sample {
                z: PARK_Z,
                ..sample(128, PARK_X, 0.0)
            },
        );
        assert_eq!(c.samples[&1].len(), 2);
    }

    #[test]
    fn links_players_agents_teams_and_events() {
        let mut c = Collector {
            game_data: vec![r#"{"playerLoadouts":[{"subject":"s0","characterId":"ABC"}]}"#.into()],
            ..Collector::default()
        };
        for (i, x) in [0.0_f32, 100.0, 9_000.0, 9_100.0].into_iter().enumerate() {
            let state = 10 + i as u32;
            let character = 20 + i as u32;
            c.states.insert(
                state,
                PlayerState {
                    subject: Some(format!("s{i}")),
                    characters: vec![character],
                },
            );
            c.push_sample(character, sample(0, x, 0.0));
        }
        c.events.push((
            500,
            RawKind::Death {
                killer: 20,
                victim: 22,
            },
        ));
        c.events.push((0, RawKind::RoundStart));

        let replay = c.finish(Vec::new()).unwrap();
        let teams: Vec<_> = replay.players.iter().map(|p| p.team.unwrap()).collect();
        assert_eq!(teams, [0, 0, 1, 1]);
        assert_eq!(replay.players[0].character_id.as_deref(), Some("abc"));
        assert!(matches!(
            replay.events[1],
            Event::Death {
                killer: Some(0),
                victim: Some(2),
                ..
            }
        ));
        assert!(replay.warnings.is_empty());
    }
}
