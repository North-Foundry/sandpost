use super::*;

/// Proxy mode advertises the backend entry point even without embedded frontend assets.
#[test]
fn frontend_proxy_reports_the_same_origin_web_url() {
    let mut configuration = Configuration::from_values(|_| None).unwrap();
    configuration.frontend_proxy_url = Some("http://127.0.0.1:5173".into());
    let output = StartupSummary {
        listener_problems: &[],
        mail_listen_address: "127.0.0.1:1025".parse().unwrap(),
        mail_authentication_required: false,
        mail_encryption: MailListenerEncryption::None,
        web_listen_address: "127.0.0.1:8025".parse().unwrap(),
        configuration: &configuration,
        imap: None,
        bootstrap_secret: Some("development-setup-secret"),
    }
    .to_string();
    assert_eq!(row_value(&output, "Web UI"), "http://127.0.0.1:8025");
    assert_eq!(
        row_value(&output, "Frontend proxy"),
        "http://127.0.0.1:5173"
    );
    assert!(output.contains("Local setup URL: http://127.0.0.1:8025/setup"));
}

/// A configured public URL is reported next to the local address it is proxied to.
#[test]
fn public_url_is_reported_with_the_local_address() {
    let configuration = Configuration::from_values(|name| {
        (name == "SANDPOST_HTTP_PUBLIC_URL").then(|| "https://mail.example.test".into())
    })
    .unwrap();
    let output = StartupSummary {
        listener_problems: &[],
        mail_listen_address: "127.0.0.1:1025".parse().unwrap(),
        mail_authentication_required: false,
        mail_encryption: MailListenerEncryption::None,
        web_listen_address: "127.0.0.1:8025".parse().unwrap(),
        configuration: &configuration,
        imap: None,
        bootstrap_secret: None,
    }
    .to_string();
    assert_eq!(
        row_value(&output, "Public URL"),
        "https://mail.example.test"
    );
    assert_eq!(row_value(&output, "Listening"), "127.0.0.1:1025");
}

/// Read an aligned row without depending on column spacing.
fn row_value<'output>(output: &'output str, label: &str) -> &'output str {
    output
        .lines()
        .map(str::trim)
        .find_map(|line| {
            line.strip_prefix(label)
                .filter(|value| value.starts_with(char::is_whitespace))
                .map(str::trim)
        })
        .unwrap_or_else(|| panic!("missing row: {label}"))
}

/// Render configured defaults without duplicating their values in the renderer.
#[test]
fn default_configuration_reports_current_transport_and_storage_capabilities() {
    let configuration = Configuration::from_values(|_| None).unwrap();
    let output = StartupSummary {
        listener_problems: &[],
        mail_listen_address: "127.0.0.1:1025".parse().unwrap(),
        mail_authentication_required: false,
        mail_encryption: MailListenerEncryption::None,
        web_listen_address: configuration.web_listen_address,
        configuration: &configuration,
        imap: None,
        bootstrap_secret: None,
    }
    .to_string();
    assert!(output.contains("Sandpost"));
    assert_eq!(row_value(&output, "Host"), "127.0.0.1");
    assert_eq!(row_value(&output, "Port"), "1025");
    assert_eq!(row_value(&output, "Encryption"), "none");
    assert_eq!(
        row_value(&output, "Auth"),
        "optional (unauthenticated local mail accepted)"
    );
    assert_eq!(
        row_value(&output, "API"),
        "http://127.0.0.1:8025/api/v1/messages"
    );
    if sandpost_web_api::EMBEDDED_FRONTEND {
        assert_eq!(row_value(&output, "Web UI"), "http://127.0.0.1:8025");
    } else {
        assert!(!output.contains("Web UI"));
    }
    assert_eq!(
        row_value(&output, "Database"),
        format!("SQLite · {}", configuration.database_path.display())
    );
    assert_eq!(
        row_value(&output, "Data"),
        configuration.data_directory.display().to_string()
    );
    assert_eq!(
        row_value(&output, "Attachments"),
        "in original messages (SQLite)"
    );
    assert_eq!(
        row_value(&output, "Configuration"),
        "defaults and environment"
    );
    assert_eq!(output.matches("Ready to receive mail.").count(), 1);
    assert!(!output.contains('\u{1b}'));
    assert_eq!(
        row_value(&output, "Status"),
        "disabled (SANDPOST_IMAP_ENABLED=false)"
    );
    assert!(!output.contains("Inbox"));
}

