# A9Password · Create a password / Set a new password

**When:** After a correct code. Approved by the owner 2026-12-12 (frames 10–13).

**References:** `../proposals/P5-signup/P5A9CreatePassword-*`, `P5A9Mismatch-*`, `P5A9SetNew-*`, `P5A9Changed-*`.

## Behaviour and states

- **Create a password** (a new account, or one that never set a password): body "Your email is confirmed. Choose a password for **<email>**."; Fields "Password" (hint "At least 10 characters.") and "Confirm password"; primary **Create account**. On success the dialog closes where the person was and the E3 toast "Account created. Welcome to Vegas." shows (owner's decision 4); at a table as a guest, A4 follows.
- **Set a new password** (Forgot password, or an existing account that went through Create an account: owner's change 1): body "Your email is confirmed. Choose a new password for **<email>**."; Fields "New password", "Confirm new password"; caption "Saving signs out your other devices."; primary **Save password**. Then **Password changed**: "You're signed in. Use your new password the next time you sign in. Your other devices are signed out." and **Done**.
- As A6: the mismatch "The passwords don't match." shows once the confirmation is as long as the password; errors "That password is too easy to guess. Try a longer one." · "That's your current password. Choose a new one."
- Cancel leaves the account signed in without a password; it finishes later through A11, Create an account or Forgot password.
