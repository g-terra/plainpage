# Plainpage

A calm reader for articles and books, for people with dyslexia, made for e-ink tablets with a pen. It turns long texts, such as
academic articles, into well-spaced pages, without changing the author's words.

- **Conversion on the device.** Columns, split words, footnotes, citations and figures are put back in reading order.
  Files are never uploaded.
- **Reading your way.** Text size, spacing, margins, typeface and page colour. Four colour schemes for the app, or black and white. One paragraph at a time if you like.
  References and footnotes are small buttons in the text, or hidden.
- **Pen first.** Drag the pen over text to highlight it, or draw a loop around it. Write in a notebook beside the article, with pen pressure.
- **The original page too.** Read a PDF as it was printed, with the same highlights, notes, pen, search and notebook.
- **Five kinds of files.** PDF, EPUB, Word (.docx), plain text and Markdown. All of them get the same pages, marks, notes, search and progress.
- **Library.** Add one file, several, or a whole folder. Search titles, text and notes. A removed article can be brought back for 7 days.
- **Activity.** Your reading time this week or in 4 weeks, your progress in each article, and a history you can clear. It stays on the device.
- **Optional weekly goal.** A few minutes a day, on the days you choose. Each such day gives a stamp, and stamps unlock bookmarks.

## Android app

Download the `.apk` file from [Releases](https://github.com/g-terra/plainpage/releases) on the tablet and open it.
It needs Android 9 or newer and works offline. It uses the internet for one thing: once a day it asks GitHub for the number
of the newest version, and Settings says so when there is one. Your articles and notes are never sent. "Back up or restore" in Settings carries
articles and notes between the browser version and the app.

GitHub builds the app and tries it on a virtual tablet with every change (`android/`, `.github/workflows/`).
A tag such as `v0.2.0` publishes a signed version. A tag such as `v0.4.2-test1` publishes a test version, which
installed apps are not told about.

## Run it in a browser

Needs Node.js and Python 3.

    npm install
    npm start        # http://localhost:5178, this computer only
    npm run tablet   # port 5180, for other devices on the same network
    npm test

The app itself is plain HTML, CSS and JavaScript in `app/`, with no build step. `DESIGN.md` explains the choices made.

## Limits

Scanned PDFs (pictures of pages) are not supported yet, and neither are books protected by a shop or older Word files (.doc). Conversion follows rules, so an unusual layout can come out
wrong: choose "Both" or "Original PDF" in the menu to check. The library lives in the browser of each device.

## Third-party parts

[PDF.js](https://github.com/mozilla/pdf.js) (Apache 2.0, `app/pdf4/`), and the typefaces Rubik, Atkinson Hyperlegible, Lexend and
OpenDyslexic (licences in `app/fonts/`).
[ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT) and the layout model
[PP-DocLayout-S](https://huggingface.co/PaddlePaddle/PP-DocLayout-S) (Apache 2.0), both in `app/layout/`. The line model there was trained for Plainpage; its sources are in `app/layout/NOTICE.txt`.
