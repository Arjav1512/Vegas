# A8EnterCode · Enter the code

**When:** After A7 or A10 sends a code. Approved by the owner 2026-12-12 (frames 5–9, 15).

**References:** `../proposals/P5-signup/P5A8Code-*`, `P5A8Wrong-*`, `P5A8Expired-*`, `P5A8Resent-*`, `P5A8TooMany-*`, reset wording `P5A10Code-*`.

## Behaviour and states

- Title "Enter the code". Body (A4's body text): sign-up "We sent a 6-digit code to **<email>**. It works for 10 minutes."; reset "If an account uses this address, we sent a 6-digit code to **<email>**. It works for 10 minutes."
- One Field "Code" (Geist Mono, `inputmode=numeric`, `autocomplete=one-time-code` so iPhones offer the code from Mail, 6 digits). Hint "No email? Check your spam folder."; after a resend "New code sent. Only the newest code works."
- Ghost s **Send a new code** — disabled with a countdown "Send a new code in 0:42" for 60 s after each send (longer if Supabase says so); ghost s **Use a different email** (back to A7/A10, the address kept).
- Footer: **Cancel**, primary **Continue** (enabled at 6 digits).
- Errors on the field: wrong "That code isn't right. Check the email and try again." · expired "That code has expired. Send a new one." · "Too many tries. Wait a few minutes, then try again." · network · other. Supabase answers wrong and expired alike; the app says "expired" once 10 minutes have passed since the code was sent (owner's decision 3).
- Supabase limits code checks to 30 per 5 minutes **per IP address** (measured on GoTrue v2.199.0, 2026-12-13).
- iPhones may reload the tab while the person is in Mail: the step and the address (never the code) are kept in sessionStorage and the dialog reopens here.