/// Report the configuration file that was read in the storage section.
#[test]
fn storage_section_reports_the_configuration_file() {
    let mut configuration = Configuration::from_values(|_| None).unwrap();
    configuration.configuration_path = Some(std::path::PathBuf::from("/etc/sandpost/config.toml"));
    let output = StartupSummary {
        listener_problems: &[],
        mail_listen_address: "127.0.0.1:1025".parse().unwrap(),
        mail_authentication_required: false,
        mail_encryption: MailListenerEncryption::None,
        web_listen_address: configuration.web_listen_address,
        configuration: &configuration,
        imap: None,
        bootstrap_secret: None,
    }
    .to_string();
    assert_eq!(
        row_value(&output, "Configuration"),
        "/etc/sandpost/config.toml"
    );
}

/// Report the IMAP service's host, port, security, and bound address.
#[test]
fn imap_section_reports_connection_details() {
    let configuration = Configuration::from_values(|_| None).unwrap();
    let imap = ImapServerDetails {
        enabled: true,
        host: Some("mail.example.test".into()),
        port: Some(993),
        security: ImapSecurity::Implicit,
        listen_address: Some("0.0.0.0:993".parse().unwrap()),
    };
    let output = StartupSummary {
        listener_problems: &[],
        mail_listen_address: "127.0.0.1:1025".parse().unwrap(),
        mail_authentication_required: true,
        mail_encryption: MailListenerEncryption::None,
        web_listen_address: configuration.web_listen_address,
        configuration: &configuration,
        imap: Some(&imap),
        bootstrap_secret: None,
    }
    .to_string();
    let imap_section = output.split("\nIMAP\n").nth(1).unwrap();
    assert!(imap_section.contains("mail.example.test"), "{output}");
    assert_eq!(row_value(imap_section, "Port"), "993");
    assert_eq!(row_value(imap_section, "Security"), "implicit TLS (IMAPS)");
    assert_eq!(row_value(imap_section, "Listening"), "0.0.0.0:993");
}

/// Preserve custom ports, database settings, and specific network interface addresses.
#[test]
fn environment_overrides_are_reflected_without_printing_unrelated_settings() {
    let configuration = Configuration::from_values(|setting_name| match setting_name {
        "SANDPOST_SMTP_BIND_ADDRESS" => Some("192.0.2.10".into()),
        "SANDPOST_SMTP_PORT" => Some("2525".into()),
        "SANDPOST_HTTP_BIND_ADDRESS" => Some("192.0.2.11".into()),
        "SANDPOST_HTTP_PORT" => Some("8080".into()),
        "SANDPOST_DATA_DIRECTORY" => Some("/srv/mail-data".into()),
        "SANDPOST_DATABASE_PATH" => Some("/srv/custom/capture.sqlite3".into()),
        "SANDPOST_LOG_LEVEL" => Some("private-filter-value".into()),
        _ => None,
    })
    .unwrap();
    let output = StartupSummary {
        listener_problems: &[],
        mail_listen_address: configuration.mail_listen_address,
        mail_authentication_required: true,
        mail_encryption: MailListenerEncryption::None,
        web_listen_address: configuration.web_listen_address,
        configuration: &configuration,
        imap: None,
        bootstrap_secret: None,
    }
    .to_string();
    assert_eq!(row_value(&output, "Host"), "192.0.2.10");
    assert_eq!(row_value(&output, "Port"), "2525");
    assert_eq!(
        row_value(&output, "Auth"),
        "required (SMTP access credentials, PLAIN/LOGIN)"
    );
    assert_eq!(
        row_value(&output, "API"),
        "http://192.0.2.11:8080/api/v1/messages"
    );
    assert_eq!(
        row_value(&output, "Database"),
        "SQLite · /srv/custom/capture.sqlite3"
    );
    assert!(!output.contains("private-filter-value"));
    assert!(output.contains("/srv/mail-data"));
}

