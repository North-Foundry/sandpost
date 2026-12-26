//! The HTTP side of the endpoint: origin and token checks in front of the protocol service.
use crate::server::{Caller, SandpostServer};
use axum::{
    Json, Router,
    extract::{Request, State},
    http::{HeaderMap, StatusCode, header},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::any,
};
use rmcp::transport::streamable_http_server::{
    StreamableHttpServerConfig, StreamableHttpService, session::never::NeverSessionManager,
};
use sandpost_application::{Application, InstanceError};
use sandpost_web_api::{PublicOrigin, allowed_origin};

/// Path of the endpoint.
const ENDPOINT: &str = "/mcp";
/// Longest accepted request; tool arguments are far smaller.
const MAXIMUM_REQUEST_BYTES: usize = 256 * 1024;
/// Metadata locations clients probe for OAuth, which is not offered. They must not fall through to
/// the frontend, whose entry point would look like a malformed answer.
const AUTHORIZATION_METADATA_PATHS: [&str; 6] = [
    "/.well-known/oauth-protected-resource",
    "/.well-known/oauth-protected-resource/mcp",
    "/.well-known/oauth-authorization-server",
    "/.well-known/oauth-authorization-server/mcp",
    "/.well-known/openid-configuration",
    "/.well-known/openid-configuration/mcp",
];

/**
 * Build the endpoint's routes, to be merged into the runtime's HTTP router.
 */
pub fn router(application: Application) -> Router {
    let server = SandpostServer::new(application.clone());
    // The library's own host allow-list would refuse operators' public names. The origin check
    // below replaces it, and every request needs a token that browsers never attach themselves.
    let configuration = StreamableHttpServerConfig::default()
        .with_legacy_session_mode(false)
        .with_json_response(true)
        .with_max_request_body_bytes(MAXIMUM_REQUEST_BYTES)
        .disable_allowed_hosts();
    let service = StreamableHttpService::new(
        move || Ok(server.clone()),
        NeverSessionManager::default().into(),
        configuration,
    );
    let endpoint = Router::new()
        .route_service(ENDPOINT, service)
        // Only the endpoint asks for a token: `layer` would also cover the unknown paths of the router
        // that this one is merged into.
        .route_layer(middleware::from_fn_with_state(application, authenticate));
    AUTHORIZATION_METADATA_PATHS
        .into_iter()
        .fold(endpoint, |router, path| router.route(path, any(not_found)))
}

/**
 * Build the route that answers for a disabled endpoint, so the frontend never does.
 */
pub fn disabled_router() -> Router {
    Router::new().route(ENDPOINT, any(not_found))
}

/**
 * Report that nothing is served at a path.
 */
async fn not_found() -> StatusCode {
    StatusCode::NOT_FOUND
}

/**
 * Accept only requests from allowed origins that carry a valid access token.
 */
async fn authenticate(
    State(application): State<Application>,
    mut request: Request,
    next: Next,
) -> Response {
    let direct_secure = request.uri().scheme_str() == Some("https");
    let public_origin = request.extensions().get::<PublicOrigin>().cloned();
    // Only browsers send an origin; other programs are not subject to cross-site requests.
    if request.headers().contains_key(header::ORIGIN)
        && !allowed_origin(request.headers(), direct_secure, public_origin.as_ref())
    {
        return refusal(StatusCode::FORBIDDEN, "same_origin_required");
    }
    let Some(secret) = bearer(request.headers()).map(str::to_owned) else {
        return unauthorized();
    };
    match application.authenticate_access_token(&secret).await {
        Ok(principal) => {
            request
                .extensions_mut()
                .insert(Caller { principal, secret });
            next.run(request).await
        }
        Err(InstanceError::Authentication) => unauthorized(),
        Err(InstanceError::SetupRequired) => {
            refusal(StatusCode::SERVICE_UNAVAILABLE, "setup_required")
        }
        Err(error) => {
            tracing::error!(%error, "access token verification failed");
            refusal(StatusCode::INTERNAL_SERVER_ERROR, "instance_unavailable")
        }
    }
}

/**
 * Read the bearer credential; its scheme name is case-insensitive.
 */
fn bearer(headers: &HeaderMap) -> Option<&str> {
    let (scheme, credential) = headers
        .get(header::AUTHORIZATION)?
        .to_str()
        .ok()?
        .split_once(' ')?;
    scheme
        .eq_ignore_ascii_case("bearer")
        .then_some(credential.trim())
}

/**
 * Build a refusal with the stable JSON error shape of the HTTP API.
 */
fn refusal(status: StatusCode, error: &'static str) -> Response {
    (status, Json(serde_json::json!({ "error": error }))).into_response()
}

/**
 * Ask for an access token, without telling why the presented one was refused.
 */
fn unauthorized() -> Response {
    let mut response = refusal(StatusCode::UNAUTHORIZED, "access_token_required");
    response.headers_mut().insert(
        header::WWW_AUTHENTICATE,
        header::HeaderValue::from_static("Bearer realm=\"sandpost\""),
    );
    response
}
