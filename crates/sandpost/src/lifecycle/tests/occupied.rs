//! Startup with addresses that another program already uses.

use super::*;
use sandpost_application::ListenerProblemReason;
use tokio::net::{TcpListener, TcpStream};

/// Occupy a system-allocated loopback port until the listener is dropped.
async fn occupy() -> (TcpListener, SocketAddr) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    (listener, address)
}

/// Wait until no service is waiting for its address any more.
async fn wait_for_services(application: &Application) {
    tokio::time::timeout(Duration::from_secs(20), async {
        while !application.listener_problems().is_empty() {
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
    })
    .await
    .expect("services must start once their addresses are free");
}

/// A desktop host opens without its services, explains each one, and starts them when it can.
#[tokio::test]
async fn services_wait_for_occupied_addresses_and_then_start() {
    let (mut configuration, _directory) = test_configuration();
    let (web, web_address) = occupy().await;
    let (mail, mail_address) = occupy().await;
    let (imap, imap_address) = occupy().await;
    configuration.web_listen_address = web_address;
    configuration.mail_listen_address = mail_address;
    configuration.imap.listen_address = Some(imap_address);

    let running = SandpostRuntime::start_with_available_listeners(configuration)
        .await
        .unwrap();
    let reported: Vec<_> = running
        .listener_problems
        .iter()
        .map(|problem| (problem.service, problem.address, problem.reason))
        .collect();
    let in_use = ListenerProblemReason::AddressInUse;
    assert_eq!(
        reported,
        [
            (ListenerService::Smtp, mail_address, in_use),
            (ListenerService::Imap, imap_address, in_use),
            (ListenerService::Http, web_address, in_use),
        ]
    );
    assert_eq!(running.web_listen_address, web_address);
    let details = running.imap.as_ref().unwrap();
    assert_eq!(details.port, Some(imap_address.port()));
    assert_eq!(details.listen_address, None);

    let mut changes = running.application.subscribe_changes();
    drop((web, mail, imap));
    wait_for_services(&running.application).await;
    assert_eq!(
        changes.try_recv().unwrap(),
        sandpost_application::ApplicationChange::Listeners
    );
    let mut greeting = [0; 3];
    let mut session = TcpStream::connect(mail_address).await.unwrap();
    session.read_exact(&mut greeting).await.unwrap();
    assert_eq!(&greeting, b"220");
    drop(session);
    for address in [web_address, imap_address] {
        TcpStream::connect(address).await.unwrap();
    }
    running.shutdown().await.unwrap();
}

/// Closing the app while its services still wait ends promptly.
#[tokio::test]
async fn shutdown_stops_waiting_for_occupied_addresses() {
    let (mut configuration, _directory) = test_configuration();
    let (_mail, mail_address) = occupy().await;
    configuration.mail_listen_address = mail_address;
    let running = SandpostRuntime::start_with_available_listeners(configuration)
        .await
        .unwrap();
    assert_eq!(running.listener_problems.len(), 1);
    tokio::time::timeout(Duration::from_secs(1), running.shutdown())
        .await
        .expect("waiting services must not delay shutdown")
        .unwrap();
}

/// A server host still stops when any of its addresses is taken.
#[tokio::test]
async fn ordinary_startup_fails_on_every_occupied_address() {
    let (_occupied, address) = occupy().await;
    for service in ["HTTP", "SMTP", "IMAP"] {
        let (mut configuration, _directory) = test_configuration();
        match service {
            "HTTP" => configuration.web_listen_address = address,
            "SMTP" => configuration.mail_listen_address = address,
            _ => configuration.imap.listen_address = Some(address),
        }
        match SandpostRuntime::start(configuration).await {
            Ok(running) => {
                running.shutdown().await.unwrap();
                panic!("an occupied {service} address must stop startup");
            }
            Err(error) => assert!(
                error
                    .to_string()
                    .starts_with(&format!("{service} listener")),
                "{error}"
            ),
        }
    }
}
