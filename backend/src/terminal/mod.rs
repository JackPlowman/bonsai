use std::path::Path;
use std::process::Command;

use crate::commands::normalize_path;
use crate::error::AppError;
use crate::models::SessionProvider;

const MAX_SESSION_ID_LEN: usize = 128;

#[cfg(windows)]
const CREATE_NEW_CONSOLE: u32 = 0x0000_0010;

/// Supported native terminal applications across macOS and Windows.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SupportedTerminal {
    // macOS
    TerminalApp,
    ITerm2,
    Ghostty,
    WezTerm,
    Warp,
    // Windows
    WindowsTerminal,
    PowerShell,
    Cmd,
}

impl SupportedTerminal {
    pub fn parse(name: &str) -> Result<Self, AppError> {
        let normalized = name.trim().to_ascii_lowercase();
        match normalized.as_str() {
            "terminal.app" | "terminal" => Ok(Self::TerminalApp),
            "iterm2" | "iterm" | "iterm.app" => Ok(Self::ITerm2),
            "ghostty" | "ghostty.app" => Ok(Self::Ghostty),
            "wezterm" | "wezterm.app" => Ok(Self::WezTerm),
            "warp" | "warp.app" => Ok(Self::Warp),
            "wt.exe" | "wt" | "windows terminal" | "windowsterminal" => Ok(Self::WindowsTerminal),
            "powershell" | "powershell.exe" | "pwsh" | "pwsh.exe" => Ok(Self::PowerShell),
            "cmd" | "cmd.exe" => Ok(Self::Cmd),
            _ => Err(AppError::Validation(format!(
                "Unsupported terminal '{name}'"
            ))),
        }
    }

    pub fn display_name(&self) -> &'static str {
        match self {
            Self::TerminalApp => "Terminal.app",
            Self::ITerm2 => "iTerm2",
            Self::Ghostty => "Ghostty",
            Self::WezTerm => "WezTerm",
            Self::Warp => "Warp",
            Self::WindowsTerminal => "wt.exe",
            Self::PowerShell => "PowerShell",
            Self::Cmd => "cmd",
        }
    }
}

/// Concrete command specification constructed for launching a terminal window.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LaunchSpec {
    pub program: String,
    pub args: Vec<String>,
    pub working_dir: String,
    pub new_console: bool,
}

/// Strictly validate an AI CLI session ID against `^[a-zA-Z0-9_-]{1,128}$`.
/// Must be called before constructing any shell or terminal launcher command.
pub fn validate_session_id(session_id: &str) -> Result<&str, AppError> {
    if session_id.is_empty() || session_id.len() > MAX_SESSION_ID_LEN {
        return Err(AppError::Validation(
            "Session ID must be between 1 and 128 characters".to_string(),
        ));
    }

    let valid = session_id
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-');
    if !valid {
        return Err(AppError::Validation(
            "Session ID contains invalid characters; only [a-zA-Z0-9_-] are permitted".to_string(),
        ));
    }

    Ok(session_id)
}

fn provider_cli(provider: SessionProvider) -> &'static str {
    match provider {
        SessionProvider::Claude => "claude",
        SessionProvider::Gemini => "gemini",
    }
}

fn posix_single_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "'\\''"))
}

fn applescript_escape(value: &str) -> String {
    value.replace('\\', "\\\\").replace('"', "\\\"")
}

