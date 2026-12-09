<div align="center">

<img src="https://raw.githubusercontent.com/Mnemosyne-OS/Mnemosyne-Neural-OS/main/assets/banner-mnemosyne-os.png" width="100%" alt="Mnemosyne OS — Your memory. Your machine. Your rules." />

🌐 [**mnemosyne-os.io**](https://mnemosyne-os.io) — the product&ensp;·&ensp;[**mnemosyne-os.com**](https://mnemosyne-os.com) — for organizations&ensp;·&ensp;📖 [**docs.mnemosyne-os.io**](https://docs.mnemosyne-os.io) — the documentation

</div>

# MascotStudio

An animation studio for your characters, and the short videos they star in. A
[Mnemosyne OS](https://github.com/Mnemosyne-OS/Mnemosyne-Neural-OS) cartridge.

**Try it in your browser:** [MascotStudio on Hugging Face](https://huggingface.co/spaces/Mnemosyne-OS/mascot-studio).
There, the characters speak with Piper in English, French, Spanish and
Portuguese; the other voices need the app.

> [!WARNING]
> **MascotStudio is in beta (0.3.0).** It was built and tested on Windows, in a
> Chromium browser outside Mnemosyne OS: voices need the app and were not tested
> there yet. If something looks wrong, please open an issue.

![The deck: fur Chubis, kawaii, terminal and human mascots](docs/screenshots/01-deck.png)

![A Chubi's sheet with two lights placed around it](docs/screenshots/02-sheet-lights.png)

![The montage: a stage, palettes and a multi-track timeline](docs/screenshots/03-montage.png)

![The mixer: voices, effects and music levels](docs/screenshots/04-mixer.png)

## What it does

- **A deck of characters.** The Chubis, fur creatures, come first (Chubi, One,
  Chuba), then the vector mascots: kawaii, terminal blocks and a small human
  cast. Filter by family or style, in three thumbnail sizes, and fold away the
  families you do not use.
- **Make your own Chubi.** The "+" card adds one with a random shape and colour.
  Its sheet then sets the render (fur, cartoon, clay, hologram, sketch, pixel),
  the shape, the colour, and up to three lights placed around it, in front or
  behind, each with its colour and strength. A character is deleted only after
  you confirm.
- **A dashboard per character.** Its look (eyes, mouth, ears, accessory,
  costume), its voice, the key expressions and animation scenarios you star, and
  its stock lines.
- **Voices.** Each character speaks with a voice engine of Mnemosyne OS
  (Qwen3-TTS, Chatterbox or Piper), a cloned voice from your library, or a voice
  you describe in words.
- **Languages.** The interface is in English, French and Spanish, and follows
  the language of Mnemosyne OS (other languages show it in English). A character
  speaks in 8 languages: English, French, Spanish, German, Portuguese, Italian,
  Chinese and Japanese.
- **Montage.** A multi-track timeline in 16:9, 9:16 or 1:1: a track per
  character, a line of dialogue per beat in a speech bubble, sound effects
  picked from a list (each one can be heard first) and music, over a decor or a
  video you import. A mixer sets the level of the voices, the effects and the
  music. A fur character can play a one-shot move (a jump, a spin…) and have
  its own lights in a clip. The voices are generated in one go.
  Keep as many montages as you like. Deleting one, after you confirm, also
  clears the voices only it used.
- **Export** the montage as an MP4 video, or a WebM one that keeps a transparent
  background, recorded in real time.
- **Agent actions.** An agent working in Mnemosyne OS (in your IDE, for
  example) can read the deck, create and dress characters, give them lines and a
  voice, open a ready-made scenario and generate its voices.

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

The tests are the `*.test.ts(x)` files next to the code. The vector drawing
engine is in `mascot-lib/`, plain JavaScript with no dependency. The fur
creatures are drawn by `fur/stage.html` with three.js.

## Licence

Code: MIT, see [LICENSE](LICENSE). Third-party parts (three.js, the CC0 sounds)
are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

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
