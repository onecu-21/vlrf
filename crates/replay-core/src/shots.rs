//! 사격 RPC 의 필드 행을 호출 단위로 묶고 발사자와 발사 방향을 해석한다.
//!
//! 효과 배열의 원소는 `(gameplay tag index, value)` 이다. 태그 번호는 리플레이마다
//! 다르며 이름은 체크포인트의 `NetworkGameplayTagNodeIndex` 선언에 있다.

use std::collections::HashMap;

use serde_json::Value;

use crate::calls::{CallGrouper, CallKey};
use crate::model::Shot;

pub(crate) const RPC_PREFIX: &str = "ReplayPlayContinuousEffectAtLocation.";
pub(crate) const TAG_GROUP: &str = "NetworkGameplayTagNodeIndex";
const SHOOTER_TAG: &str = "FiringState.FiringPlayerState";
const DIRECTION_TAG_PREFIX: &str = "FiringState.AttackVector.";

#[derive(Default)]
struct RawShot {
    t: u32,
    objects: Vec<(u32, u32)>,
    directions: Vec<(u32, [f64; 2])>,
}

#[derive(Default)]
pub(crate) struct ShotCollector {
    calls: Vec<RawShot>,
    grouper: CallGrouper,
    pub tags: HashMap<u32, String>,
}

impl ShotCollector {
    /// 패킷이 바뀌면 호출한다.
    pub fn end_packet(&mut self) {
        self.grouper.end_packet();
    }

    /// `param` 은 `RPC_PREFIX` 뒤의 이름, `json` 은 효과 배열의 `value_str`.
    pub fn push(&mut self, key: CallKey, t: u32, param: &str, json: Option<&str>) {
        if self.grouper.starts_new(key, param) {
            self.calls.push(RawShot {
                t,
                ..RawShot::default()
            });
        }
        let (Some(call), Some(json)) = (self.calls.last_mut(), json) else {
            return;
        };
        match param {
            "ObjectValues" => call.objects.extend(
                elements(json)
                    .filter_map(|(tag, value)| Some((tag, u32::try_from(value.as_u64()?).ok()?))),
            ),
            "VectorValues" => call
                .directions
                .extend(elements(json).filter_map(|(tag, value)| {
                    Some((tag, [value.get("x")?.as_f64()?, value.get("y")?.as_f64()?]))
                })),
            _ => {}
        }
    }

    /// 방향 값이 있는 호출 수. 해석 실패를 알리는 데 쓴다.
    pub fn candidates(&self) -> usize {
        self.calls
            .iter()
            .filter(|c| !c.directions.is_empty())
            .count()
    }

    /// `by_guid` 는 PlayerState·캐릭터 GUID → 플레이어 인덱스.
    pub fn resolve(&self, by_guid: &HashMap<u32, usize>) -> Vec<Shot> {
        let tag = |index: &u32| self.tags.get(index).map(String::as_str);
        let mut shots: Vec<Shot> = self
            .calls
            .iter()
            .filter_map(|call| {
                let player = call
                    .objects
                    .iter()
                    .find(|(index, _)| tag(index) == Some(SHOOTER_TAG))
                    .and_then(|(_, guid)| by_guid.get(guid).copied())?;
                let yaws: Vec<f32> = call
                    .directions
                    .iter()
                    .filter(|(index, [x, y])| {
                        tag(index).is_some_and(|name| name.starts_with(DIRECTION_TAG_PREFIX))
                            && x.hypot(*y) > 1e-3
                    })
                    .map(|(_, [x, y])| y.atan2(*x).to_degrees().rem_euclid(360.0) as f32)
                    .collect();
                (!yaws.is_empty()).then_some(Shot {
                    t: call.t,
                    player,
                    yaws,
                })
            })
            .collect();
        shots.sort_by_key(|s| s.t);
        shots
    }
}

/// `[{"tag":<u32|null>,"value":<value|null>}, ...]` 에서 둘 다 있는 원소.
fn elements(json: &str) -> impl Iterator<Item = (u32, Value)> {
    serde_json::from_str::<Vec<Value>>(json)
        .unwrap_or_default()
        .into_iter()
        .filter_map(|element| {
            let tag = u32::try_from(element.get("tag")?.as_u64()?).ok()?;
            let value = element.get("value").filter(|v| !v.is_null())?.clone();
            Some((tag, value))
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn groups_calls_and_resolves_direction() {
        let mut shots = ShotCollector::default();
        shots.tags.insert(1, SHOOTER_TAG.into());
        shots.tags.insert(2, format!("{DIRECTION_TAG_PREFIX}1"));
        let key = CallKey {
            actor: 1,
            object: None,
            handle: 0,
        };
        // 같은 키로 연달아 온 두 호출은 매개변수가 반복되는 지점에서 나뉜다.
        for t in [100, 200] {
            shots.push(
                key,
                t,
                "ObjectValues",
                Some(r#"[{"tag":1,"value":77},{"tag":null,"value":null}]"#),
            );
            shots.push(
                key,
                t,
                "VectorValues",
                Some(r#"[{"tag":2,"value":{"x":0.0,"y":-1.0,"z":0.0}}]"#),
            );
        }
        let resolved = shots.resolve(&HashMap::from([(77, 3)]));
        assert_eq!(resolved.len(), 2);
        assert_eq!((resolved[1].t, resolved[1].player), (200, 3));
        assert_eq!(resolved[0].yaws, [270.0]);
        assert!(shots.resolve(&HashMap::new()).is_empty());
    }
}
