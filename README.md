# Plainpage

A calm PDF reader for people with dyslexia, made for e-ink tablets with a pen. It turns long PDFs, such as
academic articles, into well-spaced pages, without changing the author's words.

- **Conversion on the device.** Columns, split words, footnotes, citations and figures are put back in reading order.
  Files are never uploaded.
- **Reading your way.** Text size, spacing, margins, typeface and page colour. One paragraph at a time if you like.
  References and footnotes are small buttons in the text, or hidden.
- **Pen first.** Drag the pen over text to highlight it. Write in a notebook beside the article, with pen pressure.
- **Library.** Search titles, text and notes. See your progress in each article, and reset it.
- **Optional reading goals.** Small parts and a daily star, with no streak to lose.

## Android app

Download the `.apk` file from [Releases](https://github.com/g-terra/plainpage/releases) on the tablet and open it.
It needs Android 9 or newer and works offline. It uses the internet for one thing: once a day it asks GitHub for the number
of the newest version, and shows a button when there is one. Your articles and notes are never sent. "Move or back up your library" carries
articles and notes between the browser version and the app.

GitHub builds the app and tries it on a virtual tablet with every change (`android/`, `.github/workflows/`).
A tag such as `v0.2.0` publishes a signed version.

## Run it in a browser

Needs Node.js and Python 3.

    npm install
    npm start        # http://localhost:5178, this computer only
    npm run tablet   # port 5180, for other devices on the same network
    npm test

The app itself is plain HTML, CSS and JavaScript in `app/`, with no build step. `DESIGN.md` explains the choices made.

## Limits

Scanned PDFs (pictures of pages) are not supported yet. Conversion follows rules, so an unusual layout can come out
wrong: use "Compare with the original page" to check. The library lives in the browser of each device.

## Third-party parts

[PDF.js](https://github.com/mozilla/pdf.js) (Apache 2.0, `app/pdf4/`), and the typefaces Atkinson Hyperlegible, Lexend and
OpenDyslexic (licences in `app/fonts/`).
