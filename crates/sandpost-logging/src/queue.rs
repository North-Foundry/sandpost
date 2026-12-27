//! The queue between the threads that log and the one that writes.

use crate::record::Record;
use std::{
    collections::VecDeque,
    sync::{Condvar, Mutex, MutexGuard, PoisonError},
    time::Duration,
};

/// Entries waiting for the disk beyond which new ones are dropped.
const CAPACITY: usize = 16 * 1024;

/// What the writing thread takes at once.
pub(crate) struct Batch {
    pub(crate) records: Vec<Record>,
    /// Entries dropped since the previous batch.
    pub(crate) dropped: u64,
}

#[derive(Default)]
struct State {
    waiting: VecDeque<Record>,
    dropped: u64,
    /// Entries ever accepted, and how many of them have been written.
    accepted: u64,
    written: u64,
    closed: bool,
}

/// A bounded queue whose senders never wait for the disk.
#[derive(Default)]
pub(crate) struct Queue {
    state: Mutex<State>,
    arrived: Condvar,
    progressed: Condvar,
}

impl Queue {
    /**
     * Hand over an entry; a full queue drops it and counts it.
     */
    pub(crate) fn push(&self, record: Record) {
        let mut state = self.lock();
        if state.waiting.len() >= CAPACITY {
            state.dropped += 1;
            return;
        }
        self.accept(&mut state, record);
    }

    /**
     * Hand over an entry that must not be lost, even when the queue is full.
     */
    pub(crate) fn push_important(&self, record: Record) {
        self.accept(&mut self.lock(), record);
    }

    /**
     * Wait for entries. None means that the queue is closed and empty.
     */
    pub(crate) fn take(&self) -> Option<Batch> {
        let mut state = self
            .arrived
            .wait_while(self.lock(), |state| {
                state.waiting.is_empty() && state.dropped == 0 && !state.closed
            })
            .unwrap_or_else(PoisonError::into_inner);
        if state.waiting.is_empty() && state.dropped == 0 {
            return None;
        }
        Some(Batch {
            records: state.waiting.drain(..).collect(),
            dropped: std::mem::take(&mut state.dropped),
        })
    }

    /**
     * Report that a batch has reached the disk, or never will.
     */
    pub(crate) fn complete(&self, count: usize) {
        self.lock().written += count as u64;
        self.progressed.notify_all();
    }

    /**
     * Wait until everything accepted so far is written, at most for the given time.
     */
    pub(crate) fn flush(&self, limit: Duration) {
        let state = self.lock();
        let goal = state.accepted;
        drop(
            self.progressed
                .wait_timeout_while(state, limit, |state| state.written < goal),
        );
    }

    /**
     * Let the reader end once it has taken what is left; a program's queue lives as long as it does.
     */
    #[cfg(test)]
    pub(crate) fn close(&self) {
        self.lock().closed = true;
        self.arrived.notify_all();
    }

    /**
     * Append an entry and wake the writing thread.
     */
    fn accept(&self, state: &mut State, record: Record) {
        state.waiting.push_back(record);
        state.accepted += 1;
        self.arrived.notify_one();
    }

    /**
     * Lock the state, which a panic elsewhere cannot leave half changed.
     */
    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tracing::Level;

    /**
     * A full queue drops ordinary entries, counts them, and still accepts important ones.
     */
    #[test]
    fn full_queue_drops_and_counts() {
        let queue = Queue::default();
        for _ in 0..CAPACITY + 5 {
            queue.push(Record::new(Level::INFO, "test", "ordinary"));
        }
        queue.push_important(Record::new(Level::ERROR, "test", "important"));
        let batch = queue.take().unwrap();
        assert_eq!((batch.records.len(), batch.dropped), (CAPACITY + 1, 5));
        queue.close();
        assert!(queue.take().is_none());
    }

    /**
     * Flushing gives up when nobody writes.
     */
    #[test]
    fn flush_is_bounded() {
        let queue = Queue::default();
        queue.push(Record::new(Level::INFO, "test", "stuck"));
        queue.flush(Duration::from_millis(20));
        assert_eq!(queue.take().unwrap().records.len(), 1);
    }
}
