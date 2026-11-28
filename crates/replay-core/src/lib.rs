//! VRF 파일을 2D 리플레이 모델로 변환한다.
//!
//! 컨테이너, Oodle 압축 해제, 네트워크 복제 해석은 `vrfkit` 이 담당하고,
//! 이 크레이트는 2D 재생에 필요한 값만 추려 낸다.

mod build;
mod calls;
mod combat;
mod model;
mod shots;
mod weapons;

use std::convert::Infallible;
use std::path::Path;

use vrfkit::{CheckpointEvent, FieldRecord, ReadOptions, ReplayEvent, ReplayReader};

pub use model::{Event, Hit, Item, Player, Replay, Series, Shot, Track};

use build::{Collector, RawKind, Sample};
use calls::CallKey;

const RESURRECT_FIELD: &str = "MulticastReceivePlayerResurrectEvent.ResurrectedPlayer";

/// `SpawnedCharacter` 와 `Subject` 를 복제하는 PlayerState 클래스.
const PLAYER_STATE_GROUPS: [&str; 2] = [
    "/Game/GameModes/Bomb/BombPlayerState.BombPlayerState_C",
    "/Game/GameModes/_Development/Swiftplay_EndOfRoundCredits/Swiftplay_EoRCredits_PlayerState.Swiftplay_EoRCredits_PlayerState_C",
];

pub fn load(path: impl AsRef<Path>) -> Result<Replay, String> {
    let data = std::fs::read(path).map_err(|error| format!("파일을 읽지 못했습니다: {error}"))?;
    load_bytes(&data)
}

/// 파일 전체를 담은 바이트에서 읽는다. 브라우저(wasm)에서도 쓴다.
pub fn load_bytes(data: &[u8]) -> Result<Replay, String> {
    let mut collector = Collector::default();
    let mut bad_events = 0_u64;

    // 사격 태그의 이름을 얻으려면 체크포인트의 선언이 필요하다.
    let options = ReadOptions::default().with_checkpoints(true);
    let mut tag_group = None;

    let summary = ReplayReader::new()
        .read_with_options(data, options, |event| {
            match event {
                ReplayEvent::Metadata(preamble) => {
                    let header = &preamble.header;
                    collector.build = header.replay_version.branch.clone();
                    collector.map_path = header
                        .level_names_and_times
                        .first()
                        .map(|(name, _)| name.clone())
                        .unwrap_or_default();
                    collector.duration_ms = preamble.info.length_in_ms.max(0) as u32;
                    collector.game_data = header.game_specific_data.clone();
                }
                ReplayEvent::Records(batch) => {
                    collector.shots.end_packet();
                    collector.combat.end_packet();
                    for field in batch.fields {
                        read_field(&mut collector, field);
                    }
                    for m in batch.movement {
                        collector.push_sample(
                            m.character_net_guid,
                            Sample {
                                t: m.time_ms,
                                x: m.pos_x,
                                y: m.pos_y,
                                z: m.pos_z,
                                yaw: m.yaw,
                            },
                        );
                    }
                    for actor in batch.actors {
                        if actor.event == "open" {
                            let paths = [&actor.class_path, &actor.archetype_path];
                            collector.combat.classes.insert(
                                actor.actor_net_guid,
                                paths.into_iter().flatten().cloned().collect(),
                            );
                        }
                        let is_bomb = actor.event == "open"
                            && [&actor.class_path, &actor.archetype_path]
                                .into_iter()
                                .flatten()
                                .any(|path| path.contains("TimedBomb"));
                        if let (true, Some(x), Some(y)) = (is_bomb, actor.spawn_x, actor.spawn_y) {
                            collector.bombs.push((actor.time_ms, [x, y]));
                        }
                    }
                }
                ReplayEvent::ContainerEvent(chunk) => {
                    match event_kind(&chunk.group, chunk.payload) {
                        Ok(Some(kind)) => collector.events.push((chunk.time1, kind)),
                        Ok(None) => {}
                        Err(()) => bad_events += 1,
                    }
                }
                ReplayEvent::Checkpoint(CheckpointEvent::ExportGroup(group)) => {
                    if group.group_path == shots::TAG_GROUP {
                        tag_group = Some((group.checkpoint.checkpoint_index, group.ordinal));
                    }
                }
                ReplayEvent::Checkpoint(CheckpointEvent::ExportField(field)) => {
                    if tag_group == Some((field.checkpoint.checkpoint_index, field.group_ordinal)) {
                        collector
                            .shots
                            .tags
                            .insert(field.handle, field.rendered_name.clone());
                    }
                }
                _ => {}
            }
            Ok::<(), Infallible>(())
        })
        .map_err(|error| format!("리플레이를 해석하지 못했습니다: {error}"))?;

    let mut warnings = Vec::new();
    let lost = summary.network.lost_content_blocks();
    if lost > 0 {
        warnings.push(format!("해석하지 못한 콘텐츠 블록이 {lost}개 있습니다."));
    }
    if bad_events > 0 {
        warnings.push(format!(
            "형식이 다른 이벤트 {bad_events}개를 건너뛰었습니다."
        ));
    }
    collector.combat.paths = summary
        .net_guids
        .into_iter()
        .map(|record| (record.net_guid, record.path))
        .collect();
    collector.finish(warnings)
}

