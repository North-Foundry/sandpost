//! Personas, their executions and their scripts.
use super::{NoInput, ToolContext, ToolResult, json, untrusted_json};
use crate::error::ToolError;
use sandpost_application::{PersonaDetails, PersonaExecutionSummary, PersonaRequest};
use sandpost_core::{PersonaExecutionIdentifier, PersonaIdentifier};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// Executions listed when the caller does not choose a limit.
const DEFAULT_EXECUTION_LIMIT: usize = 20;

/// Result of `list_personas`.
#[derive(Serialize)]
struct PersonasOutput {
    personas: Vec<PersonaDetails>,
}

/**
 * List the owner's Personas.
 */
pub(super) async fn list_personas(context: ToolContext, _input: NoInput) -> ToolResult {
    // The last execution quotes the subject of its message.
    untrusted_json(PersonasOutput {
        personas: context.access.list_personas().await?,
    })
}

/// Input of `get_persona_activity`.
#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub(super) struct ActivityInput {
    #[schemars(with = "String")]
    persona_id: PersonaIdentifier,
    /// Return every step of this execution instead of the list.
    #[schemars(with = "Option<String>")]
    execution_id: Option<PersonaExecutionIdentifier>,
    /// `next_before` of the previous page, to continue with older executions.
    before: Option<u64>,
    /// Executions to return, 1 to 100; 20 by default.
    limit: Option<usize>,
}

/// List result of `get_persona_activity`.
#[derive(Serialize)]
struct ActivityOutput {
    next_before: Option<u64>,
    executions: Vec<PersonaExecutionSummary>,
}

/**
 * List a Persona's executions, or read one with its steps.
 */
pub(super) async fn get_persona_activity(context: ToolContext, input: ActivityInput) -> ToolResult {
    if let Some(execution) = input.execution_id {
        return untrusted_json(
            context
                .access
                .get_persona_execution(input.persona_id, execution)
                .await?,
        );
    }
    let limit = input.limit.unwrap_or(DEFAULT_EXECUTION_LIMIT);
    let executions = context
        .access
        .list_persona_executions(input.persona_id, input.before, limit)
        .await?;
    untrusted_json(ActivityOutput {
        next_before: executions
            .last()
            .filter(|_| executions.len() == limit)
            .map(|entry| entry.execution.sequence),
        executions,
    })
}

/// Input of `save_persona`.
#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub(super) struct PersonaInput {
    /// Persona to change, from list_personas; a new one is created when omitted.
    #[schemars(with = "Option<String>")]
    persona_id: Option<PersonaIdentifier>,
    /// Required for a new Persona.
    name: Option<String>,
    /// Address whose mail it handles, unique in this Sandpost. Required for a new Persona.
    address: Option<String>,
    /// PersonaScript source. Required for a new Persona.
    script: Option<String>,
    /// Whether it runs on new mail; new Personas do by default.
    enabled: Option<bool>,
}

/**
 * Create a Persona, or change only the given fields of an existing one.
 */
pub(super) async fn save_persona(context: ToolContext, input: PersonaInput) -> ToolResult {
    let Some(identifier) = input.persona_id else {
        let (Some(name), Some(address), Some(script)) = (input.name, input.address, input.script)
        else {
            return Err(ToolError::new(
                "a new Persona needs a name, an address and a script",
            ));
        };
        return json(
            &context
                .access
                .create_persona(PersonaRequest {
                    name,
                    address,
                    icon: None,
                    script,
                    enabled: input.enabled.unwrap_or(true),
                })
                .await?,
        );
    };
    let current = context.access.get_persona(identifier).await?.persona;
    // The updated Persona can quote the subject of its last message.
    untrusted_json(
        context
            .access
            .update_persona(
                identifier,
                PersonaRequest {
                    name: input.name.unwrap_or(current.name),
                    address: input.address.unwrap_or(current.address),
                    icon: current.icon,
                    script: input.script.unwrap_or(current.script),
                    enabled: input.enabled.unwrap_or(current.enabled),
                },
            )
            .await?,
    )
}
