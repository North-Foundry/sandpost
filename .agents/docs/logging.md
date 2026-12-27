# Logs

Sandpost writes what happens to files, so that a problem can be understood after it happened. Nothing is
ever sent anywhere. `crates/sandpost-logging` implements it for every host.

## Files

```text
<data directory>/logs/2026/12/27/14-runtime.log
<data directory>/logs/2026/12/27/14-app.log
```

- One file per hour of the computer's clock: `runtime` is the Rust part, `app` the desktop app's Node.js
  part. The container and the server alone have only `runtime`. Every line has its offset from UTC,
  so the hour repeated in autumn stays readable. In the container the clock follows `TZ`, UTC when unset;
  the image includes the time zones.
- An hour that exceeds 20 MB continues in `14-runtime.2.log`.
- Directories and files are readable only by the user that runs Sandpost, where the system supports it.
- Standard error keeps its own output and level, as before, so `docker logs` works. The setup key is
  printed on standard output only.
- Maintenance commands use standard error alone: they may run beside the server.

## Entries

```text
2026-12-27T14:32:08.412+01:00 ERROR [sandpost_web_api::error] API storage operation failed error="…" request=12
    caused by: database is locked
    stack:
      0: sandpost_web_api::error::map_application_error  at crates/sandpost-web-api/src/error.rs:117:13
```

A header with time, level, target, message and values, then details indented by four spaces. Text from
outside cannot begin a line, and control characters are escaped, so an entry cannot be forged. A value is
cut at 8 KB.

- Values of the enclosing spans follow those of the event: `session` and `peer` for SMTP and IMAP,
  `request` for HTTP. Give every new listener or worker a span of its own.
- Pass an error as `error = &error as &dyn std::error::Error` to have its causes listed.
- `ERROR` entries carry a stack trace, at most five per second. For an error that was returned, it shows
  where it was logged, not where it began. Panics always have one, and name the thread and location.
- Release builds keep the names of functions but not their lines, which would take the Linux binary from 37
  to 160 MB. Development builds show both. The location of a panic is always there.

## Never logged

Contents and subjects of messages, passwords, tokens, the setup key, search text. HTTP requests show the
route's pattern, not the path. Of web addresses only the host is written: the logger itself removes the
rest from every value. A refused sign-in does not show the address typed, which may be a password. User
names, IP addresses and paths may appear. The smoke test checks passwords, tokens, setup key and subject.

## Writing without waiting

The code that logs puts the entry in a queue in memory; one thread names the functions of stack traces and
writes. The queue holds 16384 entries: beyond that new ones are dropped, and the log says how many. A disk
that cannot be written loses entries and is reported on standard error once a minute; it never stops
Sandpost. Only a panic waits for the disk, at most two seconds, and a normal exit, at most three.

## Retention

At startup and at each new hour the runtime deletes files older than the days kept, then the oldest ones
until the total fits. It never deletes the newest file, the hours of the last crash, or anything that is not a log file.

| Environment variable | `[logging]` field | Default | Meaning |
| --- | --- | --- | --- |
| `SANDPOST_LOG_FILE_LEVEL` | `file_level` | `info`; `debug` in development builds | `error`, `warn`, `info`, `debug`, `trace`, or a tracing filter; `off` writes none and disables crash detection |
| `SANDPOST_LOG_RETENTION_DAYS` | `retention_days` | `14` | Days kept, today included; 1 to 3650 |
| `SANDPOST_LOG_MAXIMUM_MEGABYTES` | `maximum_megabytes` | `200` | Space for all files; 50 to 100000 |

`debug` and `trace` alone concern Sandpost: its libraries stay at `info`, and a filter such as
`info,tantivy=debug` includes them. The desktop app's log follows the same setting, which the runtime reports
when it starts; the installed app reads it from `~/.sandpost/config.toml`. A change needs a restart.
`SANDPOST_LOG_LEVEL` concerns standard error only.

Log at `INFO` what an owner needs to follow what happened, once for each message, delivery or start, and at
`DEBUG` single sessions, commands and calls: production does not write them.

## Crashes

`runtime.session` is locked while the runtime runs and holds its version until it closes. Content without
a lock means that the previous run was killed, ran out of memory or lost power: the cause cannot be known.
That, or a panic, is saved in `crash-runtime.json`; the hour of the crash and the one before are kept
until another crash replaces it or it is dismissed. A panic is recorded even when the runtime goes on.

## Desktop app

`apps/desktop/src/logging` writes the `app` log with the format and rules above, from Electron's main
process and, on macOS, from the separate server process; `process` tells them apart. The runtime reports
the directory, so moving the data moves both logs, and cleans both. Entries logged before the directory is
known wait in memory; when the runtime does not start they go to the default directory.

- Entries wait at most 200 ms and are written together with asynchronous calls. At most 5000 wait: more are
  dropped and counted. Only an uncaught error writes at once, because the process ends.
- Recorded: start, versions, windows, sleep, IPC calls (channel, duration and failure, never arguments or
  results), stopped or unresponsive windows, uncaught errors, and the interface's own errors from Vue,
  the page and rejected promises, at most twenty a minute.
- An uncaught error or a crashed window is saved in `crash-app.json`, like the runtime's.
- Electron keeps dumps of native crashes in its own `crashDumps` directory, the server process's included.
  They are never uploaded, may hold pieces of messages, and are deleted after 14 days.
- **Help › Show Logs** opens the directory. A failed start offers the same button, with a reminder that the
  files are not redacted.

## Reading the logs

**Administration › Logs**, for Owners only, in the browser and the desktop app. It shows an hour's entries,
newest first, both logs merged by time, with filters for source and level and a text search. The filters stay
in sight while the entries scroll; found text is marked, and details that hold it open. `reader.rs`
reads them; `sandpost-application/src/logs.rs` checks the role for the API and the desktop bridge alike. A
caller chooses a date, an hour and a source, never a path.

| Route under `/api/v1/logs` | Result |
| --- | --- |
| `GET /` | Files, and crashes not dismissed |
| `GET /entries` | A page: `date`, `hour`, optional `source`, `levels`, `text`, `before`, `limit` |
| `GET /files/{date}/{hour}/{source}` | The hour's log as written, **not redacted** |
| `GET /report`, `GET /report/archive` | The redacted report, to look at or as a zip |
| `DELETE /crashes/{source}` | Dismiss a crash |
| `POST /interface-errors` | An unexpected error of the interface in a browser, from any signed-in user, at most twenty a minute |

## Problem reports

A report holds the version, the system and the logs of an hour and the one before, redacted. Owners see a
notice after a crash, until one dismisses it, and can prepare a report from it or from the page at any time.
They see the text, download the zip and attach it by hand: the GitHub issue that opens carries only version
and system. The desktop bridge accepts the text of an issue, never its address.

`redaction/rules.rs` lists the rules in `RULES`, applied in that order. Each is a type of its own that
implements `RedactionRule`: its name, its pattern, and what replaces a match. To remove something else, write
a rule, add it to the list and test it alone. The same value always gets the same alias, such as `<user-1>`,
throughout a report. Rules cannot recognise every name in free text, so the interface asks to look first.
Dumps of native crashes are never included.
