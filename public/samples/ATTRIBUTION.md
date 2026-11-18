# Sample attributions

All files under `public/samples/` are bundled with the app and loaded
offline via `fetch` from the Tauri bundle. No CDN or streaming URLs are
used at runtime.

## Piano — `samples/piano/` (17 files, ~964 KB)

- Source: Salamander Grand Piano V2 (Yamaha C5), via
  <https://github.com/Tonejs/audio/tree/master/salamander>
- Author: Alexander Holm
- License: CC-BY 3.0 (<http://creativecommons.org/licenses/by/3.0/>)
- Files vendored as-is (MP3, no conversion), every minor third C3–C7:
  `C3.mp3`, `Ds3.mp3`, `Fs3.mp3`, `A3.mp3`, `C4.mp3`, `Ds4.mp3`,
  `Fs4.mp3`, `A4.mp3`, `C5.mp3`, `Ds5.mp3`, `Fs5.mp3`, `A5.mp3`,
  `C6.mp3`, `Ds6.mp3`, `Fs6.mp3`, `A6.mp3`, `C7.mp3`
- Upstream URLs (one per file):
  `https://raw.githubusercontent.com/Tonejs/audio/master/salamander/<name>.mp3`

## Bass — `samples/bass/` (11 files, ~481 KB)

- Source: VSCO-2-CE (VS Chamber Orchestra: Community Edition), solo
  contrabass pizzicato, via
  <https://github.com/sgossner/VSCO-2-CE/tree/master/Strings/Solo%20Contrabass/Pizz>
- Recorded by Sam Gossner & Simon Dalzell; sample cutting by
  Elan Hickler / Soundemote
- License: CC0 1.0 Universal
- Source files (WAV, `v1_rr1` single velocity layer), converted to mono
  128 kbps MP3 with
  `ffmpeg -i <in>.wav -ac 1 -codec:a libmp3lame -b:a 128k <out>.mp3`:

| MP3 (concert pitch) | Source WAV                    | Concert MIDI |
| ------------------- | ----------------------------- | ------------ |
| `E1.mp3`            | `BKCtbss_Pizz_E0_v1_rr1.wav`  | 28           |
| `Fs1.mp3`           | `BKCtbss_Pizz_F#0_v1_rr1.wav` | 30           |
| `G1.mp3`            | `BKCtbss_Pizz_G0_v1_rr1.wav`  | 31           |
| `As1.mp3`           | `BKCtbss_Pizz_A#0_v1_rr1.wav` | 34           |
| `C2.mp3`            | `BKCtbss_Pizz_C1_v1_rr1.wav`  | 36           |
| `D2.mp3`            | `BKCtbss_Pizz_D1_v1_rr1.wav`  | 38           |
| `E2.mp3`            | `BKCtbss_Pizz_E1_v1_rr1.wav`  | 40           |
| `Fs2.mp3`           | `BKCtbss_Pizz_F#1_v1_rr1.wav` | 42           |
| `Gs2.mp3`           | `BKCtbss_Pizz_G#1_v1_rr1.wav` | 44           |
| `A2.mp3`            | `BKCtbss_Pizz_A1_v1_rr1.wav`  | 45           |
| `Cs3.mp3`           | `BKCtbss_Pizz_C#2_v1_rr1.wav` | 49           |

- Upstream base:
  `https://raw.githubusercontent.com/sgossner/VSCO-2-CE/master/Strings/Solo%20Contrabass/Pizz/`
  (`#` URL-encoded as `%23`)

## Trumpet — `samples/trumpet/` (5 files, ~503 KB)

- Source: VSCO-2-CE, Bb trumpet sustain with vibrato, via
  <https://github.com/sgossner/VSCO-2-CE/tree/master/Brass/Trumpet/susvib>
- Recorded by Sam Gossner & Simon Dalzell; sample cutting by
  Elan Hickler / Soundemote
- License: CC0 1.0 Universal
- Source files (WAV, `v1_rr1` single velocity layer), converted to mono
  128 kbps MP3 with the same `ffmpeg` invocation as bass:

| MP3 (concert pitch) | Source WAV                            | Concert MIDI |
| ------------------- | ------------------------------------- | ------------ |
| `G4.mp3`            | `Sum_SHTrumpet_susvib_G3_v1_rr1.wav`  | 67           |
| `As4.mp3`           | `Sum_SHTrumpet_susvib_A#3_v1_rr1.wav` | 70           |
| `D5.mp3`            | `Sum_SHTrumpet_susvib_D4_v1_rr1.wav`  | 74           |
| `F5.mp3`            | `Sum_SHTrumpet_susvib_F4_v1_rr1.wav`  | 77           |
| `A5.mp3`            | `Sum_SHTrumpet_susvib_A4_v1_rr1.wav`  | 81           |

- Upstream base:
  `https://raw.githubusercontent.com/sgossner/VSCO-2-CE/master/Brass/Trumpet/susvib/`
  (`#` URL-encoded as `%23`)

## Bundle budget

Total across the three folders is ~1.9 MB, under the 20 MB budget.