/// Build a safe, deterministic terminal launch specification without executing it.
pub fn build_launch_spec(
    terminal_name: &str,
    cwd: &str,
    provider: SessionProvider,
    session_id: &str,
) -> Result<LaunchSpec, AppError> {
    let safe_id = validate_session_id(session_id)?;
    let terminal = SupportedTerminal::parse(terminal_name)?;
    let cli = provider_cli(provider);
    let resume_cmd = format!("{cli} --resume {safe_id}");

    let (program, args, new_console) = match terminal {
        SupportedTerminal::TerminalApp => {
            let shell_cmd = format!("cd {} && {resume_cmd}", posix_single_quote(cwd));
            let script = format!(
                "tell application \"Terminal\" to do script \"{}\"",
                applescript_escape(&shell_cmd)
            );
            (
                "osascript".to_string(),
                vec![
                    "-e".to_string(),
                    script,
                    "-e".to_string(),
                    "tell application \"Terminal\" to activate".to_string(),
                ],
                false,
            )
        }
        SupportedTerminal::ITerm2 => {
            let shell_cmd = format!("cd {} && {resume_cmd}", posix_single_quote(cwd));
            let script = format!(
                "tell application \"iTerm\" to create window with default profile command \"{}\"",
                applescript_escape(&shell_cmd)
            );
            (
                "osascript".to_string(),
                vec![
                    "-e".to_string(),
                    script,
                    "-e".to_string(),
                    "tell application \"iTerm\" to activate".to_string(),
                ],
                false,
            )
        }
        SupportedTerminal::Ghostty => (
            "open".to_string(),
            vec![
                "-a".to_string(),
                "Ghostty".to_string(),
                "--args".to_string(),
                format!("--working-directory={cwd}"),
                "-e".to_string(),
                cli.to_string(),
                "--resume".to_string(),
                safe_id.to_string(),
            ],
            false,
        ),
        SupportedTerminal::WezTerm => (
            "wezterm".to_string(),
            vec![
                "start".to_string(),
                "--cwd".to_string(),
                cwd.to_string(),
                "--".to_string(),
                cli.to_string(),
                "--resume".to_string(),
                safe_id.to_string(),
            ],
            false,
        ),
        SupportedTerminal::Warp => (
            "open".to_string(),
            vec!["-a".to_string(), "Warp".to_string(), cwd.to_string()],
            false,
        ),
        SupportedTerminal::WindowsTerminal => (
            "wt.exe".to_string(),
            vec![
                "-d".to_string(),
                cwd.to_string(),
                "cmd".to_string(),
                "/K".to_string(),
                resume_cmd,
            ],
            false,
        ),
        SupportedTerminal::PowerShell => (
            "powershell.exe".to_string(),
            vec!["-NoExit".to_string(), "-Command".to_string(), resume_cmd],
            true,
        ),
        SupportedTerminal::Cmd => (
            "cmd.exe".to_string(),
            vec!["/K".to_string(), resume_cmd],
            true,
        ),
    };

    Ok(LaunchSpec {
        program,
        args,
        working_dir: cwd.to_string(),
        new_console,
    })
}

/// Validate that the working directory exists and normalize it via `dunce::canonicalize`.
pub fn validate_working_dir(cwd: &str) -> Result<String, AppError> {
    let trimmed = cwd.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation(
            "Working directory cannot be empty".to_string(),
        ));
    }

    let path = Path::new(trimmed);
    if !path.is_dir() {
        return Err(AppError::Validation(format!(
            "Working directory does not exist: '{}'",
            path.display()
        )));
    }

    normalize_path(path)
}

