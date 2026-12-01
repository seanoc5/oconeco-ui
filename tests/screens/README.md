# UX screenshots (dev tooling)

Headless screenshots of a running OconEco app that sits behind Keycloak, so an agent
on the server can review layouts without anyone's browser.

## One-time setup

1. In Keycloak (`https://id.oconeco.com`, realm `oconeco`) create a low-privilege user,
   e.g. `ux-bot`, with a set (non-temporary) password and the same app access a normal
   reader has. Disable it any time to revoke.
2. On the server:
   ```bash
   mkdir -p ~/.config/oconeco-ux-bot
   printf 'username=ux-bot\npassword=%s\n' '<the password>' > ~/.config/oconeco-ux-bot/credentials
   chmod 600 ~/.config/oconeco-ux-bot/credentials
   ```
3. `cd tests/screens && npm ci`

## Use

```bash
node ux-shots.js http://localhost:8085 /dashboard /documents --schemes light,dark --full
```

- Default widths are 1440 (desktop) and 390 (phone: touch + mobile user agent).
- PNGs go to `shots/<host>-<port>-<timestamp>/<path>--<width>-<scheme>.png`.
- The session is saved to `auth/<host>-<port>.json` (chmod 600, gitignored) and refreshed
  automatically when Keycloak redirects again; `--login-only` refreshes it on purpose.
- That session file also works as `"storageState"` for `tests/mobile`.
- Uses the machine's installed Google Chrome (`channel: 'chrome'`), like `tests/mobile`.
