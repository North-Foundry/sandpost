//! Record HTTP requests, and cancel their handlers and response streams when shutdown begins.

use super::supervision::wait_for_shutdown;
use axum::{
    body::Body,
    extract::{MatchedPath, Request, State},
    http::{Method, StatusCode},
    middleware::Next,
    response::{IntoResponse, Response},
};
use std::{
    sync::atomic::{AtomicU64, Ordering},
    time::{Duration, Instant},
};
use tokio::sync::watch;
use tokio_stream::{StreamExt, wrappers::WatchStream};
use tracing::Instrument;

/// Time after which a request is worth a warning.
const SLOW_REQUEST: Duration = Duration::from_secs(1);

/// Numbers requests, so that what happens during one can be found.
static NEXT_REQUEST: AtomicU64 = AtomicU64::new(1);

/**
 * Record each request with its outcome and duration. Only the route's pattern is written: the actual
 * path may hold the token of a shared link, and the query what the user searches for.
 */
pub(super) async fn log_request(request: Request, next: Next) -> Response {
    let method = request.method().clone();
    let route = request
        .extensions()
        .get::<MatchedPath>()
        .map_or_else(|| "interface".to_owned(), |path| path.as_str().to_owned());
    let number = NEXT_REQUEST.fetch_add(1, Ordering::Relaxed);
    let span = tracing::info_span!("http", request = number);
    async move {
        let started = Instant::now();
        let response = next.run(request).await;
        let elapsed = started.elapsed();
        let status = response.status().as_u16();
        let milliseconds = elapsed.as_millis();
        // Agents wait for mail through the MCP endpoint, so there a long call is normal.
        let slow = elapsed >= SLOW_REQUEST && route != "/mcp";
        if status >= 500 || slow {
            tracing::warn!(%method, route, status, milliseconds, slow, "HTTP request");
        } else if matches!(method, Method::GET | Method::HEAD | Method::OPTIONS) {
            tracing::debug!(%method, route, status, milliseconds, "HTTP request");
        } else {
            tracing::info!(%method, route, status, milliseconds, "HTTP request");
        }
        response
    }
    .instrument(span)
    .await
}

/// Cancel active handler work and terminate response streams on runtime shutdown.
pub(super) async fn cancel_on_shutdown(
    State(shutdown): State<watch::Receiver<bool>>,
    request: Request,
    next: Next,
) -> Response {
    if *shutdown.borrow() {
        return StatusCode::SERVICE_UNAVAILABLE.into_response();
    }

    let response = tokio::select! {
        biased;
        _ = wait_for_shutdown(shutdown.clone()) => {
            return StatusCode::SERVICE_UNAVAILABLE.into_response();
        }
        response = next.run(request) => response,
    };
    let (parts, body) = response.into_parts();
    let shutdown_stream = WatchStream::new(shutdown)
        .filter(|stopped| *stopped)
        .map(|_| None)
        .chain(tokio_stream::iter([None]));
    let body = Body::from_stream(
        body.into_data_stream()
            .map(Some)
            .chain(tokio_stream::iter([None]))
            .merge(shutdown_stream)
            .take_while(Option::is_some)
            .filter_map(|item| item),
    );
    Response::from_parts(parts, body)
}

#[cfg(test)]
mod tests;
