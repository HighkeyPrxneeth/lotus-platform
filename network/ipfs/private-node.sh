#!/bin/sh
# Runs inside the Kubo container (Kubo is the reference IPFS daemon) before every daemon start.
# Encrypted LOTUS documents must never be announced to, or fetched from, the public IPFS network,
# so all discovery and routing is off.
set -eu
ipfs config --json Bootstrap '[]'
ipfs config --json Addresses.Swarm '[]'
ipfs config --json Addresses.Announce '[]'
ipfs config --json Discovery.MDNS.Enabled false
ipfs config --json AutoConf.Enabled false
ipfs config --json DNS.Resolvers '{}'
ipfs config --json Routing.DelegatedRouters '[]'
ipfs config --json Ipns.DelegatedPublishers '[]'
ipfs config Routing.Type none