/// 복제 필드 한 행에서 전투, 사격, 부활, 플레이어 식별 정보를 읽는다.
fn read_field(collector: &mut Collector, field: &FieldRecord) {
    let Some(name) = field.field_name.as_deref() else {
        return;
    };
    let guid = || {
        field
            .value_i64
            .and_then(|v| u32::try_from(v).ok())
            .filter(|&v| v != 0)
    };
    let key = CallKey {
        actor: field.actor_net_guid,
        object: field.object_net_guid,
        handle: field.handle,
    };
    collector.combat.read(
        field.time_ms,
        key,
        &field.group_path,
        name,
        combat::Value {
            int: field.value_i64,
            float: field.value_f64,
            flag: field.value_bool,
        },
    );

    if let Some(param) = name.strip_prefix(shots::RPC_PREFIX) {
        collector
            .shots
            .push(key, field.time_ms, param, field.value_str.as_deref());
    } else if name == RESURRECT_FIELD {
        if let Some(actor) = guid() {
            collector
                .events
                .push((field.time_ms, RawKind::Revive { actor }));
        }
    } else if field.object_net_guid.is_none() && PLAYER_STATE_GROUPS.contains(&&*field.group_path) {
        match name {
            "Subject" => {
                if let Some(subject) = &field.value_str {
                    collector
                        .states
                        .entry(field.actor_net_guid)
                        .or_default()
                        .subject = Some(subject.clone());
                }
            }
            // 연결이 끊기면 0 이 다시 오므로 0 은 무시한다.
            "SpawnedCharacter" => {
                if let Some(guid) = guid() {
                    let state = collector.states.entry(field.actor_net_guid).or_default();
                    if !state.characters.contains(&guid) {
                        state.characters.push(guid);
                    }
                }
            }
            _ => {}
        }
    }
}

/// 명세 08: `event_type: u32, arguments: u32[argc], name: FString, seconds: f32`.
/// 모르는 group 은 `Ok(None)`.
fn event_kind(group: &str, payload: &[u8]) -> Result<Option<RawKind>, ()> {
    let word = |index: usize| -> Result<u32, ()> {
        let bytes = payload.get(index * 4..index * 4 + 4).ok_or(())?;
        Ok(u32::from_le_bytes(bytes.try_into().map_err(|_| ())?))
    };
    let (code, kind) = match group {
        "roundStarted" => (2, RawKind::RoundStart),
        "switchTeams" => (3, RawKind::SwitchTeams),
        "spikePlanted" => (4, RawKind::SpikePlanted),
        "spikeDefused" => (5, RawKind::SpikeDefused),
        "spikeExploded" => (6, RawKind::SpikeExploded),
        "characterDeath" => (
            8,
            RawKind::Death {
                killer: word(1)?,
                victim: word(2)?,
            },
        ),
        "characterUltimateUsed" => (11, RawKind::Ultimate { actor: word(1)? }),
        _ => return Ok(None),
    };
    if word(0)? == code {
        Ok(Some(kind))
    } else {
        Err(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_spec_death_example() {
        // 명세 08 의 실제 사망 이벤트 앞부분.
        let payload = [8, 0, 0, 0, 0x60, 5, 0, 0, 0x90, 4, 0, 0];
        assert!(matches!(
            event_kind("characterDeath", &payload),
            Ok(Some(RawKind::Death {
                killer: 1376,
                victim: 1168
            }))
        ));
        assert!(event_kind("characterDeath", &payload[..8]).is_err());
        assert!(matches!(event_kind("unknown", &payload), Ok(None)));
    }
}
