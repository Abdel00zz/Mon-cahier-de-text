use serde::{Deserialize, Serialize};

/// Période de vacances ou jour férié (contrat JSON identique à `api/calendar.ts`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HolidayPeriod {
    pub id: String,
    pub start: String,
    pub end: String,
    pub label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label_ar: Option<String>,
}

/// Calendrier scolaire officiel servi par `/api/calendar`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HolidayCalendar {
    pub school_year: String,
    pub holidays: Vec<HolidayPeriod>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub updated_at: Option<String>,
}

impl HolidayCalendar {
    /// Indique si une date ISO (`YYYY-MM-DD`) tombe dans une période de vacances.
    pub fn is_holiday(&self, iso_date: &str) -> bool {
        self.holidays
            .iter()
            .any(|period| iso_date >= period.start.as_str() && iso_date <= period.end.as_str())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_date_inside_and_outside_holiday_period() {
        let cal = HolidayCalendar {
            school_year: "2026-2027".into(),
            updated_at: None,
            holidays: vec![HolidayPeriod {
                id: "winter".into(),
                start: "2027-01-24".into(),
                end: "2027-01-31".into(),
                label: "Vacances de mi-année".into(),
                label_ar: Some("عطلة منتصف السنة".into()),
            }],
        };

        assert!(!cal.is_holiday("2027-01-23"));
        assert!(cal.is_holiday("2027-01-24"));
        assert!(cal.is_holiday("2027-01-27"));
        assert!(cal.is_holiday("2027-01-31"));
        assert!(!cal.is_holiday("2027-02-01"));
    }
}
