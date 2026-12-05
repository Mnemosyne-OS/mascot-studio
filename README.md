<div align="center">

<img src="https://raw.githubusercontent.com/Mnemosyne-OS/Mnemosyne-Neural-OS/main/assets/banner-mnemosyne-os.png" width="100%" alt="Mnemosyne OS — Your memory. Your machine. Your rules." />

🌐 [**mnemosyne-os.io**](https://mnemosyne-os.io) — the product&ensp;·&ensp;[**mnemosyne-os.com**](https://mnemosyne-os.com) — for organizations&ensp;·&ensp;📖 [**docs.mnemosyne-os.io**](https://docs.mnemosyne-os.io) — the documentation

</div>

# MascotStudio

Animated mascots for your videos, drawn in code. A
[Mnemosyne OS](https://github.com/Mnemosyne-OS/Mnemosyne-Neural-OS) cartridge.

> [!WARNING]
> **MascotStudio is in beta (0.1.0).** It was built and run on the author's
> machine, on Windows, inside Mnemosyne OS 2.4.5 in development mode. If
> something looks wrong, please open an issue.

## What it does

- **17 mascots in two families.** Terminal block creatures (Krabo the crab,
  Octo-Sh, Rooty, Term-0) and round kawaii ones (Bip-01, Némo, Glitchou,
  Post-It, Cumulus, Neko-Dev, Mochi, Boo-Byte, Rexou, Kero, Merlinou, Pyro,
  Princesse Lola).
- **A small human cast** for longer scenes: Alex, Maya, Marcus, and Nova, an
  AI host.
- **8 styles:** cartoon, 2D cinema, CLI block, flat, plush, sketch, pixel, manga.
- **16 expressions and 33 props**, from a coffee cup to a laptop on fire.
- **4 colour themes** and animated entrances.
- **Lip sync.** The mouth follows a voice track. Voices come from the voice
  engines of Mnemosyne OS (Qwen3-TTS or Piper), with the browser voice as a
  fallback.
- **Export** a transparent PNG (512, 1024 or 2048 px), an SVG, or a WebM clip
  with alpha, ready for a video editor.
- **A timeline** to place several mascots and lines of dialogue in one scene.
- **Agent actions.** An agent working in Mnemosyne OS can set the mascot, its
  pose and its prop, then export the result.

## Install

In Mnemosyne OS, open the Hub, choose to add an external cartridge, and paste
this repository's address:

```
https://github.com/Mnemosyne-OS/mascot-studio
```

The app runs from the built files in `dist/`. Nothing is built on your machine.

## Build it yourself

```
npm install
npm run build
```

Tests run with `npx vitest run`. The drawing engine is in `mascot-lib/`, plain
JavaScript with no dependency.

## Licence

Code: MIT, see [LICENSE](LICENSE). The sound effects and music loops in
`mascot-lib/assets/audio/` are CC0 1.0 (public domain). Their sources are listed
file by file in [THIRD_PARTY_NOTICES.md](mascot-lib/assets/THIRD_PARTY_NOTICES.md).

## Where Mnemosyne OS lives

This cartridge runs inside **Mnemosyne OS**, the sovereign, local-first memory operating system published by XPACEGEMS LLC. Its official addresses:

- Product site: <https://mnemosyne-os.io>
- Organizations: <https://mnemosyne-os.com>
- Documentation: <https://docs.mnemosyne-os.io>
- Host source: <https://github.com/Mnemosyne-OS/Mnemosyne-Neural-OS>
- Packages: the npm scope `@mnemosyne_os`

---

<sub>**[Mnemosyne OS](https://mnemosyne-os.io)** — the sovereign, local-first memory OS this cartridge runs in.
Get it at [mnemosyne-os.io/download](https://mnemosyne-os.io/download), install cartridges from the built-in MnemoHub store, or [build your own](https://mnemosyne-os.io/dev).</sub>