/// Use actual bound ports, including those assigned for configured port zero.
#[test]
fn bound_listener_addresses_take_precedence_over_requested_addresses() {
    let configuration = Configuration::from_values(|setting_name| match setting_name {
        "SANDPOST_SMTP_BIND_ADDRESS" | "SANDPOST_HTTP_BIND_ADDRESS" => Some("127.0.0.1".into()),
        "SANDPOST_SMTP_PORT" | "SANDPOST_HTTP_PORT" => Some("0".into()),
        _ => None,
    })
    .unwrap();
    let output = StartupSummary {
        listener_problems: &[],
        configuration: &configuration,
        imap: None,
        bootstrap_secret: None,
        mail_listen_address: "127.0.0.1:34567".parse().unwrap(),
        mail_authentication_required: false,
        mail_encryption: MailListenerEncryption::None,
        web_listen_address: "127.0.0.1:45678".parse().unwrap(),
    }
    .to_string();
    assert_eq!(row_value(&output, "Port"), "34567");
    assert_eq!(
        row_value(&output, "API"),
        "http://127.0.0.1:45678/api/v1/messages"
    );
    if sandpost_web_api::EMBEDDED_FRONTEND {
        assert_eq!(row_value(&output, "Web UI"), "http://127.0.0.1:45678");
    }
    assert!(output.contains("127.0.0.1:34567"));
    assert!(!output.contains("127.0.0.1:0"));
}

/// Distinguish wildcard listeners from local client addresses for IPv4 and IPv6.
#[test]
fn wildcard_and_specific_ipv6_addresses_have_usable_client_representations() {
    let configuration = Configuration::from_values(|_| None).unwrap();
    for (listen_address, expected_host, expected_url) in [
        (
            "0.0.0.0:2525",
            "127.0.0.1",
            "http://127.0.0.1:2525/api/v1/messages",
        ),
        ("[::]:2525", "::1", "http://[::1]:2525/api/v1/messages"),
        ("[::1]:2525", "::1", "http://[::1]:2525/api/v1/messages"),
        (
            "[2001:db8::2]:2525",
            "2001:db8::2",
            "http://[2001:db8::2]:2525/api/v1/messages",
        ),
        (
            "[fe80::2%3]:2525",
            "fe80::2%3",
            "http://[fe80::2%253]:2525/api/v1/messages",
        ),
    ] {
        let output = StartupSummary {
            listener_problems: &[],
            configuration: &configuration,
            imap: None,
            bootstrap_secret: None,
            mail_listen_address: listen_address.parse().unwrap(),
            mail_authentication_required: true,
            mail_encryption: MailListenerEncryption::None,
            web_listen_address: listen_address.parse().unwrap(),
        }
        .to_string();
        assert_eq!(row_value(&output, "Host"), expected_host);
        assert_eq!(row_value(&output, "API"), expected_url);
        if sandpost_web_api::EMBEDDED_FRONTEND {
            assert_eq!(
                row_value(&output, "Web UI"),
                expected_url.strip_suffix("/api/v1/messages").unwrap()
            );
        }
        assert!(output.contains(listen_address));
    }
}

/// Make the ephemeral startup credential and local setup URL easy to find in container logs.
#[test]
fn bootstrap_summary_prints_secret_once_and_labels_local_setup_url() {
    let configuration = Configuration::from_values(|name| match name {
        "SANDPOST_HTTP_BIND_ADDRESS" => Some("0.0.0.0".into()),
        "SANDPOST_HTTP_PORT" => Some("8025".into()),
        "SANDPOST_DATA_DIRECTORY" => Some("/data".into()),
        _ => None,
    })
    .unwrap();
    let output = StartupSummary {
        listener_problems: &[],
        configuration: &configuration,
        mail_listen_address: configuration.mail_listen_address,
        mail_authentication_required: true,
        mail_encryption: MailListenerEncryption::None,
        web_listen_address: configuration.web_listen_address,
        imap: None,
        bootstrap_secret: Some("SP-STARTUP-SECRET"),
    }
    .to_string();
    assert_eq!(output.matches("SP-STARTUP-SECRET").count(), 1);
    assert!(output.contains("INSTANCE NOT INITIALIZED"));
    assert!(output.contains("Local setup URL: http://127.0.0.1:8025/setup"));
    assert_eq!(row_value(&output, "Data"), "/data");
    assert!(output.contains("Listening  0.0.0.0:8025"));
}

