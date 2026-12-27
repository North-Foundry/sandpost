//! Turns `tracing` events into log entries.

use crate::{
    queue::Queue,
    record::{Record, append_field, printable},
};
use std::{
    error::Error,
    fmt::{Debug, Write},
    sync::{
        Arc,
        atomic::{AtomicU64, Ordering},
    },
};
use tracing::{
    Event, Level, Subscriber,
    field::{Field, Visit},
    span::{Attributes, Id, Record as SpanValues},
};
use tracing_subscriber::{Layer, layer::Context, registry::LookupSpan};

/// Most stack traces collected each second: an error that repeats needs only a few.
const MAXIMUM_BACKTRACES_PER_SECOND: u64 = 5;

/// Sends every event it receives to the writing thread.
pub(crate) struct EventLayer {
    queue: Arc<Queue>,
    backtraces: BacktraceBudget,
}

impl EventLayer {
    /**
     * Feed a queue.
     */
    pub(crate) fn new(queue: Arc<Queue>) -> Self {
        Self {
            queue,
            backtraces: BacktraceBudget::default(),
        }
    }
}

/// The values of a span, already written as text.
struct SpanFields(String);

impl<Registry> Layer<Registry> for EventLayer
where
    Registry: Subscriber + for<'span> LookupSpan<'span>,
{
    /**
     * Write the values a span starts with once, for all its events.
     */
    fn on_new_span(&self, attributes: &Attributes<'_>, id: &Id, context: Context<'_, Registry>) {
        let mut fields = SpanFields(String::new());
        attributes.record(&mut fields);
        if let Some(span) = context.span(id) {
            span.extensions_mut().insert(fields);
        }
    }

    /**
     * Add the values a span learns later.
     */
    fn on_record(&self, id: &Id, values: &SpanValues<'_>, context: Context<'_, Registry>) {
        if let Some(span) = context.span(id)
            && let Some(fields) = span.extensions_mut().get_mut::<SpanFields>()
        {
            values.record(fields);
        }
    }

    /**
     * Send an event with the values of the spans around it, and its stack when it is an error.
     */
    fn on_event(&self, event: &Event<'_>, context: Context<'_, Registry>) {
        let metadata = event.metadata();
        let mut record = Record::new(*metadata.level(), metadata.target(), "");
        event.record(&mut EventFields(&mut record));
        if let Some(scope) = context.event_scope(event) {
            for span in scope.from_root() {
                if let Some(fields) = span.extensions().get::<SpanFields>() {
                    record.add_written_fields(&fields.0);
                }
            }
        }
        if *metadata.level() == Level::ERROR && self.backtraces.take(record.instant.timestamp()) {
            record.capture_backtrace();
        }
        self.queue.push(record);
    }
}

impl Visit for SpanFields {
    /**
     * Write a value on the header line, whatever it contains.
     */
    fn record_debug(&mut self, field: &Field, value: &dyn Debug) {
        let value = printable(&format!("{value:?}")).replace('\n', " ");
        append_field(&mut self.0, field.name(), &value);
    }

    /**
     * Write a string without the quotes it does not need.
     */
    fn record_str(&mut self, field: &Field, value: &str) {
        append_field(
            &mut self.0,
            field.name(),
            &printable(value).replace('\n', " "),
        );
    }
}

/// Collects an event's values into its entry.
struct EventFields<'record>(&'record mut Record);

impl Visit for EventFields<'_> {
    /**
     * Take the message or any value that is not a string.
     */
    fn record_debug(&mut self, field: &Field, value: &dyn Debug) {
        let value = format!("{value:?}");
        self.record_str(field, &value);
    }

    /**
     * Take the message or a string.
     */
    fn record_str(&mut self, field: &Field, value: &str) {
        // The text comes first; a value with the same name must not replace it.
        if field.name() == "message" && !self.0.has_message() {
            self.0.set_message(value);
        } else {
            self.0.add_field(field.name(), value);
        }
    }

    /**
     * Take an error with everything that caused it.
     */
    fn record_error(&mut self, field: &Field, value: &(dyn Error + 'static)) {
        self.0.add_field(field.name(), &value.to_string());
        let mut cause = value.source();
        while let Some(error) = cause {
            let mut detail = String::from("caused by: ");
            let _ = write!(detail, "{error}");
            self.0.add_detail(&detail);
            cause = error.source();
        }
    }
}

/// Counts the stack traces of the current second.
#[derive(Default)]
struct BacktraceBudget {
    second: AtomicU64,
    used: AtomicU64,
}

impl BacktraceBudget {
    /**
     * Ask for one more stack trace. Threads that race at the turn of a second may get a few extra.
     */
    fn take(&self, second: i64) -> bool {
        let second = second as u64;
        if self.second.swap(second, Ordering::Relaxed) != second {
            self.used.store(0, Ordering::Relaxed);
        }
        self.used.fetch_add(1, Ordering::Relaxed) < MAXIMUM_BACKTRACES_PER_SECOND
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tracing_subscriber::prelude::*;

    #[derive(Debug, thiserror::Error)]
    #[error("could not save")]
    struct SaveError(#[source] std::io::Error);

    /**
     * Run code with a layer and return the entries it wrote.
     */
    fn entries(code: impl FnOnce()) -> Vec<String> {
        let queue = Arc::new(Queue::default());
        let subscriber = tracing_subscriber::registry().with(EventLayer::new(queue.clone()));
        tracing::subscriber::with_default(subscriber, code);
        let records = queue.take().unwrap().records;
        records.iter().map(Record::render).collect()
    }

    /**
     * Events carry their own values, those of their spans, causes and a stack.
     */
    #[test]
    fn events_are_complete() {
        let texts = entries(|| {
            let span =
                tracing::info_span!("request", request = "8f2a", user = tracing::field::Empty);
            span.record("user", "42");
            let _entered = span.enter();
            tracing::info!(message = 7, bytes = 12, "accepted");
            let error = SaveError(std::io::Error::other("disk is gone"));
            tracing::error!(error = &error as &dyn Error, "failed");
        });
        assert!(
            texts[0].contains("accepted message=7 bytes=12 request=8f2a user=42\n"),
            "{}",
            texts[0]
        );
        assert!(!texts[0].contains("stack:"));
        assert!(
            texts[1].contains("failed error=\"could not save\" request=8f2a"),
            "{}",
            texts[1]
        );
        assert!(
            texts[1].contains("    caused by: disk is gone\n"),
            "{}",
            texts[1]
        );
        assert!(texts[1].contains("    stack:\n"), "{}", texts[1]);
    }

    /**
     * A repeated error stops collecting stacks but is still written.
     */
    #[test]
    fn stacks_are_limited() {
        let budget = BacktraceBudget::default();
        let granted = (0..20).filter(|_| budget.take(7)).count() as u64;
        assert_eq!(granted, MAXIMUM_BACKTRACES_PER_SECOND);
        assert!(budget.take(8));
    }
}
