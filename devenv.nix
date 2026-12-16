{ pkgs, ... }:
{
  packages = [
    # node-gyp (better-sqlite3, pcap) needs Python; DoubleAgent's pcap module needs libpcap
    pkgs.python3
    pkgs.libpcap
  ];

  # Major versions only, as everywhere in the repository: nixpkgs supplies the newest release of each
  # that it has. Node 26 as in CI and .nvmrc.
  languages.javascript = {
    enable = true;
    package = pkgs.nodejs_26;
    # pnpm 12, as "devEngines" in package.json requires
    pnpm = {
      enable = true;
      package = pkgs.pnpm_12;
      install.enable = true;
    };
  };

  # Go 1.27, which agent/mitm-socket/go/go.mod requires (uTLS needs it), to rebuild the MITM socket
  languages.go = {
    enable = true;
    package = pkgs.go_1_27;
  };
}
