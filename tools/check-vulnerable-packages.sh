#!/usr/bin/env bash
#
# Fails the build when any project depends on a package with a known advisory.
#
# `dotnet list package --vulnerable` prints findings but always exits 0, so on
# its own it is a report nobody reads. This turns it into a gate.
#
# Transitive packages are included deliberately: Microsoft.Bcl.Cryptography
# reached this project only through Microsoft.IdentityModel.Tokens, and that is
# exactly the kind of dependency nobody thinks to check by hand.
#
set -euo pipefail

PROJECT="${1:-MessApp.slnx}"

echo "Auditing $PROJECT for known vulnerabilities..."
output=$(dotnet list "$PROJECT" package --vulnerable --include-transitive 2>&1)
echo "$output"

# NU1901-NU1904 are low/moderate/high/critical advisories.
if echo "$output" | grep -qiE "NU190[1-4]|has the following vulnerable packages"; then
  echo ""
  echo "::error::Vulnerable packages found. Raise the offending version, or add a" >&2
  echo "::error::documented exception if no fixed release exists yet." >&2
  exit 1
fi

echo ""
echo "No known vulnerabilities."
