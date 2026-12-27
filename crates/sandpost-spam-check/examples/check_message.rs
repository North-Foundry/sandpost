//! Check a message with an engine package and print the report as JSON.
//!
//! `cargo run -p sandpost-spam-check --example check_message -- <package> [<rules>] < message.eml`
use sandpost_spam_check::{EngineSettings, ManagedEngine};
use std::io::Read;
use std::path::PathBuf;

/**
 * Read the message from standard input, check it and stop the engine.
 */
#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut arguments = std::env::args_os().skip(1).map(PathBuf::from);
    let package = arguments
        .next()
        .ok_or("usage: check_message <package> [<rules>]")?;
    let state = std::env::temp_dir().join(format!("sandpost-spam-check-{}", std::process::id()));
    let mut settings = EngineSettings::new(package, state.clone());
    settings.rules = arguments.next();
    let mut message = Vec::new();
    std::io::stdin().read_to_end(&mut message)?;
    let engine = ManagedEngine::load(settings).await?;
    let report = engine.check(&message).await;
    engine.stop().await;
    let _ = std::fs::remove_dir_all(state);
    println!("{}", serde_json::to_string_pretty(&report?)?);
    Ok(())
}
