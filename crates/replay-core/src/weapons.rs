//! 장비 클래스 경로 → 표시 이름과 분류. 이름은 리플레이에 없다.
//!
//! 표는 vrfkit 의 `tools/equippable_table.py` (Apache-2.0) 에서 옮겼다.
//! `Compact Pistol` 만 13.06 이후의 게임 내 이름 `Bandit` 으로 바꿨다.

/// (클래스 경로, 이름, 분류)
const TABLE: &[(&str, &str, &str)] = &[
    (
        "/Game/Characters/_Core/Equippable_Unarmed.Equippable_Unarmed_C",
        "Unarmed",
        "unarmed",
    ),
    (
        "/Game/Equippables/Melee/Ability_Melee_Base.Ability_Melee_Base_C",
        "Melee",
        "melee",
    ),
    (
        "/Game/Equippables/Bomb/BombEquippable.BombEquippable_C",
        "Spike",
        "bomb",
    ),
    (
        "/Game/Equippables/Guns/Sidearms/BasePistol/BasePistol.BasePistol_C",
        "Classic",
        "sidearm",
    ),
    (
        "/Game/Equippables/Guns/Sidearms/Slim/SawedOffShotgun.SawedOffShotgun_C",
        "Shorty",
        "sidearm",
    ),
    (
        "/Game/Equippables/Guns/Sidearms/AutoPistol/AutomaticPistol.AutomaticPistol_C",
        "Frenzy",
        "sidearm",
    ),
    (
        "/Game/Equippables/Guns/Sidearms/Luger/LugerPistol.LugerPistol_C",
        "Ghost",
        "sidearm",
    ),
    (
        "/Game/Equippables/Guns/Sidearms/Compact/CompactPistol.CompactPistol_C",
        "Bandit",
        "sidearm",
    ),
    (
        "/Game/Equippables/Guns/Sidearms/Revolver/RevolverPistol.RevolverPistol_C",
        "Sheriff",
        "sidearm",
    ),
    (
        "/Game/Equippables/Guns/SubMachineGuns/Vector/Vector.Vector_C",
        "Stinger",
        "smg",
    ),
    (
        "/Game/Equippables/Guns/SubMachineGuns/MP5/SubMachineGun_MP5.SubMachineGun_MP5_C",
        "Spectre",
        "smg",
    ),
    (
        "/Game/Equippables/Guns/Shotguns/PumpShotgun/PumpShotgun.PumpShotgun_C",
        "Bucky",
        "shotgun",
    ),
    (
        "/Game/Equippables/Guns/Shotguns/AutoShotgun/AutomaticShotgun.AutomaticShotgun_C",
        "Judge",
        "shotgun",
    ),
    (
        "/Game/Equippables/Guns/Rifles/Burst/AssaultRifle_Burst.AssaultRifle_Burst_C",
        "Bulldog",
        "rifle",
    ),
    (
        "/Game/Equippables/Guns/Rifles/BattleRifle/BattleRifle.BattleRifle_C",
        "Warden",
        "rifle",
    ),
    (
        "/Game/Equippables/Guns/SniperRifles/Dmr/DMR.DMR_C",
        "Guardian",
        "rifle",
    ),
    (
        "/Game/Equippables/Guns/SniperRifles/DMR/DMR.DMR_C",
        "Guardian",
        "rifle",
    ),
    (
        "/Game/Equippables/Guns/Rifles/Carbine/AssaultRifle_ACR.AssaultRifle_ACR_C",
        "Phantom",
        "rifle",
    ),
    (
        "/Game/Equippables/Guns/Rifles/AK/AssaultRifle_AK.AssaultRifle_AK_C",
        "Vandal",
        "rifle",
    ),
    (
        "/Game/Equippables/Guns/SniperRifles/Leversniper/LeverSniperRifle.LeverSniperRifle_C",
        "Marshal",
        "sniper",
    ),
    (
        "/Game/Equippables/Guns/SniperRifles/Boltsniper/BoltSniper.BoltSniper_C",
        "Operator",
        "sniper",
    ),
    (
        "/Game/Equippables/Guns/SniperRifles/Doublesniper/DS_Gun.DS_Gun_C",
        "Outlaw",
        "sniper",
    ),
    (
        "/Game/Equippables/Guns/HvyMachineGuns/LMG/LightMachineGun.LightMachineGun_C",
        "Ares",
        "machineGun",
    ),
    (
        "/Game/Equippables/Guns/HvyMachineGuns/HMG/HeavyMachineGun.HeavyMachineGun_C",
        "Odin",
        "machineGun",
    ),
    (
        "/Game/Characters/Deadeye/S0/Ability_Q/Gun/Gun_Deadeye_Q_Pistol.Gun_Deadeye_Q_Pistol_C",
        "Headhunter",
        "ability",
    ),
    (
        "/Game/Characters/Deadeye/S0/Ability_X/Gun_Giantslayer/Gun_Deadeye_X_Giantslayer_Prototype_FIreRatePrototype.Gun_Deadeye_X_Giantslayer_Prototype_FireRatePrototype_C",
        "Tour de Force",
        "ability",
    ),
];

/// 액터의 클래스 또는 아키타입 경로로 찾는다. 경로는 `Package.Class_C`,
/// 패키지만, `Default__Class_C` 중 하나의 형태다.
pub(crate) fn lookup(path: &str) -> Option<(&'static str, &'static str)> {
    TABLE.iter().find_map(|&(full, name, category)| {
        let (package, class) = full.rsplit_once('.')?;
        (path == full || path == package || path.strip_prefix("Default__") == Some(class))
            .then_some((name, category))
    })
}
