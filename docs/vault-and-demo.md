# Local vault and sample demo

## Start an encrypted workspace

Install the updated Python dependencies with `python -m pip install -e ".[dev]"`. From the repository root run the following command, then open localhost on port 8000.

```powershell
.\.venv\Scripts\python.exe -m app
```

Create a passphrase in the browser. The command uses `data/local/bearing.vault` by default. Existing SQLite records require a separate migration. Use `--vault` to specify another vault. Explicit `--database` and direct app-factory use can open a plaintext development workspace. Unlocking derives an AES-256-GCM key with scrypt and stores the key in process memory. SQLite works in memory and each committed write atomically replaces the encrypted snapshot. Requests use a local HttpOnly session cookie. The workspace locks after 15 minutes without profile requests, or when you select Lock. Failed unlocks impose a retry delay.

## Back up and restore

Choose **Profile → Download encrypted workspace** to save the latest encrypted snapshot of every local profile. Stop Bearing before running an offline backup or restore. Either backup method produces a JSON envelope containing an encrypted SQLite snapshot and requires its source passphrase. The restore checks authentication, the schema, and SQLite integrity. Choose a new file for each backup.

```powershell
.\.venv\Scripts\python.exe -m scripts.vault_backup export data/local/bearing.vault data/local/bearing-backup.json
.\.venv\Scripts\python.exe -m scripts.vault_backup restore data/local/restored.vault data/local/bearing-backup.json
```

To replace a verified existing vault, add `--replace --previous data/local/bearing-before-restore.json`. The command first validates the incoming backup and saves the old encrypted data to the new path. The restored vault uses the backup's passphrase.

## Threat model

The vault protects the snapshot and encrypted backup on a lost device while locked. A shared computer still needs separate operating-system users and filesystem permissions. Someone with access to the unlocked browser, extensions, process memory, or OS can access records. Temporary encrypted files and manual JSON or PDF exports have separate lifecycles. Standard exports remain plaintext. The server disables access logs in the CLI, and health records are excluded from application logging and public demo feedback. A forgotten passphrase makes the corresponding vault and backup inaccessible. This mode is for fictional testing pending independent security review.

## Sample-only demo

Run `python -m app --public-samples --port 8037` for a loopback preview. This mode serves invented examples and sample reports and creates no profile database. The optional feedback accepts only a fixed yes/no answer and keeps counts in memory until restart.

For a host with Docker Compose and a DNS name, set `BEARING_DEMO_DOMAIN` to the hostname, point DNS to that host, and run `docker compose -f compose.demo.yaml up --build -d`. Caddy fronts the sample container and handles HTTPS. The container exposes only the proxy ports on the host.
