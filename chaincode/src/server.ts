/**
 * Chaincode-as-a-service entry point: the chaincode runs as its own server and the peers dial it
 * over gRPC, using the address in the installed package's connection.json. CHAINCODE_ID must
 * equal that package's ID.
 */
import { Shim, type ChaincodeServerOpts } from "fabric-shim";
import { JSONSerializer } from "fabric-contract-api";
import ChaincodeFromContract from "fabric-shim/lib/contract-spi/chaincodefromcontract.js";
import { contracts } from "./contract.ts";

const chaincodeId = process.env.CHAINCODE_ID;
const address = process.env.CHAINCODE_SERVER_ADDRESS ?? "0.0.0.0:9999";
if (!chaincodeId) {
  console.error("CHAINCODE_ID is required (the package ID printed by `npm run network:up`).");
  process.exit(1);
}

const serializers = {
  transaction: "jsonSerializer",
  serializers: { jsonSerializer: JSONSerializer },
};
const chaincode = new ChaincodeFromContract(contracts, serializers, {}, "lotus", "1.0");
// TLS between peer and chaincode is off: both run on the private compose network only.
await Shim.server(chaincode, { ccid: chaincodeId, address } as ChaincodeServerOpts).start();
console.log(`LOTUS chaincode ${chaincodeId} listening on ${address}`);

// Exit cleanly when the container is stopped.
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => process.exit(0));
