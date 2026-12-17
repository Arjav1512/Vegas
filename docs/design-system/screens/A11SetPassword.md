# A11SetPassword · Set a password (finishing sign-up later)

**When:** A verified account that never chose a password. Approved by the owner 2026-12-12 (frame 16).

**References:** `../proposals/P5-signup/P5A11FinishSetup-*`.

## Behaviour and states

- A2's account menu shows **Set a password** (lock icon) instead of **Change password**.
- It opens A9's form titled "Set a password": body "Choose a password for **<email>**.", primary **Save password**; it closes on success.
- The account is marked by `user_metadata.password_set = false` at sign-up; the screens read it, no security decision does.
