//! Bind, supervise, and drain shared HTTP, SMTP, and IMAP transports without owning signals.

use crate::listener_binding::{BindFailure, ServiceAddress, bind_tcp};
use crate::smtp_delivery::MailDelivery;
use crate::smtp_listener::{MailEncryption, MailServer, authentication_policy};
use crate::{Configuration, bootstrap};
use sandpost_application::{
    Application, Instance, LinkCheckSettings, ListenerProblem, ListenerService, McpServerDetails,
    MessageSharingDetails, OutboundSecretKey, SearchCoordinator, SmtpAuthenticator,
};
use sandpost_smtp::AuthenticationPolicy;
use std::{error::Error, net::SocketAddr, sync::Arc};
use tokio::{
    sync::{broadcast, watch},
    task::JoinHandle,
};

mod http;
mod indexing;
mod supervision;

use indexing::indexing_worker;
pub(crate) use supervision::wait_for_shutdown;
use supervision::{run_shutdown_cleanup, supervise};

/// Startup, transport, or worker failure reported to the embedding host.
pub type RuntimeError = Box<dyn Error + Send + Sync>;

/// Entry point for starting the same catcher in CLI and desktop hosts.
pub struct SandpostRuntime;

/// Running listeners and their application service, with explicit bounded shutdown.
pub struct RunningSandpost {
    pub application: Application,
    /// The HTTP server's bound address, or the configured one while it waits for it.
    pub web_listen_address: SocketAddr,
    /// The global SMTP server's bound address at startup, or the configured one while it waits.
    pub mail_listen_address: SocketAddr,
    /// Whether SMTP sessions must authenticate on the startup listener.
    pub mail_authentication_required: bool,
    /// How sessions on the startup listener are protected in transit.
    pub mail_encryption: sandpost_application::MailListenerEncryption,
    /// The IMAP service's connection details, when IMAP is enabled.
    pub imap: Option<sandpost_application::ImapServerDetails>,
    /// Services that startup left waiting for their address; the application has the current list.
    pub listener_problems: Vec<ListenerProblem>,
    shutdown_sender: watch::Sender<bool>,
    supervisor: Option<JoinHandle<Result<(), RuntimeError>>>,
}

impl SandpostRuntime {
    /// Initialize shared services, bind configured HTTP/SMTP/IMAP listeners, and supervise their tasks.
    /// An address that cannot be bound fails startup.
    /// No process signals or global tracing subscriber are installed by this operation.
    pub async fn start(configuration: Configuration) -> Result<RunningSandpost, RuntimeError> {
        Self::start_with(configuration, BindFailure::Stop).await
    }

    /// Start like [`Self::start`], but without the services whose address cannot be bound.
    ///
    /// They start by themselves once the address is free; meanwhile
    /// [`Application::listener_problems`] lists them. Every other failure still stops startup.
    pub async fn start_with_available_listeners(
        configuration: Configuration,
    ) -> Result<RunningSandpost, RuntimeError> {
        Self::start_with(configuration, BindFailure::Wait).await
    }