/// Spawn the preferred native terminal detached so the IPC command returns immediately.
pub fn launch_terminal(
    terminal_name: &str,
    cwd: &str,
    provider: SessionProvider,
    session_id: &str,
) -> Result<(), AppError> {
    let _ = validate_session_id(session_id)?;
    let normalized_cwd = validate_working_dir(cwd)?;
    let spec = build_launch_spec(terminal_name, &normalized_cwd, provider, session_id)?;

    let mut command = Command::new(&spec.program);
    command.args(&spec.args).current_dir(&spec.working_dir);

    #[cfg(windows)]
    {
        if spec.new_console {
            use std::os::windows::process::CommandExt;
            command.creation_flags(CREATE_NEW_CONSOLE);
        }
    }

    command.spawn().map_err(|err| {
        AppError::Terminal(format!(
            "Failed to launch '{}' with '{}': {err}",
            terminal_name, spec.program
        ))
    })?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use proptest::prelude::*;

    use super::*;

    #[test]
    fn validate_session_id_rejects_injection_attempts() {
        let invalid = [
            "",
            "abc; rm -rf /",
            "abc && whoami",
            "abc|cat",
            "abc`id`",
            "$(whoami)",
            "abc def",
            "abc\ndef",
            "../etc/passwd",
            "a\\b",
            "a'b",
            "a\"b",
            "sessé",
        ];
        for sample in invalid {
            assert!(
                validate_session_id(sample).is_err(),
                "expected invalid session ID: {sample:?}"
            );
        }

        let too_long = "a".repeat(MAX_SESSION_ID_LEN + 1);
        assert!(validate_session_id(&too_long).is_err());

        assert_eq!(
            validate_session_id("550e8400-e29b-41d4-a716-446655440000").unwrap(),
            "550e8400-e29b-41d4-a716-446655440000"
        );
        assert_eq!(
            validate_session_id("session_01-AZ").unwrap(),
            "session_01-AZ"
        );
    }

    #[test]
    fn builds_specs_for_all_supported_macos_and_windows_terminals() {
        let id = "session-123_ABC";
        let cwd = "/tmp/repo's dir";

        let term_app = build_launch_spec("Terminal.app", cwd, SessionProvider::Claude, id).unwrap();
        assert_eq!(term_app.program, "osascript");
        assert!(term_app.args[1].contains("claude --resume session-123_ABC"));
        assert!(term_app.args[1].contains(r"'\\''"));

        let iterm = build_launch_spec("iTerm2", cwd, SessionProvider::Gemini, id).unwrap();
        assert_eq!(iterm.program, "osascript");
        assert!(iterm.args[1].contains("gemini --resume session-123_ABC"));

        let ghostty = build_launch_spec("Ghostty", cwd, SessionProvider::Claude, id).unwrap();
        assert_eq!(ghostty.program, "open");
        assert!(ghostty.args.contains(&"Ghostty".to_string()));
        assert!(ghostty.args.contains(&id.to_string()));

        let wezterm = build_launch_spec("WezTerm", cwd, SessionProvider::Gemini, id).unwrap();
        assert_eq!(wezterm.program, "wezterm");
        assert_eq!(
            wezterm.args,
            vec!["start", "--cwd", cwd, "--", "gemini", "--resume", id]
        );

        let warp = build_launch_spec("Warp", cwd, SessionProvider::Claude, id).unwrap();
        assert_eq!(warp.program, "open");
        assert_eq!(warp.args, vec!["-a", "Warp", cwd]);

        let win_cwd = r"C:\Users\dev\repo";
        let wt = build_launch_spec("wt.exe", win_cwd, SessionProvider::Claude, id).unwrap();
        assert_eq!(wt.program, "wt.exe");
        assert_eq!(
            wt.args,
            vec![
                "-d",
                win_cwd,
                "cmd",
                "/K",
                "claude --resume session-123_ABC"
            ]
        );
        assert!(!wt.new_console);

        let ps = build_launch_spec("PowerShell", win_cwd, SessionProvider::Gemini, id).unwrap();
        assert_eq!(ps.program, "powershell.exe");
        assert_eq!(
            ps.args,
            vec!["-NoExit", "-Command", "gemini --resume session-123_ABC"]
        );
        assert!(ps.new_console);

        let cmd = build_launch_spec("cmd", win_cwd, SessionProvider::Claude, id).unwrap();
        assert_eq!(cmd.program, "cmd.exe");
        assert_eq!(cmd.args, vec!["/K", "claude --resume session-123_ABC"]);
        assert!(cmd.new_console);

        assert!(build_launch_spec("unknown-term", win_cwd, SessionProvider::Claude, id).is_err());
    }

    #[test]
    fn build_launch_spec_blocks_unsafe_session_ids() {
        let result = build_launch_spec("wt.exe", r"C:\repo", SessionProvider::Claude, "abc;whoami");
        assert!(matches!(result, Err(AppError::Validation(_))));
    }

    proptest! {
        #[test]
        fn accepts_valid_session_ids(id in "[a-zA-Z0-9_-]{1,128}") {
            prop_assert_eq!(validate_session_id(&id).unwrap(), id.as_str());
        }

        #[test]
        fn rejects_ids_with_disallowed_chars(
            prefix in "[a-zA-Z0-9_-]{0,16}",
            bad in "[^a-zA-Z0-9_-]",
            suffix in "[a-zA-Z0-9_-]{0,16}"
        ) {
            let candidate = format!("{prefix}{bad}{suffix}");
            prop_assert!(validate_session_id(&candidate).is_err());
        }

        #[test]
        fn rejects_overly_long_session_ids(id in "[a-zA-Z0-9_-]{129,200}") {
            prop_assert!(validate_session_id(&id).is_err());
        }
    }
}
