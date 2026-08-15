#!/usr/bin/env python
"""Generate the two secrets caregiver login needs.

    uv run --directory backend python ../scripts/set-password.py

Prints SESSION_SECRET and CAREGIVER_PASSWORD_HASH to paste into backend/.env.
The password is read without echoing and is never written to disk or logged.
"""

import getpass
import secrets
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from auth import hash_password  # noqa: E402

MIN_LENGTH = 12


def main() -> int:
    print("Caregiver login setup\n")

    email = input("Caregiver email: ").strip()
    if not email or "@" not in email:
        print("That does not look like an email address.")
        return 1

    password = getpass.getpass(f"Password (min {MIN_LENGTH} chars): ")
    if len(password) < MIN_LENGTH:
        print(f"Too short — use at least {MIN_LENGTH} characters.")
        return 1
    if password != getpass.getpass("Repeat password: "):
        print("Passwords do not match.")
        return 1

    print("\nAdd these to backend/.env:\n")
    print(f"SESSION_SECRET={secrets.token_hex(32)}")
    print(f"CAREGIVER_EMAIL={email}")
    print(f"CAREGIVER_PASSWORD_HASH={hash_password(password)}")
    print("\nKeep .env out of git — it already is, via .gitignore.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
