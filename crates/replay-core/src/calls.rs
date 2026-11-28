//! RPC 매개변수는 필드 행 하나씩 온다. 호출 번호가 없으므로 연속한 같은 키를
//! 한 호출로 보고, 매개변수가 반복되면 다음 호출로 나눈다.

/// 한 RPC 호출을 구분하는 값 (패킷 안에서).
#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) struct CallKey {
    pub actor: u32,
    pub object: Option<u32>,
    pub handle: u32,
}

#[derive(Default)]
pub(crate) struct CallGrouper {
    /// 마지막 호출과 지금까지 받은 매개변수 이름.
    open: Option<(CallKey, Vec<String>)>,
}

impl CallGrouper {
    /// 패킷이 바뀌면 호출한다.
    pub fn end_packet(&mut self) {
        self.open = None;
    }

    /// 이 매개변수가 새 호출의 시작이면 `true`.
    pub fn starts_new(&mut self, key: CallKey, param: &str) -> bool {
        if let Some((open, seen)) = &mut self.open
            && *open == key
            && !seen.iter().any(|p| p == param)
        {
            seen.push(param.to_owned());
            return false;
        }
        self.open = Some((key, vec![param.to_owned()]));
        true
    }
}
