//! A stand-in engine for the tests, deliberately unlike SpamAssassin: it scores from 1 to 10 and a
//! low score means spam. The message content chooses how it behaves.
use std::io::{BufRead, Read, Write, stdin, stdout};
use std::time::Duration;

/**
 * Answer the protocol until standard input closes.
 */
fn main() {
    let arguments: Vec<String> = std::env::args().collect();
    if arguments.iter().any(|argument| argument == "--validate") {
        println!(r#"{{"type":"validation","valid":false,"problems":["line 3: unknown rule"]}}"#);
        return;
    }
    let mut input = stdin().lock();
    let mut greeting = String::new();
    input.read_line(&mut greeting).expect("greeting");
    println!(r#"{{"type":"ready","protocol":1,"engine":"fake","version":"1"}}"#);
    loop {
        let mut request = String::new();
        if input.read_line(&mut request).expect("request") == 0 {
            return;
        }
        let request: serde_json::Value = serde_json::from_str(&request).expect("JSON");
        let identifier = &request["id"];
        let mut message = vec![0; request["length"].as_u64().expect("length") as usize];
        input.read_exact(&mut message).expect("message");
        let score = match message.as_slice() {
            b"crash" => {
                eprintln!("the fake engine crashed");
                std::process::exit(3);
            }
            b"hang" => {
                std::thread::sleep(Duration::from_secs(60));
                return;
            }
            b"garbage" => {
                println!("not JSON");
                continue;
            }
            b"empty" => {
                println!(r#"{{"type":"result","id":{identifier}}}"#);
                continue;
            }
            b"endless" => {
                let chunk = [b'x'; 64 * 1024];
                while stdout().write_all(&chunk).is_ok() {}
                return;
            }
            b"reject" => {
                println!(r#"{{"type":"error","id":{identifier},"message":"not today"}}"#);
                continue;
            }
            b"verdict" => {
                println!(
                    r#"{{"type":"result","id":{identifier},"engine_verdict":{{"is_spam":true,"label":"junk"}}}}"#
                );
                continue;
            }
            b"spam" => 1,
            _ => 9,
        };
        println!(
            r#"{{"type":"result","id":{identifier},"score":{{"value":{score},"threshold":3,"minimum":1,"maximum":10}},"findings":[{{"name":"process","description":"{}"}}]}}"#,
            std::process::id()
        );
    }
}
