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

#[derive(Clone)]
pub struct AppState {
    pub calendar_store: Arc<dyn CalendarStore>,
    pub fallback_calendar: HolidayCalendar,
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
struct ErrorBody<'a> {
    error: &'a str,
}

fn store_error_response(error: StoreError) -> Response {
    tracing::error!(%error, "erreur de stockage");
    (
        StatusCode::SERVICE_UNAVAILABLE,
        Json(ErrorBody {
            error: "Service temporairement indisponible.",
        }),
    )
        .into_response()
}

/// Construit le routeur HTTP avec propagation de `x-request-id` et traces JSON.
pub fn build_router(state: AppState) -> Router {
    let request_id_header = HeaderName::from_static("x-request-id");

    Router::new()
        .route("/api/health", get(health_handler))
        .route("/api/calendar", get(calendar_handler))
        .with_state(state)
        .layer(TraceLayer::new_for_http())
        .layer(PropagateRequestIdLayer::new(request_id_header.clone()))
        .layer(SetRequestIdLayer::new(request_id_header, UuidRequestId))
}

async fn health_handler() -> impl IntoResponse {
    (
        StatusCode::OK,
        [(header::CACHE_CONTROL, HeaderValue::from_static("no-store"))],
        Json(HealthStatus::ok(APP_VERSION)),
    )
}

async fn calendar_handler(State(state): State<AppState>) -> Response {
    match state.calendar_store.get_calendar().await {
        Ok(stored) => {
            let calendar = stored.unwrap_or_else(|| state.fallback_calendar.clone());
            (
                StatusCode::OK,
                [(
                    header::CACHE_CONTROL,
                    HeaderValue::from_static("public, max-age=60, stale-while-revalidate=300"),
                )],
                Json(calendar),
            )
                .into_response()
        }
        Err(error) => store_error_response(error),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::body::Body;
    use cahier_store::MemoryStore;
    use tower::ServiceExt;

    fn test_state() -> AppState {
        AppState {
            calendar_store: Arc::new(MemoryStore::default()),
            fallback_calendar: HolidayCalendar {
                school_year: "2026-2027".into(),
                holidays: vec![],
                updated_at: None,
            },
        }
    }

    #[tokio::test]
    async fn health_endpoint_returns_ok_and_request_id() {
        let app = build_router(test_state());
        let response = app
            .oneshot(Request::builder().uri("/api/health").body(Body::empty()).unwrap())
            .await
            .unwrap();

        assert_eq!(response.status(), StatusCode::OK);
        assert!(response.headers().contains_key("x-request-id"));
    }

    #[tokio::test]
    async fn calendar_endpoint_matches_node_cache_headers() {
        let app = build_router(test_state());
        let response = app
            .oneshot(Request::builder().uri("/api/calendar").body(Body::empty()).unwrap())
            .await
            .unwrap();

        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(
            response.headers().get(header::CACHE_CONTROL).unwrap(),
            "public, max-age=60, stale-while-revalidate=300"
        );
    }
}
