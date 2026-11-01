# LOTUS demo

A ten-minute walk through the system, from a prescription to an anonymous response to a recall.

## Start it

```bash
npm install
npm run demo              # local ledger, no Docker
npm run demo -- --fabric  # the same story on Fabric, FireFly, IPFS and chaincode proofs
```

The Fabric run needs Docker and takes about three minutes to seed. Every run starts from an empty
ledger and seeds it through the API: organizations in four regions, staff accounts, lots moved
through custody, patient fills, a Class I recall with anonymous responses, and one prescription
waiting for you.

When it finishes, it prints the staff accounts, the shared password and a private prescription
link. Keep that terminal open. Use a normal window for the patient and a private window for staff,
because staff sessions and the patient vault are separate.

## Walkthrough

### 1. The patient receives a prescription

Open the printed link. It goes to `/patient/medicines` with the permit in the URL fragment, which
browsers never send to a server.

1. Skip the introduction, or read it. It explains the three privacy promises.
2. Create a vault with a passphrase of at least 12 characters.
3. The prescription appears under **Prescriptions**, and the link's secret leaves the address bar.

**Point to make:** no account was created. LOTUS does not know who this person is.

### 2. The pharmacy dispenses

1. In the **Code** tab, press **Show my code**. Choose **Can't scan? Show as text** and copy it.
2. In the staff window, sign in as `northside@lotus.test` and open **Dispensing counter**.
3. Paste the code, choose lot **TB23K119**, enter a quantity of 30 or less, then press **Dispense**.
4. The patient's screen confirms the fill. On the pharmacy screen press **Copy receipt code**. In
   the patient app press **Go to Medicines**, paste the code and press **Use code**. The app verifies
   the pharmacy's signature.

**Point to make:** the receipt shows the commitment and Merkle root the ledger stored. Neither names
a person.

### 3. The regulator recalls the lot

1. Sign in as `authority@lotus.test` and open **Recalls**.
2. Press **Issue a recall**, pick lot **TB23K119**, choose a class, write the reason and
   instructions, then press **Review recall** and **Issue recall**.

**Point to make:** the regulator has no list of affected patients, and doesn't need one.

### 4. The patient finds out privately

Go back to the patient window and press **Check now** on **Home**, or wait up to 30 seconds. The
home screen turns to an action alert.

**Point to make:** the device downloaded the public feed and matched it locally. Nothing was sent,
so nobody can tell which patients matched.

### 5. The patient responds anonymously

1. Open **Alerts**, choose what you did and press **Send anonymously**.
2. The device generates a Groth16 proof, which takes a few seconds.
3. As the authority, open the recall: the response count went up.

**Point to make:** the proof shows that someone who received this lot responded, not who. The
chaincode verifies it and stores a nullifier, so the same patient can't respond twice. That rule is
enforced by the ledger, not by the screen.

### 6. Show the safety picture

- **Regional view:** dispense counts by region, with cells under five suppressed.
- **Safety investigations:** encrypted side-effect reports, readable only by the authority.
- **Audit journal:** sign in as `reviewer@lotus.test` to see every operation with its Fabric
  transaction id.
- **Settings → Language:** the patient app also runs in Hindi, Kannada and Telugu.
- **`/verify`:** anyone can check a pack's lot and recall status, with no sign-in.

### 7. If there's time: recovery

In the patient app, open **Settings → Guardians**, create three shares, then download a backup. A
new browser can restore the vault with any two shares and the backup. One share alone reveals
nothing.

## Stopping

Press Ctrl+C. `npm run network:down` stops Fabric and keeps its data, and `npm run network:reset`
removes it.

## If something goes wrong

| Symptom                       | Fix                                                                        |
| ----------------------------- | -------------------------------------------------------------------------- |
| `Port 8787 is already in use` | Stop the other process, or run `PORT=8790 npm run demo`                    |
| `Docker is not reachable`     | Start Docker, or use the local ledger                                      |
| The patient sees no alert     | Press **Check now**, and check that lot **TB23K119** was the one dispensed |
| The code expired              | Codes hide after 3 minutes. Press **New code**                             |
| Camera unavailable            | Paste the code instead. Scanning needs HTTPS or localhost                  |