/// SMTP always reports its configured listener and allocated port.
#[test]
fn smtp_listener_is_always_reported() {
    let configuration = Configuration::from_values(|_| None).unwrap();
    let output = StartupSummary {
        listener_problems: &[],
        configuration: &configuration,
        mail_listen_address: "127.0.0.1:12345".parse().unwrap(),
        mail_authentication_required: false,
        mail_encryption: MailListenerEncryption::None,
        web_listen_address: configuration.web_listen_address,
        imap: None,
        bootstrap_secret: None,
    }
    .to_string();
    assert_eq!(row_value(&output, "Port"), "12345");
    assert_eq!(row_value(&output, "Listening"), "127.0.0.1:12345");
}

/// Prevent configured filenames from injecting terminal styling or false readiness lines.
#[test]
fn configured_path_controls_are_escaped_in_plain_text_output() {
    let configuration = Configuration::from_values(|setting_name| {
        (setting_name == "SANDPOST_DATABASE_PATH")
            .then(|| "data/\u{1b}[31m\nReady to receive mail.\t.sqlite3".into())
    })
    .unwrap();
    let output = StartupSummary {
        listener_problems: &[],
        mail_listen_address: configuration.mail_listen_address,
        mail_authentication_required: true,
        mail_encryption: MailListenerEncryption::None,
        web_listen_address: configuration.web_listen_address,
        configuration: &configuration,
        imap: None,
        bootstrap_secret: None,
    }
    .to_string();
    assert!(!output.contains('\u{1b}'));
    assert!(!output.contains('\t'));
    assert!(row_value(&output, "Database").contains("\\u{1b}[31m\\n"));
    assert_eq!(
        output
            .lines()
            .filter(|line| *line == "Ready to receive mail.")
            .count(),
        1
    );
}

/// Each transport protection is named in the Encryption row.
#[test]
fn encryption_row_names_the_transport_protection() {
    let configuration = Configuration::from_values(|_| None).unwrap();
    for (encryption, expected) in [
        (
            MailListenerEncryption::StartTlsOptional,
            "STARTTLS (optional)",
        ),
        (
            MailListenerEncryption::StartTlsRequired,
            "STARTTLS (required)",
        ),
        (MailListenerEncryption::Implicit, "implicit TLS"),
    ] {
        let output = StartupSummary {
            listener_problems: &[],
            mail_listen_address: "0.0.0.0:587".parse().unwrap(),
            mail_authentication_required: true,
            mail_encryption: encryption,
            web_listen_address: configuration.web_listen_address,
            configuration: &configuration,
            imap: None,
            bootstrap_secret: None,
        }
        .to_string();
        assert_eq!(row_value(&output, "Encryption"), expected);
    }
}

/// A service waiting for its address is not reported as listening.
#[test]
fn waiting_services_are_reported_instead_of_their_address() {
    let configuration = Configuration::from_values(|_| None).unwrap();
    let address = configuration.mail_listen_address;
    let problem = ListenerProblem::new(
        ListenerService::Smtp,
        address,
        &std::io::Error::new(std::io::ErrorKind::AddrInUse, "address in use"),
    );
    let output = StartupSummary {
        listener_problems: &[problem],
        mail_listen_address: address,
        mail_authentication_required: false,
        mail_encryption: MailListenerEncryption::None,
        web_listen_address: configuration.web_listen_address,
        configuration: &configuration,
        imap: None,
        bootstrap_secret: None,
    }
    .to_string();
    assert_eq!(
        row_value(&output, "Listening"),
        "no, waiting for the address (address in use)"
    );
    assert!(output.contains("Not receiving mail yet."));
    assert!(!output.contains("Ready to receive mail."));
}
