# Email via Amazon SES (own domain, inbox-friendly)

## 1. App env vars (`.env` on the server / Vercel dashboard)
```
AWS_REGION=ap-south-1
SES_FROM_EMAIL=no-reply@learniee.in      # must be on a verified SES identity
SES_FROM_NAME=Learniee                   # optional
SES_REPLY_TO=support@learniee.in         # optional
SES_CONFIGURATION_SET=                   # optional
```
The EC2/Vercel AWS credentials need `ses:SendEmail` + `ses:SendRawEmail`.

## 2. DNS for the verified DOMAIN identity (SES > Identities > learniee.in)
- **DKIM:** Easy DKIM -> add the 3 CNAME records; wait for "Successful".
- **Custom MAIL FROM** (e.g. `mail.learniee.in`): add the MX (`feedback-smtp.ap-south-1.amazonses.com`, priority 10) and TXT (`v=spf1 include:amazonses.com ~all`) records. Gives SPF alignment.
- **DMARC:** TXT `_dmarc.learniee.in` = `v=DMARC1; p=none; rua=mailto:dmarc@learniee.in` (move to `p=quarantine` once reports look clean).

## 3. Cognito (signup + forgot-password OTP emails)
These are sent by Cognito, not by this code. Route them through SES:
Cognito > User pool `learnie-users` > Messaging > Email > Edit
- Email provider: **Send email with Amazon SES**
- SES Region: Asia Pacific (Mumbai)
- FROM email address: the same verified address as `SES_FROM_EMAIL`
- FROM sender name: `Learniee`
- REPLY-TO: `support@learniee.in`
Then edit the verification message template (Messaging > Message templates) to a clear subject like "Your Learniee verification code".

## 4. Check
Send a code to a Gmail address -> Show original -> SPF, DKIM, DMARC all say PASS.
