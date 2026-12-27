//! Engines that Sandpost runs as a child process.
use crate::rules::{RuleFiles, RulesLevel, rule_files, rules_levels};
use crate::{
    EngineDescriptor, MAXIMUM_MESSAGE_SIZE, PROTOCOL_VERSION, RulesValidation, SpamCheckError,
    SpamReport,
};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::process::Stdio;
use std::sync::{Arc, Mutex as SynchronousMutex};
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStderr, ChildStdin, ChildStdout, Command};
use tokio::sync::Mutex;
use tokio::task::JoinHandle;
use tokio::time::timeout;

/// Longest answer accepted from an engine, in bytes.
const MAXIMUM_ANSWER_SIZE: usize = 2 * 1024 * 1024;

/// Diagnostics kept from an engine to explain a failure, in bytes.
const MAXIMUM_DIAGNOSTICS_SIZE: usize = 4 * 1024;

/// How long an engine may take to end after its input closes, and its diagnostics to arrive.
const STOP_TIMEOUT: Duration = Duration::from_secs(2);

/// Variables an engine needs from the system; everything else is withheld.
const INHERITED_VARIABLES: [&str; 5] = ["SYSTEMROOT", "SystemDrive", "TEMP", "TMP", "TMPDIR"];

/// Folders and time limits of one engine.
#[derive(Debug, Clone)]
pub struct EngineSettings {
    /// The extracted package.
    pub package: PathBuf,
    /// Writable folder for the engine's own files, created when missing.
    pub state: PathBuf,
    /// The user's rules, when they are not in the engine's folder below `rules_root`. A folder that
    /// does not exist means there are none.
    pub rules: Option<PathBuf>,
    /// Folder with the rules of every engine, each in the one its descriptor names.
    pub rules_root: Option<PathBuf>,
    /// Whether the engine's own rules count; ignored by engines that cannot leave them out.
    pub default_rules: bool,
    pub start_timeout: Duration,
    pub check_timeout: Duration,
}

impl EngineSettings {
    /**
     * Create settings with the default time limits and no user rules.
     */
    pub fn new(package: PathBuf, state: PathBuf) -> Self {
        Self {
            package,
            state,
            rules: None,
            rules_root: None,
            default_rules: true,
            start_timeout: Duration::from_secs(30),
            check_timeout: Duration::from_secs(15),
        }
    }
}

/// An engine whose process is started on demand and answers one message at a time.
pub struct ManagedEngine {
    descriptor: EngineDescriptor,
    settings: EngineSettings,
    running: Mutex<Option<RunningEngine>>,
}

/// A request line of the protocol.
#[derive(Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum Request {
    Hello { protocol: u32 },
    Check { id: u64, length: usize },
}

/// An answer line of the protocol.
#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum Answer {
    Ready {
        protocol: u32,
        engine: String,
    },
    Result {
        id: u64,
        #[serde(flatten)]
        report: SpamReport,
    },
    Error {
        #[serde(default)]
        id: Option<u64>,
        message: String,
    },
    Validation(RulesValidation),
}

/// A started process; dropping it ends the process.
struct RunningEngine {
    child: Child,
    input: ChildStdin,
    output: BufReader<ChildStdout>,
    diagnostics: Arc<SynchronousMutex<Vec<u8>>>,
    diagnostics_task: JoinHandle<()>,
    next_identifier: u64,
    /// The user's rules when the process read them.
    rule_files: RuleFiles,
}

impl ManagedEngine {
    /**
     * Read a package's descriptor without starting its program.
     */
    pub async fn load(settings: EngineSettings) -> Result<Self, SpamCheckError> {
        Ok(Self {
            descriptor: EngineDescriptor::load(&settings.package).await?,
            settings,
            running: Mutex::new(None),
        })
    }

    /**
     * Return what the engine is and how to read its score.
     */
    pub fn descriptor(&self) -> &EngineDescriptor {
        &self.descriptor
    }

