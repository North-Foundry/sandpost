//! Bounds on how many calls of one access token may wait at the same time.
use sandpost_core::AccessTokenIdentifier;
use std::{
    collections::HashMap,
    sync::{Arc, Mutex, PoisonError},
};

/// Most calls of one token that may wait at the same time.
pub(crate) const MAXIMUM_CONCURRENT_WAITS: usize = 4;

/// Waiting calls by token; tokens without any are absent.
#[derive(Clone, Default)]
pub(crate) struct Waits(Arc<Mutex<HashMap<AccessTokenIdentifier, usize>>>);

/// One waiting call, counted until it is dropped.
pub(crate) struct Wait {
    waits: Waits,
    token: AccessTokenIdentifier,
}

impl Waits {
    /**
     * Count one more waiting call, or refuse it when the token already has the most allowed.
     */
    pub(crate) fn begin(&self, token: AccessTokenIdentifier) -> Option<Wait> {
        let mut waits = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        let count = waits.entry(token).or_default();
        if *count >= MAXIMUM_CONCURRENT_WAITS {
            return None;
        }
        *count += 1;
        Some(Wait {
            waits: self.clone(),
            token,
        })
    }
}

impl Drop for Wait {
    /**
     * Stop counting the call however it ended, including cancellation.
     */
    fn drop(&mut self) {
        let mut waits = self.waits.0.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(count) = waits.get_mut(&self.token) {
            *count -= 1;
            if *count == 0 {
                waits.remove(&self.token);
            }
        }
    }
}