    /// Start the runtime with the host's choice about addresses that cannot be bound.
    async fn start_with(
        configuration: Configuration,
        bind_failure: BindFailure,
    ) -> Result<RunningSandpost, RuntimeError> {
        configuration.validate()?;
        let started = std::time::Instant::now();
        log_configuration(&configuration);
        // Load certificates before touching storage, so a bad path fails fast.
        let mail_encryption = MailEncryption::load(&configuration)?;
        let prepared_imap = crate::imap_listener::prepare(&configuration.imap)?;
        let storage = bootstrap::initialize(&configuration).await?;
        let (event_broadcast, _) = broadcast::channel(256);
        let instance =
            Instance::open(storage.clone(), configuration.data_directory.clone()).await?;
        let index_directory = configuration.data_directory.join("search");
        let search = SearchCoordinator::open(storage.clone(), index_directory).await?;
        // The key that encrypts SMTP Outbound passwords lives outside the database. It is read
        // (or created) after the installation lock is held, so two processes never race on it.
        let outbound_secret_key =
            OutboundSecretKey::load_or_create(&configuration.outbound.secret_key_path)?;
        let mail_server = MailServer::new(
            MailDelivery {
                authenticator: SmtpAuthenticator::new(storage.clone()),
                storage: storage.clone(),
                events: event_broadcast.clone(),
            },
            configuration.mail_authentication,
            mail_encryption.clone(),
        );
        let application = Application::with_search(
            storage.clone(),
            event_broadcast.clone(),
            instance,
            search.clone(),
        )
        .with_scope_depth_limit(configuration.maximum_scope_depth)
        .with_mail_listeners(Arc::new(mail_server.clone()))
        .with_link_check_settings(LinkCheckSettings {
            allow_internal_addresses: configuration.link_check_allow_internal_addresses,
            ..LinkCheckSettings::default()
        })
        .with_log_directory(
            configuration
                .logging_settings(false)
                .files
                .map(|files| files.directory),
        )
        .with_spam_check_settings(Some(configuration.spam_check_settings()))
        .with_persona_settings(configuration.personas.settings())
        .with_outbound_settings(configuration.outbound.settings(Some(outbound_secret_key)));
        let mail_authentication_required = authentication_policy(
            configuration.mail_authentication,
            configuration.mail_listen_address,
        ) == AuthenticationPolicy::Required;
        let startup_encryption = mail_encryption.describe(configuration.mail_listen_address);
        let (shutdown_sender, shutdown_receiver) = watch::channel(false);
        let web_service = ServiceAddress {
            application: application.clone(),
            service: ListenerService::Http,
            address: configuration.web_listen_address,
        };
        let web_listener = web_service.accept(
            bind_tcp("HTTP", configuration.web_listen_address).await,
            bind_failure,
        )?;
        let web_listen_address = match &web_listener {
            Some(listener) => listener.local_addr()?,
            None => configuration.web_listen_address,
        };
        let application_router = if let Some(url) = &configuration.frontend_proxy_url {
            let proxy = crate::frontend_proxy::FrontendProxy::from_url(url)?;
            proxy.validate_listener(web_listen_address)?;
            proxy.router(
                application.clone(),
                shutdown_receiver.clone(),
                web_listen_address,
            )
        } else if let Some(directory) = &configuration.frontend_directory {
            sandpost_web_api::router_with_frontend(application.clone(), directory.clone())
        } else if sandpost_web_api::EMBEDDED_FRONTEND {
            sandpost_web_api::router_with_embedded_frontend(application.clone())
        } else {
            sandpost_web_api::router(application.clone())
        };
        application.set_mcp_server(mcp_server_details(
            configuration.mcp_enabled,
            configuration.public_origin.as_ref(),
            web_listen_address,
        ));
        application.set_message_sharing(MessageSharingDetails {
            enabled: configuration.message_sharing_enabled,
            public_url: configuration
                .public_origin
                .as_ref()
                .map(|origin| origin.as_str().to_owned()),
        });
        let application_router = application_router.merge(if configuration.mcp_enabled {
            sandpost_mcp::router(application.clone())
        } else {
            sandpost_mcp::disabled_router()
        });
        let application_router = match &configuration.public_origin {
            Some(origin) => application_router.layer(axum::Extension(origin.clone())),
            None => application_router,
        };
        let application_router = application_router
            .layer(axum::middleware::from_fn_with_state(
                shutdown_receiver.clone(),
                http::cancel_on_shutdown,
            ))
            .layer(axum::middleware::from_fn(http::log_request));
        let imap = match prepared_imap {
            Some(prepared) => {
                let service = ServiceAddress {
                    application: application.clone(),
                    service: ListenerService::Imap,
                    address: prepared.address,
                };
                let bound = service.accept(
                    prepared.listen(&configuration.imap, &application).await,
                    bind_failure,
                )?;
                Some((prepared, service, bound))
            }
            None => {
                application.set_imap_server(None);
                None
            }
        };
        // The SMTP listener starts serving immediately, so it binds after every fallible step.
        let mail_service = ServiceAddress {
            application: application.clone(),
            service: ListenerService::Smtp,
            address: configuration.mail_listen_address,
        };
        let bound_mail_address = mail_service.accept(
            mail_server.start(configuration.mail_listen_address).await,
            bind_failure,
        )?;
        let mail_listen_address = bound_mail_address.unwrap_or(configuration.mail_listen_address);
        let listener_problems = application.listener_problems();
        tracing::debug!(web = %web_listen_address, mail = %mail_listen_address, "listeners initialized");
        let web_shutdown_receiver = shutdown_receiver.clone();
        let web_server_task = tokio::spawn(async move {
            let web_listener = match web_listener {
                Some(listener) => listener,
                None => {
                    let shutdown = web_shutdown_receiver.clone();
                    let bind = || bind_tcp("HTTP", web_service.address);
                    match web_service.wait_until_bound(shutdown, bind).await {
                        Some(listener) => listener,
                        None => return Ok(()),
                    }
                }
            };
            axum::serve(web_listener, application_router)
                .with_graceful_shutdown(wait_for_shutdown(web_shutdown_receiver))
                .await
        });
        let mail_shutdown = shutdown_receiver.clone();
        let mail_server_task = tokio::spawn(async move {
            if bound_mail_address.is_none() {
                let bind = || mail_server.start(mail_service.address);
                mail_service
                    .wait_until_bound(mail_shutdown.clone(), bind)
                    .await;
            }
            wait_for_shutdown(mail_shutdown).await;
            mail_server.shutdown().await;
            Ok::<(), std::io::Error>(())
        });
        let imap_details = imap.as_ref().map(|(prepared, _, bound)| match bound {
            Some((_, details)) => details.clone(),
            None => prepared.details(&configuration.imap, prepared.address, None),
        });
        let imap_shutdown = shutdown_receiver.clone();
        let imap_application = application.clone();
        let imap_configuration = configuration.imap.clone();
        let imap_server_task = tokio::spawn(async move {
            let Some((prepared, service, bound)) = imap else {
                wait_for_shutdown(imap_shutdown).await;
                return Ok(());
            };
            let bound = match bound {
                Some(bound) => Some(bound),
                None => {
                    let bind = || prepared.listen(&imap_configuration, &imap_application);
                    service.wait_until_bound(imap_shutdown.clone(), bind).await
                }
            };
            if let Some((listener, _)) = bound {
                prepared
                    .server(&imap_configuration, &imap_application)
                    .serve(listener, wait_for_shutdown(imap_shutdown))
                    .await;
            }
            Ok::<(), std::io::Error>(())
        });
        application.refresh_spam_catalog();
        let indexing_task =
            tokio::spawn(indexing_worker(search.clone(), shutdown_receiver.clone()));
        let link_check_application = application.clone();
        let link_check_shutdown = shutdown_receiver.clone();
        tokio::spawn(async move {
            // Outbound checks are bounded but can outlive transports; stop them with the listeners.
            wait_for_shutdown(link_check_shutdown).await;
            link_check_application.cancel_link_checks();
        });
        let persona_application = application.clone();
        let persona_shutdown = shutdown_receiver.clone();
        tokio::spawn(async move {
            // Persona executions run outside transport supervision: a failing Persona must never
            // stop a listener. Shutdown stops them, leaving recorded state to resume after restart.
            persona_application.run_personas(persona_shutdown).await;
        });
        let outbound_application = application.clone();
        let outbound_shutdown = shutdown_receiver.clone();
        tokio::spawn(async move {
            // External deliveries run outside transport supervision: a slow or failing SMTP
            // server must never stop a listener. Shutdown stops running attempts; their jobs are
            // retried after the next start.
            outbound_application.run_outbound(outbound_shutdown).await;
        });
        let supervision_shutdown = shutdown_sender.clone();
        let supervisor = tokio::spawn(async move {
            let (result, shutdown_deadline) = supervise(
                web_server_task,
                mail_server_task,
                imap_server_task,
                indexing_task,
                supervision_shutdown.clone(),
                supervision_shutdown.subscribe(),
            )
            .await;
            let runtime = tokio::runtime::Handle::current();
            let close_result = run_shutdown_cleanup(
                move || runtime.block_on(search.close_writer()).map_err(Into::into),
                shutdown_deadline,
            )
            .await;
            let result = result.and(close_result);
            match &result {
                Ok(()) => tracing::info!("runtime stopped"),
                Err(error) => tracing::error!(%error, "runtime stopped after a failure"),
            }
            result
        });
        tracing::info!(
            http = %web_listen_address,
            smtp = %mail_listen_address,
            imap = ?imap_details.as_ref().and_then(|details| details.port),
            waiting = listener_problems.len(),
            milliseconds = started.elapsed().as_millis(),
            "runtime ready"
        );
        Ok(RunningSandpost {
            application,
            web_listen_address,
            mail_listen_address,
            mail_authentication_required,
            mail_encryption: startup_encryption,
            imap: imap_details,
            listener_problems,
            shutdown_sender,
            supervisor: Some(supervisor),
        })
    }
}

