//! Envoi des notifications Web Push (VAPID) — socle de la phase 4.

use async_trait::async_trait;
use serde::{Deserialize, Serialize};
use thiserror::Error;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PushSubscription {
    pub endpoint: String,
    pub p256dh: String,
    pub auth: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PushPayload {
    pub title: String,
    pub body: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
}

#[derive(Debug, Error)]
pub enum PushError {
    #[error("abonnement push expiré ou invalide")]
    Gone,
    #[error("échec d'envoi push : {0}")]
    Transport(String),
    #[error("envoi push non branché : la route Node s'en charge")]
    Unavailable,
}

#[async_trait]
pub trait PushSender: Send + Sync {
    async fn send(
        &self,
        subscription: &PushSubscription,
        payload: &PushPayload,
    ) -> Result<(), PushError>;
}

/// Implémentation neutre utilisée tant que la route `/api/notify` reste sur Node.
///
/// Elle refuse l'envoi au lieu de répondre « envoyé » : un rappel jamais parti
/// ne doit pas être compté comme livré.
#[derive(Default, Clone, Copy)]
pub struct NoopPushSender;

#[async_trait]
impl PushSender for NoopPushSender {
    async fn send(
        &self,
        _subscription: &PushSubscription,
        _payload: &PushPayload,
    ) -> Result<(), PushError> {
        Err(PushError::Unavailable)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn l_expediteur_neutre_ne_pretend_jamais_avoir_envoye() {
        let subscription = PushSubscription {
            endpoint: "https://push.example/abonnement".into(),
            p256dh: "cle".into(),
            auth: "secret".into(),
        };
        let payload = PushPayload {
            title: "Rappel".into(),
            body: "Séance à remplir".into(),
            url: None,
        };
        let outcome = NoopPushSender.send(&subscription, &payload).await;
        assert!(matches!(outcome, Err(PushError::Unavailable)));
    }
}