    /**
     * Check a captured message, starting the engine when it is not running.
     *
     * Concurrent calls wait for their turn. The engine restarts when the user's rules have changed.
     * A process that fails, answers badly or exceeds its time is ended, and the next call starts a new one. The same holds when the caller stops waiting:
     * its process may be halfway through an answer, so it is not reused.
     */
    pub async fn check(&self, message: &[u8]) -> Result<SpamReport, SpamCheckError> {
        if message.len() > MAXIMUM_MESSAGE_SIZE {
            return Err(SpamCheckError::MessageTooLarge {
                size: message.len(),
                limit: MAXIMUM_MESSAGE_SIZE,
            });
        }
        let mut slot = self.running.lock().await;
        // Out of the slot until it has answered in full, so an abandoned call drops the process.
        let mut engine = match slot.take() {
            Some(engine) if engine.rule_files == self.rule_files().await => engine,
            Some(outdated) => {
                outdated.stop().await;
                self.start().await?
            }
            None => self.start().await?,
        };
        let outcome = timeout(self.settings.check_timeout, engine.check(message)).await;
        match outcome {
            Err(_) => Err(SpamCheckError::Timeout(self.settings.check_timeout)),
            Ok(result @ (Ok(_) | Err(SpamCheckError::Rejected(_)))) => {
                *slot = Some(engine);
                result
            }
            Ok(Err(SpamCheckError::Stopped(_))) => {
                Err(SpamCheckError::Stopped(engine.last_diagnostics().await))
            }
            Ok(Err(error)) => Err(error),
        }
    }

    /**
     * Ask the engine whether the user's rules are valid, without touching the running process.
     */
    pub async fn validate_rules(&self) -> Result<RulesValidation, SpamCheckError> {
        let mut engine = self.spawn(true).await?;
        match timeout(self.settings.start_timeout, engine.receive()).await {
            Err(_) => Err(SpamCheckError::Timeout(self.settings.start_timeout)),
            Ok(Ok(Answer::Validation(validation))) => Ok(validation),
            Ok(Ok(_)) => Err(SpamCheckError::InvalidAnswer(
                "a rules validation was expected".into(),
            )),
            Ok(Err(SpamCheckError::Stopped(_))) => {
                Err(SpamCheckError::Stopped(engine.last_diagnostics().await))
            }
            Ok(Err(error)) => Err(error),
        }
    }

    /**
     * Start the engine now, unless it is running, to find out whether it works on this computer.
     */
    pub async fn prepare(&self) -> Result<(), SpamCheckError> {
        let mut slot = self.running.lock().await;
        if slot.is_none() {
            *slot = Some(self.start().await?);
        }
        Ok(())
    }

    /**
     * Return the folders of the user's rules in the order they are read, each with its files. There
     * are none for an engine without rules of the user's own.
     */
    pub async fn custom_rules(&self) -> Vec<(RulesLevel, Vec<PathBuf>)> {
        let mut levels = Vec::new();
        if let Some(custom_rules) = &self.descriptor.custom_rules {
            for level in rules_levels(&self.settings, &self.descriptor) {
                let files = rule_files(&level.directory, custom_rules).await;
                levels.push((level, files.into_iter().map(|(path, ..)| path).collect()));
            }
        }
        levels
    }

    /**
     * Create the folders of the user's rules, with the engine's commented examples in the first.
     * Folders that exist are left as they are.
     */
    pub async fn create_custom_rules(&self) -> std::io::Result<()> {
        let Some(custom_rules) = &self.descriptor.custom_rules else {
            return Ok(());
        };
        let levels = rules_levels(&self.settings, &self.descriptor);
        let Some((RulesLevel { directory, .. }, specific)) = levels.split_first() else {
            return Ok(());
        };
        let is_new = !tokio::fs::try_exists(directory).await?;
        tokio::fs::create_dir_all(directory).await?;
        for level in specific {
            tokio::fs::create_dir_all(&level.directory).await?;
        }
        if let Some(template) = custom_rules.template.as_ref().filter(|_| is_new) {
            let mut examples = tokio::fs::read_dir(self.settings.package.join(template)).await?;
            while let Some(example) = examples.next_entry().await? {
                tokio::fs::copy(example.path(), directory.join(example.file_name())).await?;
            }
        }
        Ok(())
    }

    /**
     * End the process, if any; the next check starts it again and reads the rules anew.
     */
    pub async fn stop(&self) {
        if let Some(engine) = self.running.lock().await.take() {
            engine.stop().await;
        }
    }

