import { describe, expect, it } from "vitest";
import type { NetworkInterfaceInfo } from "node:os";
import { lanAddresses } from "../src/lan.js";

const v4 = (address: string): NetworkInterfaceInfo =>
  ({
    address,
    family: "IPv4",
    internal: false,
    netmask: "255.255.255.0",
    mac: "",
    cidr: null,
  }) as NetworkInterfaceInfo;

describe("network addresses for phones", () => {
  it("puts the home Wi-Fi first and leaves out VPN adapters", () => {
    expect(
      lanAddresses({
        "Radmin VPN": [v4("26.234.64.11")],
        "vEthernet (WSL)": [v4("172.20.48.1")],
        "Wi-Fi": [v4("192.168.100.104")],
        Loopback: [{ ...v4("127.0.0.1"), internal: true }],
      }),
    ).toEqual(["192.168.100.104"]);
  });

  it("ranks private ranges ahead of others when adapter names are plain", () => {
    expect(lanAddresses({ eth1: [v4("26.1.2.3")], eth0: [v4("10.0.0.5")] })).toEqual(["10.0.0.5"]);
  });

  it("still offers something when only a VPN address exists", () => {
    expect(lanAddresses({ "Radmin VPN": [v4("26.234.64.11")] })).toEqual(["26.234.64.11"]);
  });
});
