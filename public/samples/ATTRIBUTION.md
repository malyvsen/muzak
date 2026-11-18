# Sample attributions

All files under `public/samples/` ship with the app and load offline from
the Tauri bundle. No CDN or streaming URLs are used at runtime. The exact
file lists live in `SAMPLE_MAPS` (`src/audio/samples.ts`); coverage and the
20 MB budget are enforced by `src/audio/samples.test.ts`.

## Piano — `samples/piano/`

- Source: Salamander Grand Piano V2 (Yamaha C5), via
  <https://github.com/Tonejs/audio/tree/master/salamander>
- Author: Alexander Holm
- License: CC-BY 3.0 (<http://creativecommons.org/licenses/by/3.0/>)
- Vendored as-is (MP3, no conversion), every minor third C3–C7
- Upstream URL pattern:
  `https://raw.githubusercontent.com/Tonejs/audio/master/salamander/<name>.mp3`

## Bass — `samples/bass/`

- Source: VSCO-2-CE (VS Chamber Orchestra: Community Edition), solo
  contrabass pizzicato, via
  <https://github.com/sgossner/VSCO-2-CE/tree/master/Strings/Solo%20Contrabass/Pizz>
- Recorded by Sam Gossner & Simon Dalzell; sample cutting by
  Elan Hickler / Soundemote
- License: CC0 1.0 Universal
- Source WAVs (`v1_rr1` single velocity layer), converted to mono
  128 kbps MP3 with
  `ffmpeg -i <in>.wav -ac 1 -codec:a libmp3lame -b:a 128k <out>.mp3`:

| MP3       | Source WAV                    |
| --------- | ----------------------------- |
| `E1.mp3`  | `BKCtbss_Pizz_E0_v1_rr1.wav`  |
| `Fs1.mp3` | `BKCtbss_Pizz_F#0_v1_rr1.wav` |
| `G1.mp3`  | `BKCtbss_Pizz_G0_v1_rr1.wav`  |
| `As1.mp3` | `BKCtbss_Pizz_A#0_v1_rr1.wav` |
| `C2.mp3`  | `BKCtbss_Pizz_C1_v1_rr1.wav`  |
| `D2.mp3`  | `BKCtbss_Pizz_D1_v1_rr1.wav`  |
| `E2.mp3`  | `BKCtbss_Pizz_E1_v1_rr1.wav`  |
| `Fs2.mp3` | `BKCtbss_Pizz_F#1_v1_rr1.wav` |
| `Gs2.mp3` | `BKCtbss_Pizz_G#1_v1_rr1.wav` |
| `A2.mp3`  | `BKCtbss_Pizz_A1_v1_rr1.wav`  |
| `Cs3.mp3` | `BKCtbss_Pizz_C#2_v1_rr1.wav` |

- Upstream base:
  `https://raw.githubusercontent.com/sgossner/VSCO-2-CE/master/Strings/Solo%20Contrabass/Pizz/`
  (`#` URL-encoded as `%23`)

## Cello — `samples/cello/`

- Source: VSCO-2-CE (VS Chamber Orchestra: Community Edition), cello
  section pizzicato, via
  <https://github.com/sgossner/VSCO-2-CE/tree/master/Strings/Cello%20Section/pizzT>
- Recorded by Sam Gossner & Simon Dalzell; sample cutting by
  Elan Hickler / Soundemote
- License: CC0 1.0 Universal
- Source WAVs (`v1` single velocity layer, `RR1` first round robin),
  converted to mono 128 kbps MP3 with the same `ffmpeg` invocation as
  bass. MP3 names follow concert pitch (one octave above the upstream
  labels, exactly like the bass map):

| MP3      | Source WAV            |
| -------- | --------------------- |
| `C2.mp3` | `pizzT_C1_v1_RR1.wav` |
| `E2.mp3` | `pizzT_E1_v1_RR1.wav` |
| `G2.mp3` | `pizzT_G1_v1_RR1.wav` |
| `B2.mp3` | `pizzT_B1_v1_RR1.wav` |
| `D3.mp3` | `pizzT_D2_v1_RR1.wav` |
| `F3.mp3` | `pizzT_F2_v1_RR1.wav` |
| `A3.mp3` | `pizzT_A2_v1_RR1.wav` |
| `C4.mp3` | `pizzT_C3_v1_RR1.wav` |

- Upstream base:
  `https://raw.githubusercontent.com/sgossner/VSCO-2-CE/master/Strings/Cello%20Section/pizzT/`

## Trumpet — `samples/trumpet/`

- Source: VSCO-2-CE, Bb trumpet sustain with vibrato, via
  <https://github.com/sgossner/VSCO-2-CE/tree/master/Brass/Trumpet/susvib>
- Recorded by Sam Gossner & Simon Dalzell; sample cutting by
  Elan Hickler / Soundemote
- License: CC0 1.0 Universal
- Source WAVs (`v2_rr1` velocity layer), converted to mono
  128 kbps MP3 with the same `ffmpeg` invocation as bass:

| MP3       | Source WAV                            |
| --------- | ------------------------------------- |
| `G4.mp3`  | `Sum_SHTrumpet_susvib_G3_v2_rr1.wav`  |
| `As4.mp3` | `Sum_SHTrumpet_susvib_A#3_v2_rr1.wav` |
| `D5.mp3`  | `Sum_SHTrumpet_susvib_D4_v2_rr1.wav`  |
| `F5.mp3`  | `Sum_SHTrumpet_susvib_F4_v2_rr1.wav`  |
| `A5.mp3`  | `Sum_SHTrumpet_susvib_A4_v2_rr1.wav`  |

- Upstream base:
  `https://raw.githubusercontent.com/sgossner/VSCO-2-CE/master/Brass/Trumpet/susvib/`
  (`#` URL-encoded as `%23`)

## Violin — `samples/violin/`

- Source: VSCO-2-CE, solo violin arco with vibrato (forte `f` layer), via
  <https://github.com/sgossner/VSCO-2-CE/tree/master/Strings/Solo%20Violin/Arco%20Vib>
- Recorded by Sam Gossner & Simon Dalzell; sample cutting by
  Elan Hickler / Soundemote
- License: CC0 1.0 Universal
- Source WAVs (forte `f` velocity layer), converted to mono
  128 kbps MP3 with the same `ffmpeg` invocation as bass:

| MP3      | Source WAV               |
| -------- | ------------------------ |
| `C5.mp3` | `LLVln_ArcoVib_C5_f.wav` |
| `E5.mp3` | `LLVln_ArcoVib_E5_f.wav` |
| `G5.mp3` | `LLVln_ArcoVib_G5_f.wav` |
| `A5.mp3` | `LLVln_ArcoVib_A5_f.wav` |
| `C6.mp3` | `LLVln_ArcoVib_C6_f.wav` |

- Upstream base:
  `https://raw.githubusercontent.com/sgossner/VSCO-2-CE/master/Strings/Solo%20Violin/Arco%20Vib/`
