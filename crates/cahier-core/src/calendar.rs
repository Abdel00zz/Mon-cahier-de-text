//! Calendrier scolaire : même contrat JSON et mêmes règles de validation que
//! `src/domain/calendar/calendarData.ts`, même fichier source.

use std::{
    collections::HashSet,
    sync::{Arc, LazyLock},
};

use serde::{Deserialize, Serialize};
use thiserror::Error;

/// Calendrier officiel livré avec l'application, partagé avec le client.
const BUNDLED_JSON: &str = include_str!("../../../public/vacances-jourferie.json");

static BUNDLED: LazyLock<Arc<HolidayCalendar>> = LazyLock::new(|| {
    let raw: HolidayCalendar =
        serde_json::from_str(BUNDLED_JSON).expect("public/vacances-jourferie.json illisible");
    Arc::new(
        raw.normalized()
            .expect("public/vacances-jourferie.json invalide"),
    )
});

#[derive(Debug, Error, PartialEq, Eq)]
#[error("calendrier invalide : {0}")]
pub struct CalendarError(&'static str);

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SchoolYear {
    pub libelle: String,
    pub debut: String,
    pub fin: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PublicHolidayKind {
    National,
    Religieux,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PublicHoliday {
    pub date: String,
    pub nom: String,
    #[serde(rename = "type")]
    pub kind: PublicHolidayKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub approximatif: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct VacationPeriod {
    pub nom: String,
    pub debut: String,
    pub fin: String,
}

/// Réponse de `/api/calendar`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HolidayCalendar {
    pub version: u32,
    pub pays: String,
    pub fuseau: String,
    pub annee_scolaire: SchoolYear,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub annees_scolaires: Vec<SchoolYear>,
    pub jours_feries: Vec<PublicHoliday>,
    pub vacances: Vec<VacationPeriod>,
}

impl HolidayCalendar {
    /// Calendrier livré avec l'application, lu et validé une seule fois.
    pub fn bundled() -> Arc<Self> {
        Arc::clone(&BUNDLED)
    }

    /// Valide le calendrier, retire les espaces superflus et trie les dates.
    pub fn normalized(mut self) -> Result<Self, CalendarError> {
        trim(&mut self.pays);
        trim(&mut self.fuseau);
        if self.version == 0 || self.pays.is_empty() || self.fuseau.is_empty() {
            return Err(CalendarError("version, pays ou fuseau"));
        }

        if !self.annee_scolaire.is_valid()
            || !self.annees_scolaires.iter().all(SchoolYear::is_valid)
        {
            return Err(CalendarError("année scolaire"));
        }
        self.annees_scolaires.sort_by(|a, b| a.debut.cmp(&b.debut));
        let mut labels = HashSet::new();
        if !self
            .annees_scolaires
            .iter()
            .all(|year| labels.insert(year.libelle.as_str()))
        {
            return Err(CalendarError("années scolaires dupliquées"));
        }
        if self
            .annees_scolaires
            .windows(2)
            .any(|pair| pair[1].debut <= pair[0].fin)
        {
            return Err(CalendarError("années scolaires qui se chevauchent"));
        }

        for holiday in &mut self.jours_feries {
            trim(&mut holiday.nom);
            if holiday.nom.is_empty() || !is_iso_date(&holiday.date) {
                return Err(CalendarError("jour férié"));
            }
        }
        for period in &mut self.vacances {
            trim(&mut period.nom);
            if period.nom.is_empty() || !is_period(&period.debut, &period.fin) {
                return Err(CalendarError("vacances"));
            }
        }
        self.jours_feries.sort_by(|a, b| a.date.cmp(&b.date));
        self.vacances.sort_by(|a, b| a.debut.cmp(&b.debut));
        Ok(self)
    }

    /// Indique si une date ISO (`YYYY-MM-DD`) est fériée ou en vacances.
    pub fn is_holiday(&self, iso_date: &str) -> bool {
        self.jours_feries.iter().any(|day| day.date == iso_date)
            || self
                .vacances
                .iter()
                .any(|period| (period.debut.as_str()..=period.fin.as_str()).contains(&iso_date))
    }
}

impl SchoolYear {
    fn is_valid(&self) -> bool {
        let label = self.libelle.as_bytes();
        let labelled = label.len() == 9
            && label[4] == b'-'
            && label
                .iter()
                .enumerate()
                .all(|(index, byte)| index == 4 || byte.is_ascii_digit());
        labelled && is_period(&self.debut, &self.fin)
    }
}

fn trim(value: &mut String) {
    let trimmed = value.trim();
    if trimmed.len() != value.len() {
        *value = trimmed.to_owned();
    }
}

fn is_period(start: &str, end: &str) -> bool {
    is_iso_date(start) && is_iso_date(end) && start <= end
}

/// `YYYY-MM-DD` existant dans le calendrier grégorien.
pub fn is_iso_date(value: &str) -> bool {
    let bytes = value.as_bytes();
    if bytes.len() != 10 || bytes[4] != b'-' || bytes[7] != b'-' {
        return false;
    }
    let number = |range: std::ops::Range<usize>| {
        bytes[range].iter().try_fold(0u32, |total, byte| {
            byte.is_ascii_digit()
                .then(|| total * 10 + u32::from(byte - b'0'))
        })
    };
    let (Some(year), Some(month), Some(day)) = (number(0..4), number(5..7), number(8..10)) else {
        return false;
    };
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    let last_day = match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if leap => 29,
        2 => 28,
        _ => return false,
    };
    (1..=last_day).contains(&day)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bundled() -> HolidayCalendar {
        HolidayCalendar::bundled().as_ref().clone()
    }

    #[test]
    fn bundled_calendar_keeps_every_field_of_the_shared_file() {
        let source: serde_json::Value = serde_json::from_str(BUNDLED_JSON).unwrap();
        let served = serde_json::to_value(bundled()).unwrap();
        for (field, value) in served.as_object().unwrap() {
            assert_eq!(value, &source[field], "champ {field}");
        }
        assert!(!bundled().vacances.is_empty() && !bundled().jours_feries.is_empty());
    }

    #[test]
    fn detects_public_holidays_and_vacation_bounds() {
        let calendar = bundled();
        let period = &calendar.vacances[0];
        assert!(calendar.is_holiday(&period.debut));
        assert!(calendar.is_holiday(&period.fin));
        assert!(calendar.is_holiday(&calendar.jours_feries[0].date));
        assert!(!calendar.is_holiday("1999-01-04"));
    }

    #[test]
    fn rejects_what_the_typescript_validator_rejects() {
        let mut reversed = bundled();
        let period = &mut reversed.vacances[0];
        std::mem::swap(&mut period.debut, &mut period.fin);
        assert_eq!(reversed.normalized(), Err(CalendarError("vacances")));

        let mut impossible = bundled();
        impossible.jours_feries[0].date = "2027-02-29".into();
        assert_eq!(impossible.normalized(), Err(CalendarError("jour férié")));

        let mut duplicated = bundled();
        duplicated.annees_scolaires = vec![duplicated.annee_scolaire.clone(); 2];
        assert!(duplicated.normalized().is_err());
    }

    #[test]
    fn validates_iso_dates() {
        assert!(is_iso_date("2028-02-29"));
        for invalid in [
            "2027-02-29",
            "2027-13-01",
            "2027-00-10",
            "2027-1-01",
            "27/01/2027",
            "",
        ] {
            assert!(!is_iso_date(invalid), "{invalid}");
        }
    }
}
