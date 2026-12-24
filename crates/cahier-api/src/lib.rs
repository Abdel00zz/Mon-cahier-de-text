//! Serveur HTTP Axum — motif strangler derrière les mêmes contrats `/api/*`.

use std::sync::Arc;

use axum::{
    extract::State,
    http::{header, HeaderName, HeaderValue, Request, StatusCode},
    response::{IntoResponse, Response},
    routing::get,
    Json, Router,
};
use cahier_core::{calendar::HolidayCalendar, health::HealthStatus};
use cahier_store::{CalendarStore, StoreError};
use serde::Serialize;
use tower_http::{
    request_id::{MakeRequestId, PropagateRequestIdLayer, RequestId, SetRequestIdLayer},
    trace::TraceLayer,
};
use uuid::Uuid;

pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");

const NO_STORE: HeaderValue = HeaderValue::from_static("no-store");
const CALENDAR_CACHE: HeaderValue =
    HeaderValue::from_static("public, max-age=60, stale-while-revalidate=300");

#[derive(Clone)]
pub struct AppState {
    pub calendar_store: Arc<dyn CalendarStore>,
}

#[derive(Clone, Default)]
struct UuidRequestId;

impl MakeRequestId for UuidRequestId {
    fn make_request_id<B>(&mut self, _request: &Request<B>) -> Option<RequestId> {
        let id = Uuid::new_v4().to_string();
        HeaderValue::from_str(&id).ok().map(RequestId::new)
    }
}

#[derive(Serialize)]
struct ErrorBody {
    error: &'static str,
}

/// Une erreur n'est jamais mise en cache : le client doit pouvoir réessayer.
fn error_response(status: StatusCode, error: &'static str) -> Response {
    (
        status,
        [(header::CACHE_CONTROL, NO_STORE)],
        Json(ErrorBody { error }),
    )
        .into_response()
}

fn store_error_response(error: StoreError) -> Response {
    tracing::error!(%error, "erreur de stockage");
    error_response(
        StatusCode::SERVICE_UNAVAILABLE,
        "Service temporairement indisponible.",
    )
}

async fn method_not_allowed() -> Response {
    let mut response = error_response(StatusCode::METHOD_NOT_ALLOWED, "Méthode non autorisée.");
    response
        .headers_mut()
        .insert(header::ALLOW, HeaderValue::from_static("GET, HEAD"));
    response
}

/// Construit le routeur HTTP avec propagation de `x-request-id` et traces JSON.
pub fn build_router(state: AppState) -> Router {
    let request_id_header = HeaderName::from_static("x-request-id");

    Router::new()
        .route(
            "/api/health",
            get(health_handler).fallback(method_not_allowed),
        )
        .route(
            "/api/calendar",
            get(calendar_handler).fallback(method_not_allowed),
        )
        .with_state(state)
        // Le dernier calque ajouté s'exécute en premier : l'identifiant est posé
        // avant la trace, puis recopié dans la réponse.
        .layer(PropagateRequestIdLayer::new(request_id_header.clone()))
        .layer(TraceLayer::new_for_http())
        .layer(SetRequestIdLayer::new(request_id_header, UuidRequestId))
}

async fn health_handler() -> impl IntoResponse {
    (
        [(header::CACHE_CONTROL, NO_STORE)],
        Json(HealthStatus::ok(APP_VERSION)),
    )
}

/// Calendrier enregistré par l'administration, sinon calendrier officiel livré.
async fn calendar_handler(State(state): State<AppState>) -> Response {
    match state.calendar_store.get_calendar().await {
        Ok(stored) => {
            let calendar = stored.unwrap_or_else(HolidayCalendar::bundled);
            (
                [(header::CACHE_CONTROL, CALENDAR_CACHE)],
                Json(calendar.as_ref()),
            )
                .into_response()
        }
        Err(error) => store_error_response(error),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::body::{to_bytes, Body};
    use cahier_store::MemoryStore;
    use tower::ServiceExt;

    async fn send(store: MemoryStore, method: &str, path: &str) -> Response {
        let state = AppState {
            calendar_store: Arc::new(store),
        };
        let request = Request::builder()
            .method(method)
            .uri(path)
            .body(Body::empty())
            .unwrap();
        build_router(state).oneshot(request).await.unwrap()
    }

    async fn json(response: Response) -> serde_json::Value {
        let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
        serde_json::from_slice(&body).unwrap()
    }

    #[tokio::test]
    async fn health_endpoint_returns_ok_and_request_id() {
        let response = send(MemoryStore::default(), "GET", "/api/health").await;
        assert_eq!(response.status(), StatusCode::OK);
        assert!(response.headers().contains_key("x-request-id"));
    }

    #[tokio::test]
    async fn calendar_endpoint_falls_back_to_the_official_calendar() {
        let response = send(MemoryStore::default(), "GET", "/api/calendar").await;
        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(response.headers()[header::CACHE_CONTROL], CALENDAR_CACHE);
        let expected = serde_json::to_value(HolidayCalendar::bundled().as_ref()).unwrap();
        assert_eq!(json(response).await, expected);
    }

    #[tokio::test]
    async fn calendar_endpoint_prefers_the_stored_calendar() {
        let mut calendar = HolidayCalendar::bundled().as_ref().clone();
        calendar.version += 1;
        let store = MemoryStore::default();
        store
            .set_calendar(Arc::new(calendar.clone()))
            .await
            .unwrap();
        let body = json(send(store, "GET", "/api/calendar").await).await;
        assert_eq!(body["version"], calendar.version);
    }

    #[tokio::test]
    async fn other_methods_get_the_node_error_body() {
        let response = send(MemoryStore::default(), "POST", "/api/calendar").await;
        assert_eq!(response.status(), StatusCode::METHOD_NOT_ALLOWED);
        assert_eq!(response.headers()[header::CACHE_CONTROL], NO_STORE);
        assert_eq!(json(response).await["error"], "Méthode non autorisée.");
    }
}
