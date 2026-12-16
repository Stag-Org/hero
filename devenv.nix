{ pkgs, lib, ... }:
let
  # pnpm as pinned in package.json's "packageManager", from pnpm's GitHub release. nixpkgs' pnpm is
  # older, and the release binary pnpm would switch itself to doesn't run under nix on Linux, so devenv
  # installs the pinned one. When "packageManager" changes, change the version and the four hashes
  # (the sha256 digests GitHub lists for each release asset, in SRI form).
  pnpmVersion = "12.29.0";
  pnpmAssets = {
    aarch64-darwin = {
      name = "darwin-arm64";
      hash = "sha256-Rxi7KQisIc6rFqvE2dB12e9MSZiYLpWzNIRvk4Y4GlI=";
    };
    x86_64-darwin = {
      name = "darwin-x64";
      hash = "sha256-Qyx8o7S0eJoXbdV2DYgdRdyH+tFGTu08g4viZUyV3Lk=";
    };
    aarch64-linux = {
      name = "linux-arm64";
      hash = "sha256-Ytoa+aHyMjPJhxtVAc/FujgNmF+eWEAYhxMU1zWXgOI=";
    };
    x86_64-linux = {
      name = "linux-x64";
      hash = "sha256-pTtTb1NNEA0bHX50CUlZEL1SsgFKcxVq4d1GPbi2Hq8=";
    };
  };
  pnpmAsset = pnpmAssets.${pkgs.stdenv.hostPlatform.system};
  pnpm = pkgs.stdenv.mkDerivation {
    pname = "pnpm";
    version = pnpmVersion;
    src = pkgs.fetchurl {
      url = "https://github.com/pnpm/pnpm/releases/download/v${pnpmVersion}/pnpm-${pnpmAsset.name}.tar.gz";
      inherit (pnpmAsset) hash;
    };
    sourceRoot = ".";
    # the Linux binary expects a system loader and libgcc; point it at nix's
    nativeBuildInputs = lib.optionals pkgs.stdenv.isLinux [ pkgs.autoPatchelfHook ];
    buildInputs = lib.optionals pkgs.stdenv.isLinux [ pkgs.stdenv.cc.cc.lib ];
    dontStrip = true;
    installPhase = ''
      mkdir -p $out/lib/pnpm $out/bin
      cp -r pnpm dist $out/lib/pnpm/
      ln -s $out/lib/pnpm/pnpm $out/bin/pnpm
    '';
  };
in
{
  packages = [
    # node-gyp (better-sqlite3, pcap) needs Python; DoubleAgent's pcap module needs libpcap
    pkgs.python3
    pkgs.libpcap
  ];

  # Node 26, as CI and .nvmrc
  languages.javascript = {
    enable = true;
    package = pkgs.nodejs_26;
    pnpm = {
      enable = true;
      package = pnpm;
      install.enable = true;
    };
  };

  # Go 1.27, which agent/mitm-socket/go/go.mod requires (uTLS needs it), to rebuild the MITM socket
  languages.go = {
    enable = true;
    package = pkgs.go_1_27;
  };
}
