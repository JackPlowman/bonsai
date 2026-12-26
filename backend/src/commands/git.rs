use std::path::Path;

use tauri::State;
use tokio::task::JoinSet;

use crate::db::Database;
use crate::error::AppError;
use crate::git::branches::scan_repository;
use crate::git::dag::get_git_tree_impl;
use crate::git::delete::{delete_branches_impl, restore_branch_impl};
use crate::git::GitRunner;
use crate::github::fetch_pr_statuses;
use crate::models::{
    CommitNode, DeleteBranchRequest, DeleteBranchesResult, PrStatusResponse, RepoScanResult,
    RestoredBranch,
};

#[tauri::command]
pub async fn scan_repo(
    repo_id: String,
    db: State<'_, Database>,
) -> Result<RepoScanResult, AppError> {
    let repo = db.get_repo(repo_id).await?;
    let settings = db.get_settings().await?;
    scan_repository(&repo, settings.stale_threshold_days).await
}

#[tauri::command]
pub async fn scan_all_repos(db: State<'_, Database>) -> Result<Vec<RepoScanResult>, AppError> {
    let repos = db.list_repos().await?;
    let settings = db.get_settings().await?;
    let stale_days = settings.stale_threshold_days;

    let mut set = JoinSet::new();
    for repo in repos {
        set.spawn(async move { scan_repository(&repo, stale_days).await });
    }

    let mut results = Vec::new();
    while let Some(joined) = set.join_next().await {
        if let Ok(Ok(scan)) = joined {
            results.push(scan);
        }
    }
    results.sort_by_key(|a| a.repo_name.to_lowercase());
    Ok(results)
}

/// Explicitly trigger `git fetch --prune` (manual/opt-in only) and return a fresh scan.
#[tauri::command]
pub async fn fetch_repo(
    repo_id: String,
    db: State<'_, Database>,
) -> Result<RepoScanResult, AppError> {
    let repo = db.get_repo(repo_id).await?;
    let settings = db.get_settings().await?;
    GitRunner::fetch_prune(Path::new(&repo.path)).await?;
    scan_repository(&repo, settings.stale_threshold_days).await
}

#[tauri::command]
pub async fn delete_branches(
    repo_id: String,
    requests: Vec<DeleteBranchRequest>,
    db: State<'_, Database>,
) -> Result<DeleteBranchesResult, AppError> {
    let repo = db.get_repo(repo_id).await?;
    let settings = db.get_settings().await?;
    delete_branches_impl(&repo, settings.stale_threshold_days, requests).await
}

#[tauri::command]
pub async fn restore_branch(
    repo_id: String,
    name: String,
    sha: String,
    db: State<'_, Database>,
) -> Result<RestoredBranch, AppError> {
    let repo = db.get_repo(repo_id).await?;
    restore_branch_impl(&repo, &name, &sha).await
}

#[tauri::command]
pub async fn get_git_tree(
    repo_id: String,
    limit: Option<u32>,
    db: State<'_, Database>,
) -> Result<Vec<CommitNode>, AppError> {
    let repo = db.get_repo(repo_id).await?;
    get_git_tree_impl(&repo, limit).await
}

#[tauri::command]
pub async fn get_pr_statuses(
    repo_id: String,
    db: State<'_, Database>,
) -> Result<PrStatusResponse, AppError> {
    let repo = db.get_repo(repo_id).await?;
    let settings = db.get_settings().await?;
    Ok(fetch_pr_statuses(Path::new(&repo.path), settings.show_pr_badges).await)
}
