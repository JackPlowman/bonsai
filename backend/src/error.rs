use serde::Serialize;
use thiserror::Error;

#[derive(Debug, Error, Serialize)]
#[serde(tag = "kind", content = "message", rename_all = "camelCase")]
pub enum AppError {
    #[error("I/O error: {0}")]
    Io(String),
    #[error("Git error: {0}")]
    Git(String),
    #[error("Database error: {0}")]
    Database(String),
    #[error("Validation error: {0}")]
    Validation(String),
    #[error("Safety guard blocked action: {0}")]
    SafetyGuard(String),
    #[error("Not found: {0}")]
    NotFound(String),
    #[error("Terminal error: {0}")]
    Terminal(String),
    #[error("Internal error: {0}")]
    Internal(String),
}

impl From<std::io::Error> for AppError {
    fn from(err: std::io::Error) -> Self {
        Self::Io(err.to_string())
    }
}
