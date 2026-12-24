//! Couche d'accès aux données (Firestore & Upstash Redis derrière des traits).
//!
//! Les routes HTTP dépendent uniquement des traits de ce crate : les tests
//! s'exécutent sur `MemoryStore` sans réseau ni identifiants cloud.

use std::sync::{Arc, PoisonError, RwLock};

use async_trait::async_trait;
use cahier_core::calendar::HolidayCalendar;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum StoreError {
    #[error("stockage temporairement indisponible : {0}")]
    Unavailable(String),
}

/// Le calendrier est partagé (`Arc`) : une lecture ne recopie jamais ses listes.
#[async_trait]
pub trait CalendarStore: Send + Sync {
    async fn get_calendar(&self) -> Result<Option<Arc<HolidayCalendar>>, StoreError>;
    async fn set_calendar(&self, calendar: Arc<HolidayCalendar>) -> Result<(), StoreError>;
}

/// Implémentation en mémoire pour le développement local et les tests de contrat.
#[derive(Default)]
pub struct MemoryStore {
    // Verrou tenu le temps d'une copie de pointeur, jamais pendant un `await`.
    calendar: RwLock<Option<Arc<HolidayCalendar>>>,
}

#[async_trait]
impl CalendarStore for MemoryStore {
    async fn get_calendar(&self) -> Result<Option<Arc<HolidayCalendar>>, StoreError> {
        let calendar = self.calendar.read().unwrap_or_else(PoisonError::into_inner);
        Ok(calendar.clone())
    }

    async fn set_calendar(&self, calendar: Arc<HolidayCalendar>) -> Result<(), StoreError> {
        *self
            .calendar
            .write()
            .unwrap_or_else(PoisonError::into_inner) = Some(calendar);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn memory_store_shares_the_calendar_without_copying_it() {
        let store = MemoryStore::default();
        assert!(store.get_calendar().await.unwrap().is_none());

        let calendar = HolidayCalendar::bundled();
        store.set_calendar(Arc::clone(&calendar)).await.unwrap();
        let stored = store.get_calendar().await.unwrap().unwrap();
        assert!(Arc::ptr_eq(&stored, &calendar));
    }
}
