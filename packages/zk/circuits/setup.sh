#!/usr/bin/env bash
# Builds the LOTUS membership circuit end to end:
#   circuit → r1cs/wasm → Powers of Tau → Groth16 zkey → verification key → packages/zk/artifacts/
#
# Running it produces a new proving/verification key pair, and a proof verifies only against the
# pair it was made with, so redeploy the chaincode and the web app together after running it.
#
# Needs circomlib (`npm install --no-save circomlib` at the repository root); circom2 and snarkjs
# run through npx.
#
# Powers of Tau is the shared random setup ("ceremony") that Groth16 keys are built on; its keys
# are safe as long as one participant threw their randomness away. The public Hermez file is
# downloaded automatically (or place it at circuits/build/powersOfTau28_hez_final_14.ptau
# yourself); its official blake2b hash is checked. If it can't be fetched, a local ceremony is
# generated, which is fine for demos only.
set -euo pipefail
ZK_DIR="$(cd "$(dirname "$0")/.." && pwd)"
REPO_ROOT="$(cd "$ZK_DIR/../.." && pwd)"
BUILD="$ZK_DIR/circuits/build"
ARTIFACTS="$ZK_DIR/artifacts"
WEB_ZK="$REPO_ROOT/apps/web/public/zk"
SNARKJS="npx snarkjs"
mkdir -p "$BUILD" "$ARTIFACTS"

if [ ! -d "$REPO_ROOT/node_modules/circomlib" ]; then
  echo "circomlib is missing: run 'npm install --no-save circomlib' in $REPO_ROOT first." >&2
  exit 1
fi

# Compile the circuit into its constraints (r1cs) and a witness generator (wasm).
npx circom2 "$ZK_DIR/circuits/lotus_membership.circom" --r1cs --wasm --sym \
  -l "$REPO_ROOT/node_modules" -o "$BUILD"

HEZ_FILE="$BUILD/powersOfTau28_hez_final_14.ptau"
if [ ! -f "$HEZ_FILE" ] && [ -z "${LOTUS_LOCAL_PTAU:-}" ]; then
  echo "Downloading the public Hermez Powers of Tau (18 MB)…"
  for url in https://storage.googleapis.com/zkevm/ptau/powersOfTau28_hez_final_14.ptau \
             https://hermez.s3-eu-west-1.amazonaws.com/powersOfTau28_hez_final_14.ptau; do
    curl -fsSL -o "$HEZ_FILE.part" "$url" && mv "$HEZ_FILE.part" "$HEZ_FILE" && break
  done
  rm -f "$HEZ_FILE.part"
  [ -f "$HEZ_FILE" ] || echo "Download failed; falling back to a local ceremony (fine for demos only)."
fi

HEZ_B2="eeefbcf7c3803b523c94112023c7ff89558f9b8e0cf5d6cdcba3ade60f168af4a181c9c21774b94fbae6c90411995f7d854d02ebd93fb66043dbb06f17a831c1"
if [ -f "$HEZ_FILE" ]; then
  echo "$HEZ_B2  $HEZ_FILE" | b2sum -c - || { echo "Hermez ptau hash mismatch"; exit 1; }
  cp "$HEZ_FILE" "$BUILD/pot14_final.ptau"
  echo "Using the public Hermez ceremony."
fi

if [ ! -f "$BUILD/pot14_final.ptau" ]; then
  echo "Generating local Powers of Tau (2^14)…"
  $SNARKJS powersoftau new bn128 14 "$BUILD/pot14_0.ptau"
  $SNARKJS powersoftau contribute "$BUILD/pot14_0.ptau" "$BUILD/pot14_1.ptau" --name="LOTUS local" -e="$(head -c 64 /dev/urandom | base64)"
  $SNARKJS powersoftau prepare phase2 "$BUILD/pot14_1.ptau" "$BUILD/pot14_final.ptau"
  rm -f "$BUILD/pot14_0.ptau" "$BUILD/pot14_1.ptau"
fi

# The circuit-specific keys, with one more random contribution of our own.
$SNARKJS groth16 setup "$BUILD/lotus_membership.r1cs" "$BUILD/pot14_final.ptau" "$BUILD/lotus_0000.zkey"
$SNARKJS zkey contribute "$BUILD/lotus_0000.zkey" "$BUILD/lotus_final.zkey" --name="LOTUS team" -e="$(head -c 64 /dev/urandom | base64)"
rm -f "$BUILD/lotus_0000.zkey"

cp "$BUILD/lotus_membership_js/lotus_membership.wasm" "$BUILD/lotus_final.zkey" "$ARTIFACTS/"
$SNARKJS zkey export verificationkey "$ARTIFACTS/lotus_final.zkey" "$ARTIFACTS/verification_key.json"

# The patient PWA serves the prover files itself so proofs work offline. In the repository
# apps/web/public/zk is a symlink to the artifacts folder, so the files are already there; copying
# them onto themselves would fail. They are copied only when the web folder is a separate one.
if [ "$(cd "$WEB_ZK" 2>/dev/null && pwd -P)" = "$(cd "$ARTIFACTS" && pwd -P)" ]; then
  echo "Done. Artifacts: $ARTIFACTS (the web app links to them)"
else
  mkdir -p "$WEB_ZK"
  cp "$ARTIFACTS/lotus_membership.wasm" "$ARTIFACTS/lotus_final.zkey" "$ARTIFACTS/verification_key.json" "$WEB_ZK/"
  echo "Done. Artifacts: $ARTIFACTS (copied to $WEB_ZK)"
fi
