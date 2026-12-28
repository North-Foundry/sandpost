<p align="center">
  <img src="assets/brand/sandpost-logo.svg" alt="" width="96">
</p>

<h1 align="center">Sandpost</h1>

<p align="center">A self-hosted home for the emails your apps send while you build them.</p>

Sandpost catches test emails before they reach anyone real, and lets you read, search and check them.

## Why

We tried the existing email catchers, and sooner or later each one felt too tight for the way we work. So we built the one we were missing: made for teams, with the checks an email needs before it goes out, and running on your own machine or server.

## Try it

Download the app for macOS or Windows from the [releases](https://github.com/North-Foundry/sandpost/releases), or use Docker:

```sh
docker run -d --name sandpost \
  -p 127.0.0.1:8025:8025 -p 127.0.0.1:1025:1025 \
  -e SANDPOST_SMTP_AUTH=optional \
  -v sandpost:/data \
  ghcr.io/north-foundry/sandpost:0.6.0-beta.4
```

Open <http://localhost:8025>, enter the setup key printed by `docker logs sandpost`, and send your app's emails to `localhost:1025`.

Sandpost is in beta. The full documentation is on its way.

## License

[MIT](LICENSE)