impl RunningSandpost {
    /// Request transport shutdown without blocking the caller.
    pub fn request_shutdown(&self) {
        let _ = self.shutdown_sender.send(true);
    }

    /// Observe service termination; cancellation leaves supervision available for shutdown.
    pub async fn wait(&mut self) -> Result<(), RuntimeError> {
        if let Some(supervisor) = self.supervisor.as_mut() {
            let result = supervisor.await;
            self.supervisor = None;
            result?
        } else {
            Ok(())
        }
    }

    /// Stop listeners and wait at most the shared drain deadline for active transport tasks.
    pub async fn shutdown(mut self) -> Result<(), RuntimeError> {
        self.request_shutdown();
        self.wait().await
    }
}

impl Drop for RunningSandpost {
    /// Request bounded background draining if the host drops its running handle.
    fn drop(&mut self) {
        self.request_shutdown();
    }
}

/**
 * Record what this run is and how it is configured, without any secret.
 */
fn log_configuration(configuration: &Configuration) {
    tracing::info!(
        version = env!("CARGO_PKG_VERSION"),
        system = std::env::consts::OS,
        architecture = std::env::consts::ARCH,
        process = std::process::id(),
        "runtime starting"
    );
    tracing::info!(
        data_directory = %configuration.data_directory.display(),
        database = %configuration.database_path.display(),
        configuration_file = ?configuration.configuration_path,
        http = %configuration.web_listen_address,
        smtp = %configuration.mail_listen_address,
        smtp_authentication = ?configuration.mail_authentication,
        smtp_encryption = ?configuration.mail_encryption,
        imap = ?configuration.imap.listen_address,
        imap_encryption = ?configuration.imap.encryption,
        mcp = configuration.mcp_enabled,
        maximum_scope_depth = ?configuration.maximum_scope_depth,
        log_retention_days = configuration.logging.retention_days,
        "configuration"
    );
}

/**
 * Describe where programs reach the MCP endpoint: the configured public address, or the listener's
 * for programs on this computer.
 */
fn mcp_server_details(
    enabled: bool,
    public_origin: Option<&sandpost_web_api::PublicOrigin>,
    listen_address: SocketAddr,
) -> McpServerDetails {
    if !enabled {
        return McpServerDetails::default();
    }
    let url = match public_origin {
        Some(origin) => format!("{}/mcp", origin.as_str()),
        // SocketAddr brackets IPv6; URLs escape the zone delimiter of a scoped address.
        None => format!(
            "http://{}/mcp",
            crate::network::connection_address(listen_address)
        )
        .replace('%', "%25"),
    };
    McpServerDetails {
        enabled: true,
        url: Some(url),
        public: public_origin.is_some(),
    }
}

#[cfg(test)]
mod tests;
