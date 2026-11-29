# Credits

## Game art

All characters, scenery, items and the app icon are drawn in code in `js/game.js`. There are no third-party images.

## Font

**Baloo Bhaijaan 2**, by the Baloo 2 Project Authors (Ek Type), licensed under the SIL Open Font License 1.1.
The files come from the `@fontsource/baloo-bhaijaan-2` package, version 5.3.0. The licence is in `assets/fonts/OFL.txt`.

## Sound

**ZzFX – Zuper Zmall Zound Zynth**, by Frank Force, MIT License. Source: https://github.com/KilledByAPixel/ZzFX
The file is from the `zzfx` package, version 1.4.0. The licence is in `js/vendor/zzfx.LICENSE.txt`.
The sound effects are generated at load time from ZzFX parameters. The music is a small Hijaz-scale melody with a maqsum darbuka beat, synthesised in `js/game.js`.

## Online play

**PeerJS**, by Michelle Bu, Eric Zhang and the PeerJS contributors, MIT License. Source: https://github.com/peers/peerjs
The file is `js/vendor/peerjs.min.js`, taken from the Abood games starter kit; the licence is in `js/vendor/peerjs.LICENSE.txt`. It is loaded only when a player opens *Race a friend*.
The public PeerJS server (`0.peerjs.com`) introduces the phones to each other, Google's public STUN server tells each phone its own internet address, and PeerJS's TURN servers relay the game on networks that block a direct connection. There is no server of this game's own and no account.
