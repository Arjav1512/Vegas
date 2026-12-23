# A8EnterCode · Enter the code

**When:** After A7 or A10 sends a code. Approved by the owner 2026-12-12 (frames 5–9, 15).

**References:** `../proposals/P5-signup/P5A8Code-*`, `P5A8Wrong-*`, `P5A8Expired-*`, `P5A8Resent-*`, `P5A8TooMany-*`, reset wording `P5A10Code-*`.

## Behaviour and states

- Title "Enter the code". Body (A4's body text): sign-up "We sent a code to **<email>**. It works for a few minutes."; reset "If an account uses this address, we sent a code to **<email>**. It works for a few minutes."
- One Field "Code" (Geist Mono, `inputmode=numeric`, `autocomplete=one-time-code` so iPhones offer the code from Mail, a short numeric code). Hint "No email? Check your spam folder."; after a resend "New code sent. Only the newest code works."
- Ghost s **Send a new code** — disabled with a countdown "Send a new code in 0:42" for 60 s after each send (longer if Supabase says so); ghost s **Use a different email** (back to A7/A10, the address kept).
- Footer: **Cancel**, primary **Continue** (enabled once the code is complete).
- Errors on the field: wrong "That code isn't right. Check the email and try again." · expired "That code has expired. Send a new one." · "Too many tries. Wait a few minutes, then try again." · network · other. Supabase answers wrong and expired alike; the app says "expired" once the code's lifetime has passed since it was sent (owner's decision 3).
- Supabase limits code checks to 15 per 5 minutes **per IP address** (owner, 2026-12-23; GoTrue v2.199.0).
- iPhones may reload the tab while the person is in Mail: the step and the address (never the code) are kept in sessionStorage and the dialog reopens here.
