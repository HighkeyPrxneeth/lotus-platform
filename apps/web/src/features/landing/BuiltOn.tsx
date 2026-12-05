// The landing page's closing section: the open technologies LOTUS runs on, one line each.
const technologies = [
  {
    name: "Hyperledger Fabric",
    role: "Permissioned ledger. Business rules run as chaincode on two organizations’ peers.",
  },
  {
    name: "Hyperledger FireFly",
    role: "Gateway that submits transactions and streams committed events.",
  },
  { name: "IPFS", role: "Encrypted certificates and manifests, addressed by content hash." },
  {
    name: "Zero-knowledge proofs",
    role: "Groth16 membership proofs, verified inside the chaincode.",
  },
];

export function BuiltOn() {
  return (
    <section aria-labelledby="built-title" className="mx-auto w-full max-w-6xl px-4 sm:px-6">
      <div className="grid gap-8 border-t border-border pt-12 lg:grid-cols-[1fr_2fr]">
        <div>
          <h2 id="built-title" className="text-xl font-semibold tracking-tight text-fg">
            Built on open infrastructure
          </h2>
          <p className="mt-2 text-base text-fg-muted">
            Hyperledger Fabric · FireFly · IPFS · zero-knowledge proofs. The same rules run on a
            local ledger for development.
          </p>
        </div>
        <dl className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
          {technologies.map((technology) => (
            <div key={technology.name} className="border-l border-border pl-4">
              <dt className="text-base font-medium text-fg">{technology.name}</dt>
              <dd className="mt-1 text-sm text-fg-muted">{technology.role}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
