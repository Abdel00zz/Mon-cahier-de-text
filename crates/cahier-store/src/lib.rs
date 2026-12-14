//! Couche d'accès aux données (Firestore & Upstash Redis derrière des traits).
//!
//! Les routes HTTP dépendent uniquement des traits de ce crate : les tests
//! s'exécutent sur `MemoryStore` sans réseau ni identifiants cloud.

use async_trait::async_trait;
use cahier_core::calendar::HolidayCalendar;
use thiserror::Error;
use tokio::sync::RwLock;

#[derive(Debug, Error)]
pub enum StoreError {
    #[error("stockage temporairement indisponible : {0}")]
    Unavailable(String),
}

#[async_trait]
pub trait CalendarStore: Send + Sync {
    async fn get_calendar(&self) -> Result<Option<HolidayCalendar>, StoreError>;
    async fn set_calendar(&self, calendar: HolidayCalendar) -> Result<(), StoreError>;
}

/// Implémentation en mémoire pour le développement local et les tests de contrat.
#[derive(Default)]
pub struct MemoryStore {
    calendar: RwLock<Option<HolidayCalendar>>,
}

impl MemoryStore {
    pub fn with_calendar(calendar: HolidayCalendar) -> Self {
        Self {
            calendar: RwLock::new(Some(calendar)),
        }
    }
}

#[async_trait]
impl CalendarStore for MemoryStore {
    async fn get_calendar(&self) -> Result<Option<HolidayCalendar>, StoreError> {
        Ok(self.calendar.read().await.clone())
    }

    async fn set_calendar(&self, calendar: HolidayCalendar) -> Result<(), StoreError> {
        *self.calendar.write().await = Some(calendar);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn memory_store_roundtrips_calendar() {
        let store = MemoryStore::default();
        assert!(store.get_calendar().await.unwrap().is_none());

        let cal = HolidayCalendar {
            school_year: "2026-2027".into(),
            holidays: vec![],
            updated_at: None,
        };
        store.set_calendar(cal.clone()).await.unwrap();
        assert_eq!(store.get_calendar().await.unwrap(), Some(cal));
    }
}
