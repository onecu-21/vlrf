//! 브라우저용 진입점.

use wasm_bindgen::prelude::*;

/// VRF 파일 내용을 받아 재생 모델의 JSON 을 돌려준다.
#[wasm_bindgen]
pub fn parse(data: &[u8]) -> Result<String, JsError> {
    let replay = replay_core::load_bytes(data).map_err(|error| JsError::new(&error))?;
    serde_json::to_string(&replay).map_err(|error| JsError::new(&error.to_string()))
}
