# Account recovery

Classroom uses Better Auth’s one-time password-reset links. A visitor opens `/forgot-password`, submits an email address, and always receives the same confirmation message to prevent account enumeration. The server sends the link only through the configured transactional mail transport; reset tokens expire after 30 minutes.

Set `EMAIL_PROVIDER` in every environment to choose the transport:

- `local` (development only): stores messages in a process-local mailbox. Open `http://localhost:3000/api/dev/email-inbox`, copy the link from the returned message, and open it in the browser. The mailbox is unavailable in production and is cleared when the dev server restarts.
- `resend`: sends over the Resend HTTPS API and requires `RESEND_API_KEY` and `EMAIL_FROM`. Resend's shared `onboarding@resend.dev` sender is for testing only and delivers exclusively to the Resend account owner's address; verify a domain before enabling recovery for real users.
- `smtp`: sends through any SMTP relay, including Gmail. Requires `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, and `EMAIL_FROM`.

`EMAIL_MODE` is still accepted as a legacy alias, but `EMAIL_PROVIDER` takes precedence when both are set. The server never sends provider credentials to the browser, and development never prints recipient addresses, tokens, or links to server logs.

For Gmail SMTP, enable 2-Step Verification, create an App Password, and set:

```env
EMAIL_PROVIDER="smtp"
SMTP_HOST="smtp.gmail.com"
SMTP_PORT="465"
SMTP_SECURE="true"
SMTP_USER="your-address@gmail.com"
SMTP_PASSWORD="your-16-character-app-password"
EMAIL_FROM="Classroom <your-address@gmail.com>"
```

Use port `587` with `SMTP_SECURE=false` if outbound port `465` is unavailable. `EMAIL_FROM` must match the Gmail account or an alias configured under “Send mail as”. Gmail's personal-account limit is roughly 500 recipients per day, so use a dedicated account for recovery mail and monitor it. Vercel permits outbound SMTP on ports 465 and 587; the send is awaited before the request completes.

Email verification is required by default. For a temporary deployment without a
configured mail sender, set `REQUIRE_EMAIL_VERIFICATION=false`. This also disables
verification delivery on sign-up. Remove the override or set it to `true` before
relying on verified email ownership.

To use a real provider locally, set `EMAIL_PROVIDER` to `resend` or `smtp` and provide that provider's credentials plus `EMAIL_FROM`. Better Auth returns a forbidden response for sign-in while `emailVerified` is false. Sign-in does not synchronously call the mail provider; use the resend-verification action on the sign-in form or `POST /api/auth/send-verification-email` with `{ "email": "user@example.test", "callbackURL": "/app" }`. Provider connections time out after eight seconds, and SMTP allows up to fifteen seconds for the message exchange.

Resetting a password revokes every active session. Better Auth’s Prisma adapter is configured for transactions, so token consumption, session revocation, and password replacement succeed or fail together. Users who cannot access their inbox must contact the class administrator or support; staff must verify the account holder through an out-of-band policy before initiating a recovery workflow.

