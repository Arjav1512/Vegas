# vegas-backup

Encrypted database backups for [Vegas](https://github.com/Arjav1512/Vegas), kept in a **private** repository so the
backup files are never public (the Vegas repository is public).

Twice a week (Mondays and Thursdays, 03:17 UTC) the **Backup** workflow (`.github/workflows/backup.yml`, copied
unchanged from Vegas):
1. dumps the `vegas` schema with the read-only `vegas_backup` role;
2. encrypts the dump on the runner with [age](https://github.com/FiloSottile/age) to the owner's public key
   (post-quantum `age1pq1…`); the plaintext never touches disk;
3. keeps only the encrypted file as a workflow artifact for 90 days.

Only the owner's private age key, kept in a password manager and never on GitHub, can decrypt a backup. Private card
data inside a backup is additionally encrypted with the game server's event key.

The scheduled run also keeps the Supabase free project from pausing after a quiet week. It uses about 20 Actions
minutes a month, well inside the private-repository allowance; no card is needed.

Restore steps and the key's history: `docs/persistence-audit.md` §7 F in the Vegas repository.