    /**
     * Whether the user has rules of their own; examples left as they were created do not count.
     */
    pub async fn has_custom_rules(&self) -> bool {
        let custom_rules = self.descriptor.custom_rules.as_ref();
        let template = custom_rules
            .and_then(|custom_rules| custom_rules.template.as_ref())
            .map(|template| self.settings.package.join(template));
        for (path, ..) in self.rule_files().await {
            let (Some(template), Some(name)) = (&template, path.file_name()) else {
                return true;
            };
            let example = tokio::fs::read(template.join(name)).await;
            if example.is_err() || example.ok() != tokio::fs::read(&path).await.ok() {
                return true;
            }
        }
        false
    }

    /**
     * List the user's rule files as they are now.
     */
    async fn rule_files(&self) -> RuleFiles {
        let mut files = RuleFiles::new();
        if let Some(custom_rules) = &self.descriptor.custom_rules {
            for level in rules_levels(&self.settings, &self.descriptor) {
                files.extend(rule_files(&level.directory, custom_rules).await);
            }
        }
        files
    }

    /**
     * Start the program and agree on the protocol.
     */
    async fn start(&self) -> Result<RunningEngine, SpamCheckError> {
        let mut engine = self.spawn(false).await?;
        let greeting = async {
            engine
                .send(
                    &Request::Hello {
                        protocol: PROTOCOL_VERSION,
                    },
                    &[],
                )
                .await?;
            engine.receive().await
        };
        match timeout(self.settings.start_timeout, greeting).await {
            Err(_) => Err(SpamCheckError::Timeout(self.settings.start_timeout)),
            Ok(Ok(Answer::Ready {
                protocol,
                engine: identifier,
            })) if protocol == PROTOCOL_VERSION && identifier == self.descriptor.identifier => {
                tracing::debug!(engine = %identifier, version = %self.descriptor.version, "spam engine started");
                Ok(engine)
            }
            Ok(Ok(Answer::Error { message, .. })) => Err(SpamCheckError::Stopped(message)),
            Ok(Ok(_)) => Err(SpamCheckError::InvalidAnswer(
                "a matching ready answer was expected".into(),
            )),
            Ok(Err(SpamCheckError::Stopped(_))) => {
                Err(SpamCheckError::Stopped(engine.last_diagnostics().await))
            }
            Ok(Err(error)) => Err(error),
        }
    }

    /**
     * Create the process without a shell and with a reduced environment.
     */
    async fn spawn(&self, validate: bool) -> Result<RunningEngine, SpamCheckError> {
        tokio::fs::create_dir_all(&self.settings.state)
            .await
            .map_err(SpamCheckError::Start)?;
        let (program, arguments) = self.descriptor.command.split_first().ok_or_else(|| {
            SpamCheckError::InvalidPackage("the program must be inside the package".into())
        })?;
        let mut command = Command::new(self.settings.package.join(program));
        command
            .args(arguments)
            .arg("--state")
            .arg(&self.settings.state)
            .current_dir(&self.settings.package)
            .env_clear()
            .envs(
                INHERITED_VARIABLES
                    .iter()
                    .filter_map(|name| std::env::var_os(name).map(|value| (*name, value))),
            )
            .env("PATH", "")
            .env("HOME", &self.settings.state)
            .env("USERPROFILE", &self.settings.state)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true);
        for level in rules_levels(&self.settings, &self.descriptor) {
            command.arg("--rules").arg(level.directory);
        }
        if !self.settings.default_rules && self.descriptor.default_rules.optional {
            command.arg("--without-default-rules");
        }
        if validate {
            command.arg("--validate");
        }
        #[cfg(windows)]
        {
            // CREATE_NO_WINDOW: the desktop app must not open a console for the engine.
            command.creation_flags(0x0800_0000);
        }
        let mut child = command.spawn().map_err(SpamCheckError::Start)?;
        let (Some(input), Some(output), Some(errors)) =
            (child.stdin.take(), child.stdout.take(), child.stderr.take())
        else {
            return Err(SpamCheckError::Start(std::io::Error::other(
                "the engine has no standard streams",
            )));
        };
        let diagnostics = Arc::new(SynchronousMutex::new(Vec::new()));
        Ok(RunningEngine {
            child,
            input,
            output: BufReader::new(output),
            diagnostics_task: tokio::spawn(collect_diagnostics(errors, diagnostics.clone())),
            diagnostics,
            next_identifier: 1,
            rule_files: self.rule_files().await,
        })
    }
}

