use serde::{Deserialize, Serialize};

/// Réponse de la sonde de santé (`/api/health`), phase 4 de la feuille de route.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HealthStatus {
    pub status: &'static str,
    pub service: &'static str,
    pub version: &'static str,
}

impl HealthStatus {
    pub const fn ok(version: &'static str) -> Self {
        Self {
            status: "ok",
            service: "cahier-api",
            version,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn health_status_reports_ok() {
        let health = HealthStatus::ok("0.1.0");
        assert_eq!(health.status, "ok");
        assert_eq!(health.service, "cahier-api");
        assert_eq!(health.version, "0.1.0");
    }
}
