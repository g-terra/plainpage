# Plainpage: design

**Purpose.** Let a person with dyslexia read long academic PDFs on a Boox colour e-ink tablet
(assumed: Note Air6 C, 10.3", Android 16, pen), and check the same thing on a computer.

**Would fail if:** it silently loses or reorders text, or the screen is full of controls.

## Approaches considered
| | Good | Bad |
|---|---|---|
| **Web app (chosen for the mock)** | Same code on computer and tablet; nothing to install; fast to change | Pen feel limited to what the browser gives |
| Native Android app | Best pen and e-ink refresh control | Can't be checked on the computer; slow to change |
| Convert to EPUB and use the Boox reader | Least work | No control over reading, highlighting or checking against the original |

The same web app is also packed into an Android app (`android/`): one window, files only through Android's own picker or
"Open with". The page inside is blocked from the internet. Only the Android part goes online, to ask GitHub for the newest
version number, at most once a day or when the reader taps "Check for updates". Downloading is left to the browser.

## Conversion rules
1. Read text with its position, size and font. Everything runs on the device; no upload.
2. Work out columns and reading order.
3. Remove running headers, footers and page numbers.
4. Rejoin lines into paragraphs and mend words split by hyphens.
5. Find headings and split the article into sections.
6. Keep figures, tables and displayed equations as pictures cut from the original page: never guess at them.
7. Fold in-text citations to a small marker; tap to see the reference. They can be shown as printed or hidden, except where
   the sentence needs them ("as shown in [12]").
8. Every paragraph remembers where it came from, so "Original" can always show the source.

9. Footnotes open from a small button where the text points to them (or: a box under the paragraph, or hidden). Footnotes
   that nothing points to are kept in a section before the references. Footnotes never count as reading. Figures follow their first mention.
10. Raised numbers are folded as citations when they match the reference list (never powers or footnotes).
11. `p < 0.001`, number ranges and hyphenated words never break across lines. Italics show as bold (can be turned off).
12. If the PDF links its raised citations, linked numbers are references and unlinked ones are footnotes.
13. Affiliations sit under the authors. Web addresses stored letter by letter are rejoined. All-bold paragraphs show in normal weight.
14. Figures are cropped to the real picture, which may be wider than the text. Text drawn as shapes cannot be read.
15. A caption needs a sign that it is one: a full stop or colon after the number, a bold label, or small print. "Table 2 shows"
    in the middle of a paragraph is not a caption. A figure or table is as wide as both columns when its caption, its lines or its
    rows say so. A figure alone on a page is joined with its caption on the next page.
16. A page whose text mostly runs up or down holds a table printed sideways. It is read turned, and its picture is shown turned.
17. Text and pictures that the author cropped away (outside a form's edge or a clipping path) are not on the page, so they are not read.
18. Lists of references may set in the first line or the later ones, and may go on after a publisher's note.
19. References are found without a heading when `[1] [2] ...` counts up, and when entries are numbered "1 Name" without a full stop.
    "(12, 13)" is a citation only when nearly all such brackets name references, in order. `[1-40]` can be part of a name.
20. Notes set in the margin of the first pages are footnotes, not part of the sentences beside them.
21. An article where few pages look two-column is read as one column.
22. The top of page one is read by itself (`front.js`): title and subtitle, names, each address, then dates and other notes of the
    publisher. Names and addresses may stand in a narrow column beside the abstract, or in small print at the foot of the page.
23. The list of references is found first (`refs.js`), also when it is set in up to five columns or fills the foot of a page
    under the text.
24. Two columns are cut into bands only at a drawn line, or where the size of the text (not of a heading) changes on both sides.
25. A heading may run over two or three lines. More lines than that in bold are a paragraph.
26. Numbers of lines in the margin of a manuscript are removed. A big first letter goes back to its word.
27. The notes in small print under a table belong to its picture. A figure whose caption stands on the next page keeps it.
28. Where a journal prints captions over or under its tables is learned from the pages of the article.
29. Pages with thousands of small drawn pieces are thinned first, so a chart of very many dots cannot stop the conversion.
30. The first page is read by the white around its blocks. Where narrow text beside the abstract opens in mid-sentence, the left column under the abstract comes before it.
31. A table in a drawn frame over its caption is taken by its frame, also the part that stands on the page before.
32. A small fraction inside a sentence stays there: raised part, bar, lowered part.
33. Rules of equal width, with only cells between them, hold one table. It is taken from the first rule to the last.
34. A mark of the model that cuts through the lines of the other column stops at the gap between the columns.
35. A box "Highlights" or "Key points" inside a sentence waits for the next heading.
36. Large words left of the title ("OPEN", "Data descriptor") are the journal's. Names in large type over the title are the authors'.
37. A page in three columns is read one column after the other, from the top of the page or from the last wide line.
38. A cover page (the title again on the next page) does not count as the first page. What it says stands after the title.
39. A table printed sideways beside the text is turned and shown as a picture. The sentence next to it stays whole.
40. A line with an equals sign and a number in brackets far to its right is an equation, and it is shown as a picture.
41. A caption alone at the foot of a page belongs to the picture that fills the next page. "See legend on previous page" is dropped.
42. A line that starts with "Figure 2." but goes on with a sentence from the column or page before is no caption.
43. A line "Graphical abstract" is the caption of the picture near it.
44. A list of abbreviations under a table belongs to the table's notes, not to the text.
45. Letters drawn as one (Th, fi, ffi) come back from the glyph's name in the PDF when the PDF's own text lost them. Nothing is guessed.
46. The size of the text is measured outside tables and pictures. Small print in long tables does not count.
47. No edge of a picture runs through a line of text. A label comes in whole. A sentence, a caption or a running title stays out.
48. A picture with several panels is taken whole, also when the layout pass saw only one of them. Captions on a page share out the pictures together, so that each gets its own.
49. A caption needs a picture or table. A line that only starts with "Figure 1.3)", or that has nothing but sentences next to it, stays text.
50. A picture without a caption is shown where it stands, after the paragraph around it.
51. "Equation (3)" names an equation, not a reference. The 2 in "cm2" is a power, not a note. The numbered steps of an algorithm are code.
52. Digits that older Adobe fonts keep in a private range are read as digits.
53. Where the layout pass and the rules found the same table, the pass may add the first or last rows, and may end the table
    where only running text follows. It never takes a caption, a reference or a line of a paragraph into the table.
54. The parts of a table that runs over several pages stand together, in order, and the first part has the caption. A page
    with nothing but rows, after a page of the same table, is a part of it.
55. A caption is never a running foot, also when it names a web address. The volume and page of the journal on page one are.
56. "CONTACT" and "*Correspondence" are notes, not addresses, also when an address stands right under them.
57. A section set in smaller type than the rest, such as the methods, is text. A picture in it takes none of it away.
58. A heading and a line of text over a table do not end a pair of columns. Only other type directly below the white does.
59. A picture that the layout pass is less sure of is shown when the PDF stores a picture in the same place.
60. "literature" or "reference" in small letters is no heading of a list when the real one is there.
61. "[5]–[10]" is one citation. "[12, Section 10.6]" is one too. A long range such as "channels (1-24)" does not count as citing.
62. An equation whose signs the PDF does not name (▯) is shown as a picture, because its text cannot be read.
63. A list of references without numbers ends at a heading when hardly any of the next lines has a year or reads like an entry. What follows, such as an appendix, is text.
64. "Figure 4.7(c) shows" and "Fig. 4.3.7 and Fig. 4.3.8" at the start of a line are sentences: the full stop belongs to the number.
65. Entries can be named by letters, "[AFW95]". Each label opens an entry, and "[AFW95, KLM89]" or "[AFW95, Theorem 1.3]" folds.
66. Physics journals can print the list with small raised numbers and no heading. It is found like a list "[1]" without a heading.
67. The line model does not take entries out of a list of more than nine with numbers or labels, when most of them have a year.
68. Contents, lists of figures and lists of tables in a book are left out whole, also entries of many lines: at least three lines of a page end at the same edge with dots and a page number. The Contents menu replaces them.
69. "BIBLIOGRAPHY" at the top of each page of a long list is a running title. The first one stays as the heading.
70. A footnote can go on at the foot of the next page without a number, or after "Footnote 2 (continued)". A numbered footnote is read whole, even when the line model is sure of only some of its lines.
71. Manuscripts can be set with double line spacing. The white between their lines is then the measure for headings, captions and titles: a heading needs no extra white over it, only that the paragraph above has ended.
72. A manuscript can print its title in the size of the text. It is then the first lines of page 1, right over the names. "Title:" before it is taken out.
73. Manuscripts list their captions and print each picture on a page of its own near the end. A picture goes to the caption with its number; without numbers they go in order, but only when there are as many pictures as captions.
74. White under a caption is no picture. The caption stays as text. "Figure 2 (continued)" goes on with the caption before it, and "See legend on next page" takes the caption from there.
75. A table that reaches the foot of a page goes on with the rows at the top of the next page, also without a caption or a mark of the layout pass.
76. Line numbers are taken out also when only part of the pages have them, or when they start again on each page. They begin near the front, go on from page to page and stand beside nearly every line. A numbered list does not.
77. An equation number far to the right belongs to the equation that the layout pass marked.
78. Under the addresses at the foot of page 1, lines about correspondence, equal contributions or the licence are notes. So is the name of the journal between the title and the names. The notice of a preprint server is taken out.
79. "(1) …", "(2) …" count the parts of a text also when each has a paragraph of its own. A footnote of a later page never goes to a name or an address.
80. The words after "Keywords" are read whole, also when the line model is sure that they are no running text.
81. An equation can be wider than its column. All its pieces stay with the column where it begins, and the text of the other column is read on. A line that ends with the number of an equation at the far right takes the whole width.
82. A fraction can be written in words, or two can stand beside each other. What stands right over and under a drawn bar belongs to the equation. A full line in the middle of a sentence is no equation, however many signs it has.
83. A list of abbreviations is read row by row, short form and then meaning, also when it stands in two columns.
84. "Extended author information available on the last page" is a note. The cover block of an archive ("Author manuscript, published in final edited form as") is taken out.
85. A picture that hangs right under a caption and is wider than it is the picture of that caption, not one beside it. One thin line is no picture, and lines inside a photograph are no table rules.
86. "1 | Introduction" is a heading. So are the names of the closing parts, such as "Funding" and "Data availability", also at the top of a page.
87. The first or last line of a page that has the same words at the same height on three pages is a running title or page number, also inside a wide margin. Large type ("Chapter 1") is not.
88. "RESEARCH ARTICLE OPEN ACCESS" is a badge. The name of the journal in large type, printed again in the small line with the volume, is no title.
89. A line drawn under the title of a table ends the title. Its rules can reach into a wide margin on the left.
90. A page with one column of text beside captioned pictures has the gutter of the other pages.
91. A large first letter can be a number ("287 people"). Raised citations on page 1 fold when they stand in running text, not in a list of names.
92. Some fonts of publishers say one letter and show another: "b" for β, "¼" for =, or no code at all for − and "fi". The names of the font and the glyph say which sign is meant (`app/letters.js`). What no table knows stays as it is. Small pictures, such as the badge of ORCID, are no letters.
    A font can also call a capital a small letter ("sDM" for "SDM"), when a journal set typed words in capitals. The place of the code in the encoding says which letter is drawn.
93. An accent drawn as a glyph of its own goes back onto the letter it stands over ("José", "Ĉ"). "Parkinson´s" and the backtick of code stay.
94. A line with "=" at the top of a column stays when the model sees an equation there. An equation alone in the middle of its column is a picture.
95. A brace, its cases and the words in them are one picture. The number at the far right belongs to its equation.
96. A piece of a row that is set a little higher ("*, Yui Yamaoka") stays in its row.
97. "(No. 2023-SR-792)" is a permit, not a citation. "ARTICLE INFO" is no heading. The name of the next list starts a paragraph.
98. A list of references without numbers can fill the foot of both columns, with small print of other kinds over it. The text over it comes first.
99. "[18F]" and "68Ga" are atoms, not citations. "ref. 15" is a citation. A name-year citation folds when one of its names is in the list and every part has a name and a year.
100. A graphical abstract stays on its page. The first line of a table's head is no part of the caption when the layout pass sees it inside the table.
101. Tall brackets, a raised letter after them and a "*" that hangs off its line go back into the line of text they stand in. The numbers of a test ("t = −0.98, P = .33") are no equation.
102. An equation in words can run over several lines that begin with a sign. Its number can stand under its right end.
103. "Dates:", "How to cite this article:" and "Note:" in small print at the foot of page 1 are notes. Addresses are read on as long as their numbers go up.
104. Letters printed two or three times, a hair apart, are one bold letter. Words of a tightly set line keep a space between them.
105. The list under "Keywords" ends with its page. A line that starts with a bullet is no heading.
106. What stands under the first page belongs to the names, unless the text calls it with a raised number that has no link, in an article that links its references. Then it is a footnote and opens from that number.
107. The addresses of the authors, who wrote with whom and where to write to are not for reading. Nothing of them shows on the page, not even a button or the raised numbers after the names. "About the authors" in the menu shows the names with their numbers and one address to a line, and the footnotes that hang on an address. When no list of names is found, they stay in the text.
108. A line of small letters that names a college is prose, not an address, and does not start a paragraph.

## Layout pass
A small model (PP-DocLayout-S, `app/layout/`) looks at a 480 x 480 picture of each page once, on the device, when an article
is added. It marks where tables, pictures, equations, captions and notes seem to be. The rules decide; the marks only support them.

- The marks never supply words. All words come from the PDF.
- A mark can be wrong. It counts only when the page agrees: a table or picture without a caption also needs drawn lines and
  several loose pieces of text, and no mark may take in prose or a list of references.
- Marks join table cells and picture labels to their picture, find tables that go on without a caption, and join the pieces of an equation.
- Marks are saved with the article (`data.layout`), so a later change to the rules does not need the pass again.
- If the model cannot run or takes too long, the rules work alone, as before.
- Why the small one: in a browser with one thread, PP-DocLayoutV4 (37 MB) took about 5.5 s a page and this one (5 MB) 0.1 to 0.2 s, on
  the same computer. On 20 articles the converted text came out nearly the same. It needs WebAssembly SIMD (Chrome 91 or newer).
- The tablet check (`python3 tools/check-server.py`, port 5181) shows whether it runs on a tablet, and how fast.

## Page model
This branch tries a model that learns, in place of more rules. `app/page.js` with `app/layout/page-model.bin` (1.3 MB) sees all lines of a
page at once, with the last lines of the page before and the first of the page after. For every printed line it says what kind it is and
which line comes next. It is a small transformer with 1.25 million numbers, not a language model: it never writes or changes a word.

- It sees place, size, print, the first ten and last four words of a line, the marks of the layout pass, and how each two lines lie to each other.
- It takes the place of the line model (`lines.js`), which is still here for its measures and to compare with. It is asked in the same places:
  a line it is very sure is no text goes to the notes, and text it is sure of stays where the rules would fold it away.
- It speaks before any rule takes a line away. Captions and equations that it is sure of are taken as such.
- What is a caption and what is a heading, it decides alone. The rules for that (5, 15, 25, 42, 49, 58, 64 and 86) only work without it. How deep a heading lies, and headings that stand in the first line of a text, are still found by rules.
- The next line (`after`, with `link`, how sure that is) is used where a sentence is cut by a column, a page or a picture: over 90% sure, it joins two halves or keeps them apart. The order of the columns is still found by rules.
- Text that the model is sure of is not swallowed by a table, a picture or a footnote.
- The heavy sums run in `app/fast.wat` (WebAssembly SIMD, built into `fast.js` by `tools/make-fast.mjs`), about four times faster. Without SIMD the plain JavaScript does the same.
- A sign that the PDF only draws, with no letter behind it, is read as "▯" and shown as a small picture in the line (`drawnSigns` in `extract.js`).
- It learned from open articles (CC BY and CC0) with the publisher's or author's own file as the answer, and from documents of DocLayNet.
- A new kind of fault becomes an example for training and a check that stays, not a new rule.
- It needs the marks of the layout pass. Without them, or without the file, the rules work alone, as before.
- A change to `measure()` in `lines.js` needs newly trained files. The tests check that they fit.

## Look back
When the article is built, `app/look.js` compares it with the printed pages. It asks where every printed line went: into the text, a caption,
the notes, a picture, or nowhere. If something is missing, the article is built once more with that in hand. The second version is kept only when fewer
things are missing and no text was lost. Most articles have nothing missing, so they are built once.

- Rows of a table that stand in the text, in the notes or nowhere become one picture, with the caption beside them.
- A caption without a picture and a picture without a caption are put together, also over the turn of a page.
- A caption that lost a line gets it back. The parts of a chart right above the caption of a figure become one picture.
- A list of authors that went to the notes goes back under the title.
- It never changes a word. It needs the page model.

## Hyphens at the end of a line
`app/words.js` decides whether a hyphen at the end of a line belongs to the word ("cost-effective") or only to the line ("treat-ment").
The article answers first: how does it write the word in the middle of a line? Only then come lists of word parts, counted in 445 open articles.

What was tried and left out: learning the style of the article first (size, bold, italic, place) and sorting its lines again with it. It moved
faults around and removed almost none, because the page model compares a line with the rest of its article already.

## Other files than PDFs
- EPUB, Word, text and Markdown files have a reader each (`book.js`, `word.js`, `plaintext.js`, `markdown.js`). All end in the same blocks as a PDF (`shape.js`),
  so pages, marks, notes, search and progress need no second version. Nothing is turned into a PDF on the way, and no page numbers are made up: a book is
  counted in chapters, the others in words, and a mark is found by its chapter, heading or paragraph.
- No library was added. The archives are read by `zip.js` with the unpacker of the browser, and the markup by a small forgiving reader (`markup.js`) that also runs in Node for the tests.
- What a file is, is decided by its first bytes. Only plain text and Markdown have to be told apart by their names.
- A file is text and pictures, never a program: scripts, macros, style sheets and addresses on the internet are not used. Pictures are shown from the file only.
  A link is opened only after the reader has seen its address and said yes.
- Nothing is left out in silence. A picture, chart or film that cannot be shown leaves a note in its place, and "About this file" lists them.
- Some EPUB books were made out of a PDF by a program, which ends a paragraph wherever a page ended. A paragraph that stops without an end and goes on
  with a small letter is put together again: always where such a page begins, elsewhere only in a book that shows at least three of these cuts, because verse
  also has lines that begin with small letters. A cut exactly between two sentences cannot be told from a real new paragraph and stays.
- Footnotes from another part of the file move behind the paragraph that calls them, so they fold like the ones of a PDF.
- Chapters come from the contents of the book. The parts inside a chapter are listed only where it is long, because each entry begins on a new page.
- A table is text here, not a picture. Where its columns would get too narrow it is read row by row, with the name of the column before each cell.
- A formula becomes one line of text, such as `(a + b)/2`. It can be read and searched; a drawn formula could be added later.
- A text file that does not say which letters it uses is shown in several ways, and the reader taps the one that reads well.

## Reading
- One section at a time, in pages, not scrolling (scrolling smears on e-ink).
- Spacing comes first, font second: research supports spacing more than special fonts.
- "One paragraph at a time" hides everything else. A title is never alone on a page: it comes with the text under it.
- A new installation starts with four short screens: welcome and name, the colours, the text (the spacing sliders, letters, text edges), the first article (an own PDF,
  the sample, or later). OpenDyslexic is offered only in Reading layout, More text options. Every answer can be left out. The screens never come back, and nobody who
  already has articles sees them. Settings can add or change the name.
- One choice of colour sets the app and the page of an article: yellow (at first), green, pink, blue, cream page, pale blue page, dark, or black and white.
  Setting up offers the five plain ones. It is changed in Settings or in Reading layout, More text options. A scheme is a light field behind black words and a dark
  colour under white words, so all of them read in greys; dark is the other way round, with every word at 4.5:1 or more. Page and app could once be coloured
  apart, and such a pair is kept until another colour is chosen. Dark follows the device only when that is switched on. Pictures, printed pages and drawings
  keep the colours of the author. Black and white also turns highlights grey; they keep their underline.
- Library: search covers titles, article text and notes. The list is turned in pages, as many articles as fit, never scrolled.
  A tap on the page number lists every page by its first title. A search that finds nothing offers the nearest words the articles use. Words inside
  the picture of a table are found too.
- One bar holds the three places: Library, Activity, Settings, each an icon with its word. It is at the bottom of a phone and at the top of anything
  wider than 700 px. It is away while setting up and in an article. The interface uses Rubik; an article keeps the typeface the reader chose.
- "Add files" opens the file picker at once, because that is what people do most. The arrow beside it adds a folder.
  A browser on a phone cannot pick folders, so the folder is not offered there.
- Each row of the library has one main action, by its state: Read, Resume or Reread. Reread starts at the front and counts as a new pass. "More" holds
  the rest: marks, notebook, reset position, remove. The article read last stands first, on a tint, also after files were added,
  unless the reader sorts by title. Only titles, its next step, Add files and the place one is in are bold.
- Removing can be undone at once, and for 7 days from Recently removed, which stands at the end of the Library and in Settings
  while there is something in it. The question before removing says so. Resetting a position can be undone at once too.
  Then the copy and its notes are deleted.
- One file opens at once, several go to the library. A folder is read with the folders inside it, and its files are counted before anything is added.
  After adding, a short report says what was added, already there, or could not be read, with the reason. Google
  Drive is reported not to offer whole folders to other apps, so there the reader selects all files in the folder.
- Settings is a page: colours, reading layout, weekly goal, name, backup, history, about and updates.
- Restoring a backup shows what is in it first, and only adds. It never replaces notes that are here.
- Sliders for text size, letter/word spacing, line spacing and margins, with a live preview of the passage being read.
- Text starts on the left edge. On a phone it starts at 20 px without margins, because at 20% margins only 16 letters stood on a line. No setting makes a
  line longer than 80 letters. A phone that still had the old first margins was changed once; other choices were left alone.
- Pages turn only with a sideways swipe or the two arrow buttons, never by tapping the text or margins.
  A short, slow or slanted swipe counts, also while a thumb rests on the screen (`app/swipe.js`).
- Full screen has its own button in the top bar, beside Menu. It hides every bar: swipe up for the page count, title and page buttons, down to hide them.
  A page count that always stayed was tried and taken out. At the top right a button exits full screen, and three lines open the menu. The bars can also be hidden without full screen.
  Going in or out never changes the page: the text keeps its size and place, and the room of the hidden bars stays empty. A taller page would hold other words and have another number.
- The hidden bar keeps its strip of the page free, so calling it up never moves or covers the text.
- Text is even on the left, or on both edges if the reader chooses so (Reading layout, More text options). Lines too narrow for a few words always stay
  even on the left, because stretching them would leave holes. Words are never hyphenated.
- The saved place stays put when the layout changes, for example when the notebook opens and closes.
- The bar in an article has three buttons: Library, full screen and Menu. Reading layout, first in the menu, opens the four sliders, all on one sheet. Letters, page colour and formatting are one
  step further. The menu is one list with a word on every row. The article is laid out again when the sheet closes, so e-ink flashes once.
- The footer shows the page and how many there are, such as "8 of 123", and under it the title, cut to one line. Nothing stands above the text. A percentage and a
  line with the PDF page were tried and taken out: one number is enough. The title came later, so that coming back after a break shows which article is open. The printed page of a PDF and the chapter are in the menu.
- After a jump from Contents, a search or a note, "Back to my place" stands in the footer. It goes away when it is used or after four turned pages.
  Until then the place before the jump is stored with the article: closed in between, it opens there. A search result opened from the Library does the same.
- Turning "One paragraph at a time" on or off, or opening the article again, never moves the saved place. Only a turned page does.
- In "One paragraph at a time" a second screen of the same paragraph says "continued". On leaving it, a thin line stands beside the paragraph until the page is turned.
- Two helps are off at first, because nobody has tested them with readers: a line beside the paragraph where reading stopped, and "End of section" in the footer.
- The small button for references shows the marker as printed, such as [3]. Hidden references are mentioned once when the article opens.
- A selection can be copied. With a keyboard, M picks the first sentence of the page, the arrows go on by one, Enter highlights it.
- A tapped table or figure opens large, starting at its first column. "What was changed in this PDF" lists all of them, each with a way to its printed page.
- A mark is listed and saved with the page its own words are printed on. Marks of the first versions keep the names Evidence and Question.
- A note is saved during every pause while it is written, not only when its window closes. A new note starts with the cursor in the box, except after a tap with
  a pen, because the keyboard would cover the space for handwriting.
- On the last page Next becomes Finish. Only Finish makes an article finished; leaving early keeps it at 99% or less.
- Icons stand alone only where they are common (close, arrows, full screen, bin). Everything else keeps its words.

## Original page
- Marks are places in the rebuilt text. `leaf.js` finds where each letter is printed, so one highlight shows in both views and
  every feature works on both. In the test articles 99.9% of the letters are found; a letter not found just has no highlight.
- White edges are left out so the print is larger. Pinch zooms up to 5 times, one finger moves the page, and a swipe at the
  edge still turns it. The page is drawn again, sharp, only when the fingers lift, which suits e-ink. "Fill the width" shows a page in steps that never start inside a line.

## Progress and activity
- The library says how much of each article is read. Reset position keeps marks, notes and the notebook.
- Progress counts text the reader has turned past. Jumping ahead does not count; references and back matter are left out.
- The footer bar covers the whole article and says how many pages are left to the end. It never shows a time: reading
  speed is personal.
- Activity answers three things: how much was read this week or in 4 weeks, what it did for each title, and one observation taken from the reader's
  own visits (`activity.js`). It never compares with other people, and a day without reading is only a 0.
- A page counts when it is turned. Pages turned faster than 800 words a minute are skipped; below 15 the page
  counts but its time does not. The clock stops in menus and while the app is out of sight.
- The history lists visits. Its totals hold words and reading speed, which are not put forward. History can be cleared by date or as a whole;
  the articles, places and notes stay.
- The weekly goal is optional and off at first: minutes a day, on any days of the week (`weekly.js`). A day that reaches the minutes gives one stamp. Stamps
  carry over from week to week and unlock marker designs, which are only a picture beside the article read last.
  The card counts every day of this week that reached the minutes, also before the goal was set, so it agrees with the chart; only stamps unlock designs.
  A goal can be paused or turned off in one step. The bar of the unfinished week says "so far" and is striped. A missed day or week takes nothing away.
- Goals never interrupt reading, and an article shows nothing about them. An earlier version asked after a part whether to go on; on a real tablet that was distracting.
  The daily stars and streaks of that version are gone. Their data stays on the device and in the backup, and is not shown.
- No animation (e-ink).

## Marking
- Tap a sentence to select it, or drag for an exact range.
- One kind of highlight, with a note attached to it if the reader wants one. There were three (Key idea, Evidence, Question); choosing
  between them each time was more than a reader needs. Highlights made as one of the three are kept and look like all others.
- Pen on the text: drag to highlight at once; tap to select a sentence; eraser end removes.
- A loop drawn with the pen highlights the words inside it (`lasso.js`). There is no mode to switch on: a stroke that comes back to its start and has
  room inside is a loop. It turns into a thin line when it closes. From the first word inside to the last, whole lines are taken, as in a sentence.
  Lines that the loop does not reach, such as the rest of another column, stay out. A loop with the eraser end removes the highlights in it.
- Pen pressure changes line width. Writing is saved 1.5 s after the last stroke, so saving never interrupts it.
- Side notebook for the stylus: on the left of the text, movable to any side.
  Once a pen is used, touch no longer draws. Ink shrinks to fit after rotation and is never cut off.
- Notes are typed or handwritten. Export everything as Markdown.

## Not in the mock
Scanned PDFs (needs text recognition), read-aloud, sync between devices, native pen ink.

## Device facts
- The test tablet's browser reports Chrome 111 and a 1167 x 1404 screen area. Newer PDF.js versions do not
  run there (`Promise.withResolvers` is missing), so `pdfjs-dist` is pinned to 4.10.38. Before upgrading it,
  run `python3 tools/check-server.py` and open port 5181 on the tablet.
- For testing, serve `app/` on the local network (`npm run tablet`) and open the computer's address on the tablet.
