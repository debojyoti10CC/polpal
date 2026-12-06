# Privy deployment fix / maintainer handoff

## Verified against the deployed app

- `https://app-rugo.djyo.tech` serves a production bundle containing the correct public Privy app ID (`cmxbj8twu02tv0hjsffvuvcog`). This is not a missing production environment variable.
- That exact origin is already in the Privy allowed-domain list.
- The public Privy application configuration has Email enabled, but Google OAuth, Twitter OAuth, and Solana wallet authentication disabled.
- The deployed bundle hardcodes all four login methods. A fresh browser confirms that the modal shows Google and Twitter despite their disabled dashboard settings. The email form does render; a complete email/OTP login was not tested.
- The deployed Connect button bypasses the app's wallet picker, so direct wallet/burner fallback is inaccessible through that button.

## Changes in this patch

- Let Privy's dashboard determine available login methods instead of forcing disabled methods into the modal.
- Always open the app's wallet picker, preserving direct Solana wallet and burner fallback.
- Guard login until Privy is initialized and surface login errors through the existing wallet error toast.
- Stop promising Google/X in onboarding when they may not be configured.

## Maintainer actions

1. If Google/X login is desired, enable and configure those providers in the Privy dashboard. Enable Solana wallet authentication if external wallets should authenticate *through Privy*; direct wallet connections do not require this.
2. Keep `https://app-rugo.djyo.tech` allowed and embedded Solana wallet creation enabled.
3. Build and deploy with the maintainer's existing Cloudflare credentials:
   ```sh
   cd app
   npm ci
   npm run build
   npx wrangler deploy
   ```
   `VITE_PRIVY_APP_ID` must be available at build time, not only as a worker runtime variable. Contributors do not need deployment credentials to submit this patch.
4. Test Email/OTP, any newly enabled social providers, wallet connection, cancellation and reconnect on the deployed domain. No production deployment or authenticated login was performed as part of this patch.

## Contributor verification

```sh
npm run build --prefix app
node scripts/test-privy-browser.mjs
```

The isolated Chromium smoke test serves the production build, checks the email form is visible, checks disabled OAuth providers are absent, closes Privy, then connects a local devnet burner. It does not submit credentials, request funds, sign transactions, or exercise authenticated backend origin checks. Override `BROWSER_BIN` if Brave is not installed.

## Separate deployment issue observed

The live agent feed at `https://api-rugo.djyo.tech/agent-feed.json` returned a response without `Access-Control-Allow-Origin`, causing browser CORS errors. This is separate from Privy authentication; the API/deployment owner should investigate its response and CORS configuration.
