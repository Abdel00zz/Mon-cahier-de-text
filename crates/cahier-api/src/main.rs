use std::{net::SocketAddr, sync::Arc};

use cahier_api::{build_router, AppState};
use cahier_core::calendar::HolidayCalendar;
use cahier_store::MemoryStore;
use tokio::net::TcpListener;
use tracing_subscriber::{fmt, EnvFilter};

#[tokio::main]
async fn main() {
    let filter = EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info"));
    fmt().with_env_filter(filter).json().init();

    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|value| value.parse().ok())
        .unwrap_or(8080);
    let address = SocketAddr::from(([0, 0, 0, 0], port));

    let state = AppState {
        calendar_store: Arc::new(MemoryStore::default()),
        fallback_calendar: HolidayCalendar {
            school_year: "2026-2027".into(),
            holidays: vec![],
            updated_at: None,
        },
    };

    let listener = TcpListener::bind(address)
        .await
        .expect("impossible d'ouvrir le port HTTP");
    tracing::info!(%address, "cahier-api prêt");

    axum::serve(listener, build_router(state))
        .with_graceful_shutdown(shutdown_signal())
        .await
        .expect("arrêt inattendu du serveur HTTP");
}

async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };

    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut signal) =
            tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        {
            signal.recv().await;
        }
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }
    tracing::info!("arrêt propre de cahier-api");
}
