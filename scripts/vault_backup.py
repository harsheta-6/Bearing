"""Back up or restore an offline Bearing vault without writing plaintext."""

import argparse
import getpass
from sqlite3 import DatabaseError
from pathlib import Path

from cryptography.exceptions import InvalidTag

from app.vault import MAX_BYTES, Vault, atomic_save, decode, validate_snapshot


def checked_backup(path, password):
    if path.stat().st_size > MAX_BYTES:
        raise ValueError("Backup exceeds its size limit.")
    encrypted = path.read_bytes()
    snapshot, _, _ = decode(encrypted, password)
    validate_snapshot(snapshot)
    return encrypted


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("operation", choices=("export", "restore"))
    parser.add_argument("vault", type=Path)
    parser.add_argument("backup", type=Path)
    parser.add_argument("--previous", type=Path, help="Encrypted copy of the vault before replacement")
    parser.add_argument("--replace", action="store_true", help="Confirm replacement of an existing vault")
    args = parser.parse_args()
    paths = [path.resolve() for path in (args.vault, args.backup, args.previous) if path]
    if len(paths) != len(set(paths)):
        parser.error("Use distinct paths for the vault and backups.")
    password = getpass.getpass("Source passphrase: ")
    vault = Vault(args.vault)
    try:
        vault.acquire_file_lock()
        try:
            if args.operation == "export":
                if args.backup.exists():
                    raise ValueError("Choose a new backup filename.")
                atomic_save(args.backup, checked_backup(args.vault, password))
            else:
                payload = checked_backup(args.backup, password)
                if args.vault.exists():
                    if not args.replace or args.previous is None or args.previous.exists():
                        raise ValueError("Confirm replacement and specify a new --previous path.")
                    old_password = getpass.getpass("Existing vault passphrase: ")
                    atomic_save(args.previous, checked_backup(args.vault, old_password))
                atomic_save(args.vault, payload)
        finally:
            vault.close()
    except (OSError, ValueError, TypeError, KeyError, DatabaseError, InvalidTag):
        parser.exit(1, "Backup or restore failed. Check the path, format and passphrase.\n")
    print("Encrypted backup operation complete.")


if __name__ == "__main__":
    main()
