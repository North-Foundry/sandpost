# Document IMAP without a certificate

**When:** the first release after 0.6.0-beta.3 is published.

From that release, IMAP starts without a certificate on every address and logs a warning, and it is on in the container image. Until 0.6.0-beta.3 it refuses to start, and it is off in the image. The pages describe the published release, so change them then:

- [ ] `pages/docs/install/docker.md`: add `--publish 127.0.0.1:1143:1143` to the commands and to `compose.yaml`, rewrite **Enable IMAP** and update **Image defaults**.
- [ ] `pages/docs/configuration/reference.md`, **Values in the container image**: `SANDPOST_IMAP_BIND_ADDRESS` and `SANDPOST_IMAP_PORT` take the place of `SANDPOST_IMAP_ENABLED`.
- [ ] `pages/docs/configuration/imap.md`: the sentence about the image, **Use IMAP from other computers** and `auto` under **TLS**.
- [ ] `pages/docs/operations/troubleshooting.md`: remove **IMAP on a non-loopback address needs a TLS certificate**.
- [ ] `pages/docs/operations/security.md`: "On any other address, IMAP needs a certificate".
- [ ] `pages/docs/operations/deployment.md`: "IMAP is off in the image".
