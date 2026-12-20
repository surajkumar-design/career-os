# Account access decisions

Career OS is a private job-search workspace. Users do not interact with one another, so user-to-user reports are not a basis for account decisions.

## Lock

Use a lock to pause access while investigating a credible account compromise or service-security incident. Record the reason, review the case, and unlock when the risk is resolved. A support request can ask for a review but does not verify ownership on its own.

A signed-in user who reports possible compromise through `/support` locks their own account immediately. A public report never triggers an automatic lock. A lock blocks application data and product APIs, but keeps sign-in available for recovery. The user can start `/account-recovery`, then complete a fresh email-link or Google sign-in to unlock. If the email or Google account itself may be compromised, staff should investigate and use the admin unlock process instead.

The API also locks an account after 10 server-observed interview rate-limit denials within 10 minutes. This is a protective pause, not a finding of intentional misuse. Admins should review false positives before escalating a case.

## Ban

Ban only after a human review confirms serious or repeated, intentional misuse of Career OS. Examples include confirmed attempts to access another account's data or sustained attempts to bypass service safeguards after a warning. Link a server event or AI usage record and explain how it supports the decision. Public support requests are unverified and are not ban evidence. A failed sign-in, ordinary AI use, or a rejected resume file alone is not grounds for a ban.

Record a warning with linked evidence and a reason before an ordinary ban. The user sees the warning on the next page load after signing in. An immediate ban can skip the warning only when the admin marks the case as serious misuse and records the evidence. A ban blocks sign-in and cannot be reversed through self-service recovery.

## Review and appeal

Every lock, ban, unlock, and unban requires a reason and is recorded with the acting admin and time. A banned or locked user can send an account-access or appeal request from `/support` without signing in. Each new ticket returns a private conversation link. The user must save the link to read replies and send more details. Support staff should verify account ownership before discussing private account information or restoring access. The link proves access to the conversation, not to the email account. An authorized admin reviews the original ban evidence and appeal, records the outcome in the ticket, and can reverse the decision from the account review page.

Support replies appear in the private ticket; they are not emailed automatically. Do not paste passwords, tokens, or complete resumes into evidence notes or support replies.
