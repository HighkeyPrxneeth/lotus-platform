// fabric-shim hosts Contract classes through this module but ships no typings for it.
declare module "fabric-shim/lib/contract-spi/chaincodefromcontract.js" {
  import type { ChaincodeInterface } from "fabric-shim";

  export default class ChaincodeFromContract implements ChaincodeInterface {
    constructor(
      contracts: unknown[],
      serializers: { transaction: string; serializers: Record<string, unknown> },
      metadata: Record<string, unknown>,
      title: string,
      version: string,
    );
    Init: ChaincodeInterface["Init"];
    Invoke: ChaincodeInterface["Invoke"];
  }
}
