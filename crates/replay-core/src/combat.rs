//! 피해, 장비, 탄약, 점수, 크레딧.

use std::collections::HashMap;

use crate::calls::{CallGrouper, CallKey};
use crate::model::{Hit, Item, Series};
use crate::weapons;

const DAMAGE_PREFIXES: [&str; 2] = [
    "MulticastNotifyDamage_Point.",
    "MulticastNotifyDamage_Base.",
];

/// 필드 행의 값 부분.
#[derive(Clone, Copy, Default)]
pub(crate) struct Value {
    pub int: Option<i64>,
    pub float: Option<f64>,
    pub flag: Option<bool>,
}

#[derive(Clone, Copy)]
pub(crate) enum Stat {
    Equipped,
    Money,
    Assists,
    Score,
}

#[derive(Default)]
struct RawHit {
    t: u32,
    victim: u32,
    attacker: u32,
    damage: f64,
    region: Option<i64>,
    killed: bool,
    weapon: u32,
}

/// 플레이어별 시계열.
#[derive(Default)]
pub(crate) struct PlayerSeries {
    /// 값은 `Replay::items` 의 인덱스. 장비가 없으면 -1.
    pub equipped: Series,
    pub money: Series,
    pub assists: Series,
    pub score: Series,
}

#[derive(Default)]
pub(crate) struct CombatCollector {
    calls: CallGrouper,
    hits: Vec<RawHit>,
    /// (시각, 액터, 종류, 값)
    stats: Vec<(u32, u32, Stat, i64)>,
    /// (시각, 장비 액터, 탄약 컴포넌트, 값)
    ammo: Vec<(u32, u32, u32, i64)>,
    /// 액터 GUID → 클래스 또는 아키타입 경로.
    pub classes: HashMap<u32, Vec<String>>,
    /// 객체 GUID → 경로. 탄창과 예비 탄약을 구분한다.
    pub paths: HashMap<u32, String>,
}

impl CombatCollector {
    pub fn end_packet(&mut self) {
        self.calls.end_packet();
    }

    /// 관심 있는 필드면 기록한다.
    pub fn read(&mut self, t: u32, key: CallKey, group: &str, name: &str, value: Value) {
        if let Some(param) = DAMAGE_PREFIXES.iter().find_map(|p| name.strip_prefix(p)) {
            self.read_damage(t, key, param, value);
            return;
        }
        let Some(int) = value.int else { return };
        let stat = match name {
            "CurrentEquippable" if group.ends_with("AresInventory") => Stat::Equipped,
            "Money" if group.contains("MoneyManagementComponent") => Stat::Money,
            "AggregateAssists" if group.contains("BasicCombatStats") => Stat::Assists,
            "Score" if group.contains("PlayerScoreComponent") => Stat::Score,
            "AuthResourceAmount" if group.ends_with("AmmoComponent") => {
                if let Some(object) = key.object {
                    self.ammo.push((t, key.actor, object, int));
                }
                return;
            }
            _ => return,
        };
        self.stats.push((t, key.actor, stat, int));
    }

    fn read_damage(&mut self, t: u32, key: CallKey, param: &str, value: Value) {
        if self.calls.starts_new(key, param) {
            self.hits.push(RawHit {
                t,
                victim: key.actor,
                ..RawHit::default()
            });
        }
        let Some(hit) = self.hits.last_mut() else {
            return;
        };
        let guid = || value.int.and_then(|v| u32::try_from(v).ok()).unwrap_or(0);
        match param {
            "DamagerPlayerState" => hit.attacker = guid(),
            "EquippableUsed" => hit.weapon = guid(),
            "DamageDealt" => hit.damage = value.float.unwrap_or(0.0),
            "RegionalDamage" => hit.region = value.int,
            "bDamageKilledTarget" => hit.killed = value.flag.unwrap_or(false),
            _ => {}
        }
    }