impl RunningEngine {
    /**
     * Send one message and wait for its report.
     */
    async fn check(&mut self, message: &[u8]) -> Result<SpamReport, SpamCheckError> {
        let identifier = self.next_identifier;
        self.next_identifier += 1;
        self.send(
            &Request::Check {
                id: identifier,
                length: message.len(),
            },
            message,
        )
        .await?;
        match self.receive().await? {
            Answer::Result { id, report } if id == identifier => {
                if report.score.is_none() && report.engine_verdict.is_none() {
                    return Err(SpamCheckError::InvalidAnswer(
                        "neither a score nor a verdict".into(),
                    ));
                }
                Ok(report)
            }
            Answer::Error {
                id: Some(id),
                message,
            } if id == identifier => Err(SpamCheckError::Rejected(message)),
            _ => Err(SpamCheckError::InvalidAnswer(
                "the answer is not for this message".into(),
            )),
        }
    }

    /**
     * Write a request line and the bytes that belong to it.
     */
    async fn send(&mut self, request: &Request, content: &[u8]) -> Result<(), SpamCheckError> {
        let mut line = serde_json::to_vec(request)
            .map_err(|error| SpamCheckError::InvalidAnswer(error.to_string()))?;
        line.push(b'\n');
        let written = async {
            self.input.write_all(&line).await?;
            self.input.write_all(content).await?;
            self.input.flush().await
        };
        written
            .await
            .map_err(|error| SpamCheckError::Stopped(error.to_string()))
    }

    /**
     * Read one answer line of bounded length.
     */
    async fn receive(&mut self) -> Result<Answer, SpamCheckError> {
        let mut line = Vec::new();
        let limit = MAXIMUM_ANSWER_SIZE as u64 + 1;
        (&mut self.output)
            .take(limit)
            .read_until(b'\n', &mut line)
            .await
            .map_err(|error| SpamCheckError::Stopped(error.to_string()))?;
        if line.len() > MAXIMUM_ANSWER_SIZE {
            return Err(SpamCheckError::InvalidAnswer("it is too long".into()));
        }
        if line.last() != Some(&b'\n') {
            return Err(SpamCheckError::Stopped(String::new()));
        }
        serde_json::from_slice(&line)
            .map_err(|error| SpamCheckError::InvalidAnswer(error.to_string()))
    }

    /**
     * Return what a failed process wrote to standard error, once it has ended.
     */
    async fn last_diagnostics(mut self) -> String {
        let _ = self.child.start_kill();
        let _ = timeout(STOP_TIMEOUT, &mut self.diagnostics_task).await;
        let diagnostics = self
            .diagnostics
            .lock()
            .map(|bytes| String::from_utf8_lossy(&bytes).trim().to_owned())
            .unwrap_or_default();
        if diagnostics.is_empty() {
            "no diagnostics".into()
        } else {
            diagnostics
        }
    }

    /**
     * Close the input so the program ends by itself, and end it when it does not.
     */
    async fn stop(mut self) {
        drop(self.input);
        if timeout(STOP_TIMEOUT, self.child.wait()).await.is_err() {
            let _ = self.child.kill().await;
        }
    }
}

/**
 * Drain standard error, so the engine never blocks on it, keeping only its first bytes.
 */
async fn collect_diagnostics(mut errors: ChildStderr, diagnostics: Arc<SynchronousMutex<Vec<u8>>>) {
    let mut buffer = [0; 1024];
    while let Ok(count @ 1..) = errors.read(&mut buffer).await {
        if let Ok(mut kept) = diagnostics.lock() {
            let room = MAXIMUM_DIAGNOSTICS_SIZE.saturating_sub(kept.len());
            kept.extend_from_slice(&buffer[..count.min(room)]);
        }
    }
}
