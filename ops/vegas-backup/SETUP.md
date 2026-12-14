# Moving the backups to a private repository: owner's steps

Why: the Vegas repository is public, and workflow artifacts of a public repository can be downloaded by anyone
signed in to GitHub. The backups are encrypted, but the rule is that backups stay private (₹0: a private repository
and its Actions minutes are free).

You need: your GitHub account, the `vegas_backup` connection string (the same value as Vegas's
`BACKUP_DATABASE_URL` secret; you can't read a secret back from GitHub, so use the copy in your password manager),
and your age public key (`age1pq1…`, also the value of Vegas's `BACKUP_AGE_RECIPIENT` variable).

## 1. Create the repository

GitHub → **+** → **New repository**: owner `Arjav1512`, name **`vegas-backup`**, **Private**, add a README: no.
**Create repository**.

## 2. Add the files

From your Vegas clone (folder names matter; the `.github` folder is hidden in Finder):

```bash
cd ~/Downloads/Projects                          # or wherever you keep projects
git clone https://github.com/Arjav1512/vegas-backup.git
cp -R Vegas/ops/vegas-backup/. vegas-backup/     # README.md, SETUP.md and .github/workflows/backup.yml
cd vegas-backup
git add -A && git commit -m "Backup workflow, copied unchanged from Vegas" && git push
```

## 3. The secret and the variable

**vegas-backup** → **Settings** → **Secrets and variables** → **Actions**:
- **Secrets** → **New repository secret**: name `BACKUP_DATABASE_URL`, value the `vegas_backup` connection string.
- **Variables** → **New repository variable**: name `BACKUP_AGE_RECIPIENT`, value your `age1pq1…` public key.

## 4. Actions settings

**Settings** → **Actions** → **General**:
- **Actions permissions:** "Allow Arjav1512, and select non-Arjav1512, actions and reusable workflows"; in the box:
  `actions/upload-artifact@*`. Tick **Require actions to be pinned to a full-length commit SHA**.
- **Workflow permissions:** **Read repository contents and packages permissions**; leave "Allow GitHub Actions to
  create and approve pull requests" unticked.
- **Artifact and log retention:** 90 days.

## 5. First run

**Actions** → **Backup** → **Run workflow** → **Run workflow**. In a minute or two it should be green, with one
artifact `vegas-<date and time>.dump.age`.

## 6. Test a restore (on your Mac, optional but recommended)

Download the artifact (a zip) and unzip it. Put your age key from the password manager into a file, then:

```bash
age --decrypt -i vegas-backup-key.txt vegas-*.dump.age > vegas.dump
pg_restore --list vegas.dump | grep "TABLE DATA"    # the vegas tables, one line each
rm vegas-backup-key.txt vegas.dump
```

`pg_restore` comes with Postgres (`brew install libpq` gives it without a server).

## 7. Retire the Vegas copy

When the first run here is green, tell Claude: the prepared pull request in Vegas removes `backup.yml` and points
the docs here. Then, in **Vegas** → **Settings** → **Secrets and variables** → **Actions**, delete the secret
`BACKUP_DATABASE_URL` and the variable `BACKUP_AGE_RECIPIENT`; and in Vegas → **Actions**, delete the old backup
runs' artifacts (each Backup run → Artifacts → the bin icon) once you've kept any you want.