    /// `by_guid` 는 PlayerState·캐릭터 GUID → 플레이어 인덱스.
    pub fn resolve(
        mut self,
        by_guid: &HashMap<u32, usize>,
        players: usize,
    ) -> (Vec<Item>, Vec<Hit>, Vec<PlayerSeries>) {
        let mut items = Vec::new();
        let mut item_by_actor: HashMap<u32, Option<usize>> = HashMap::new();
        let classes = &self.classes;
        let mut item = |actor: u32| -> Option<usize> {
            *item_by_actor.entry(actor).or_insert_with(|| {
                let (name, category) = describe(classes.get(&actor)?);
                items.push(Item {
                    name,
                    category,
                    magazine: Series::default(),
                    reserve: Series::default(),
                });
                Some(items.len() - 1)
            })
        };

        let mut series: Vec<PlayerSeries> = (0..players).map(|_| PlayerSeries::default()).collect();
        self.stats.sort_by_key(|(t, ..)| *t);
        for &(t, actor, stat, value) in &self.stats {
            let Some(&player) = by_guid.get(&actor) else {
                continue;
            };
            let target = &mut series[player];
            let Ok(value) = i32::try_from(value) else {
                continue;
            };
            match stat {
                Stat::Equipped => {
                    let index = u32::try_from(value)
                        .ok()
                        .filter(|&guid| guid != 0)
                        .and_then(&mut item)
                        .and_then(|i| i32::try_from(i).ok());
                    target.equipped.push(t, index.unwrap_or(-1));
                }
                Stat::Money => target.money.push(t, value),
                Stat::Assists => target.assists.push(t, value),
                Stat::Score => target.score.push(t, value),
            }
        }

        self.hits.sort_by_key(|h| h.t);
        let hits = self
            .hits
            .iter()
            .filter_map(|hit| {
                // 설치물이 맞은 피해는 대상이 플레이어가 아니라 제외된다.
                Some(Hit {
                    t: hit.t,
                    attacker: *by_guid.get(&hit.attacker)?,
                    victim: *by_guid.get(&hit.victim)?,
                    damage: hit.damage as f32,
                    region: hit.region.and_then(|r| u8::try_from(r).ok()),
                    killed: hit.killed,
                    item: (hit.weapon != 0).then(|| item(hit.weapon)).flatten(),
                })
            })
            .collect();

        self.ammo.sort_by_key(|(t, ..)| *t);
        for &(t, actor, object, value) in &self.ammo {
            let (Some(Some(index)), Some(path), Ok(value)) = (
                item_by_actor.get(&actor),
                self.paths.get(&object),
                i32::try_from(value),
            ) else {
                continue;
            };
            if path.ends_with("MagazineAmmo") {
                items[*index].magazine.push(t, value);
            } else if path.ends_with("ReserveAmmo") {
                items[*index].reserve.push(t, value);
            }
        }

        (items, hits, series)
    }
}

/// 표에 없는 장비는 스킬이면 `ability`, 아니면 클래스 이름 그대로 `other`.
fn describe(paths: &[String]) -> (String, &'static str) {
    if let Some((name, category)) = paths.iter().find_map(|p| weapons::lookup(p)) {
        return (name.to_owned(), category);
    }
    let path = paths.first().map(String::as_str).unwrap_or_default();
    let leaf = path.rsplit(['.', '/']).next().unwrap_or(path);
    let leaf = leaf.trim_start_matches("Default__").trim_end_matches("_C");
    if path.contains("Ability") {
        ("스킬".to_owned(), "ability")
    } else {
        (leaf.to_owned(), "other")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_hits_weapons_and_ammo() {
        let mut c = CombatCollector::default();
        c.classes
            .insert(50, vec!["Default__AssaultRifle_AK_C".into()]);
        c.paths.insert(60, "MagazineAmmo".into());
        let int = |v| Value {
            int: Some(v),
            ..Value::default()
        };
        let key = |actor, object| CallKey {
            actor,
            object,
            handle: 0,
        };
        c.read(
            1,
            key(20, Some(30)),
            "/Script/ShooterGame.AresInventory",
            "CurrentEquippable",
            int(50),
        );
        c.read(
            2,
            key(50, Some(60)),
            "/Script/ShooterGame.AmmoComponent",
            "AuthResourceAmount",
            int(25),
        );
        for _ in 0..2 {
            let name = |p: &str| format!("MulticastNotifyDamage_Point.{p}");
            c.read(3, key(21, None), "", &name("DamagerPlayerState"), int(10));
            c.read(3, key(21, None), "", &name("EquippableUsed"), int(50));
            c.read(3, key(21, None), "", &name("RegionalDamage"), int(1));
        }

        let by_guid = HashMap::from([(10, 0), (20, 0), (21, 1)]);
        let (items, hits, series) = c.resolve(&by_guid, 2);
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].name, "Vandal");
        assert_eq!(items[0].magazine.v, [25]);
        assert_eq!(series[0].equipped.v, [0]);
        assert_eq!(hits.len(), 2);
        assert_eq!((hits[0].attacker, hits[0].victim), (0, 1));
        assert_eq!((hits[0].region, hits[0].item), (Some(1), Some(0)));
    }
}
