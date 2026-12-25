# Input recorder

Tools to compare the input events a page receives from Hero with the ones it receives from a person
(issue #53).

- `recorder.html`: a page with four tasks (eight clicks on targets at fixed places, a double click,
  typing a sentence, scrolling the page and clicking a button at the bottom). It logs every pointer,
  mouse, wheel, keyboard and input event with all its fields, timestamps and coalesced events.
- `analyze.ts`: turns recordings into features (event cadence, movement shape, click and key timing,
  wheel deltas, coordinates) and prints a Markdown table with one column per recording.
- `end-to-end/test/inputRecording.test.ts`: makes Hero do the same tasks, once as Windows and once
  as macOS, and saves the recordings. It only runs when `HERO_INPUT_RECORDING_DIR` is set.

## Recording a person

1. Open `recorder.html` in Google Chrome (double-click the file, or drag it into a Chrome window).
   Use a normal window, not a maximised one, at its usual zoom.
2. Choose mouse or trackpad at the top, then do the four tasks at your usual speed. Use the wheel or
   the trackpad to scroll, not the scroll bar.
3. Press **Download recording**. The file is named after the operating system and the device.

One recording per operating system and device is enough to start: Windows with a mouse, macOS with a
trackpad and macOS with a mouse. A recording holds only the events on this page and the window and
screen sizes: no text other than the test sentence, and nothing about other pages.

## Recording Hero and comparing

From `build/` after `pnpm run tsc`:

```bash
HERO_INPUT_RECORDING_DIR=/tmp/recordings pnpm exec vitest run end-to-end/test/inputRecording.test.js
node plugins/default-human-emulator/recorder/analyze.js /tmp/recordings/*.json people/*.json
```
