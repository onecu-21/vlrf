//! `cargo run --release -p replay-core --example summary -- <file.vrf>`
//! 플레이어 식별자 없이 집계값만 출력한다.

fn main() -> Result<(), String> {
    let path = std::env::args_os()
        .nth(1)
        .ok_or("usage: summary <file.vrf>")?;
    let started = std::time::Instant::now();
    let replay = replay_core::load(path)?;
    println!(
        "{} {} {} ms, parsed in {:?}",
        replay.build,
        replay.map_path,
        replay.duration_ms,
        started.elapsed()
    );
    for (i, p) in replay.players.iter().enumerate() {
        let bounds = |v: &[i32]| (v.iter().min().copied(), v.iter().max().copied());
        println!(
            "player {i}: team {:?}, agent {}, {} samples, x {:?}, y {:?}",
            p.team,
            p.character_id.is_some(),
            p.track.t.len(),
            bounds(&p.track.x),
            bounds(&p.track.y),
        );
    }
    let count = |f: fn(&replay_core::Event) -> bool| replay.events.iter().filter(|e| f(e)).count();
    use replay_core::Event as E;
    println!(
        "rounds {}, deaths {}, plants {} (with position {}), ultimates {}",
        count(|e| matches!(e, E::RoundStart { .. })),
        count(|e| matches!(e, E::Death { .. })),
        count(|e| matches!(e, E::SpikePlanted { .. })),
        count(|e| matches!(
            e,
            E::SpikePlanted {
                position: Some(_),
                ..
            }
        )),
        count(|e| matches!(e, E::Ultimate { .. })),
    );
    // 부활 없이 같은 라운드에 두 번 죽은 경우는 놓친 부활을 뜻할 수 있다.
    let mut dead = std::collections::HashSet::new();
    let mut unexplained = 0;
    for event in &replay.events {
        match *event {
            E::RoundStart { .. } => dead.clear(),
            E::Revive { player, .. } => {
                dead.remove(&player);
            }
            E::Death {
                victim: Some(victim),
                ..
            } => unexplained += usize::from(!dead.insert(victim)),
            _ => {}
        }
    }
    println!(
        "revives {}, repeated deaths without revive {unexplained}",
        count(|e| matches!(e, E::Revive { .. })),
    );
    println!(
        "shots {} ({} projectiles), shooters {}",
        replay.shots.len(),
        replay.shots.iter().map(|s| s.yaws.len()).sum::<usize>(),
        replay
            .shots
            .iter()
            .map(|s| s.player)
            .collect::<std::collections::HashSet<_>>()
            .len(),
    );
    // 발사 방향과 시선의 차이. 작을수록 방향 해석이 맞다.
    let mut offsets: Vec<f32> = replay
        .shots
        .iter()
        .filter_map(|shot| {
            let track = &replay.players[shot.player].track;
            let i = track.t.partition_point(|&t| t <= shot.t).checked_sub(1)?;
            let difference = shot.yaws[0] - f32::from(track.yaw[i]);
            Some(((difference + 540.0) % 360.0 - 180.0).abs())
        })
        .collect();
    offsets.sort_by(f32::total_cmp);
    if let Some(median) = offsets.get(offsets.len() / 2) {
        println!("median angle between shot and view: {median:.1} deg");
    }
    // 피해 기록의 처치 수는 사망 이벤트 수와 비슷해야 한다.
    println!(
        "hits {} (killing {}, with weapon {}), items {}",
        replay.hits.len(),
        replay.hits.iter().filter(|h| h.killed).count(),
        replay.hits.iter().filter(|h| h.item.is_some()).count(),
        replay.items.len(),
    );
    let mut names = std::collections::BTreeMap::<(&str, &str), usize>::new();
    for item in &replay.items {
        *names.entry((item.category, &item.name)).or_default() += 1;
    }
    println!("items by name {names:?}");
    println!(
        "items with magazine {}, with reserve {}",
        replay
            .items
            .iter()
            .filter(|i| !i.magazine.t.is_empty())
            .count(),
        replay
            .items
            .iter()
            .filter(|i| !i.reserve.t.is_empty())
            .count(),
    );
    for (i, player) in replay.players.iter().enumerate() {
        let enemy: Vec<_> = replay
            .hits
            .iter()
            .filter(|h| h.attacker == i && replay.players[h.victim].team != player.team)
            .collect();
        let region = |r| {
            enemy
                .iter()
                .filter(|h| {
                    h.region == Some(r)
                        && h.item.is_some_and(|item| {
                            !matches!(replay.items[item].category, "melee" | "ability" | "other")
                        })
                })
                .count()
        };
        println!(
            "player {i}: equip changes {}, money {:?}, assists {:?}, score {:?}, damage {:.0}, kills {}, head/body/leg {}/{}/{}",
            player.equipped.t.len(),
            player.money.v.last(),
            player.assists.v.last(),
            player.score.v.last(),
            enemy.iter().map(|h| h.damage).sum::<f32>(),
            enemy.iter().filter(|h| h.killed).count(),
            region(1),
            region(0),
            region(2),
        );
    }
    for warning in &replay.warnings {
        println!("warning: {warning}");
    }
    Ok(())
}
