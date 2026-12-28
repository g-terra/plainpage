"""Small files for the test on the virtual tablet: a book, a Word file, a Markdown file and a picture, which Plainpage cannot read."""
import sys, zipfile
out = sys.argv[1]
def pack(name, parts):
    with zipfile.ZipFile(f'{out}/{name}', 'w', zipfile.ZIP_DEFLATED) as z:
        for path, text in parts: z.writestr(path, text)
page = lambda t, body: f'<html xmlns="http://www.w3.org/1999/xhtml"><head><title>{t}</title></head><body><h1>{t}</h1>{body}</body></html>'
pack('book.epub', [('mimetype', 'application/epub+zip'), ('META-INF/container.xml', '<container><rootfiles><rootfile full-path="b.opf"/></rootfiles></container>'),
    ('b.opf', '<package><metadata><dc:title>A small book</dc:title></metadata><manifest><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/><item id="b" href="b.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>'),
    ('a.xhtml', page('The first chapter', '<p>Words of the first chapter.</p>')), ('b.xhtml', page('The second chapter', '<p>Words of the second chapter.</p>'))])
para = lambda t, style='': f'<w:p>{f"""<w:pPr><w:pStyle w:val="{style}"/></w:pPr>""" if style else ""}<w:r><w:t>{t}</w:t></w:r></w:p>'
pack('letter.docx', [('[Content_Types].xml', '<Types/>'), ('_rels/.rels', '<Relationships><Relationship Id="r1" Type="x/officeDocument" Target="word/document.xml"/></Relationships>'),
    ('word/styles.xml', '<w:styles><w:style w:type="paragraph" w:styleId="H1"><w:name w:val="heading 1"/></w:style></w:styles>'),
    ('word/document.xml', f'<w:document><w:body>{para("A Word file", "H1")}{para("Words from Word.")}</w:body></w:document>')])
open(f'{out}/notes.md', 'w').write('# Notes in Markdown\n\nSome **bold** words.\n\n- one\n- two\n')
open(f'{out}/picture.jpg', 'wb').write(b'\xff\xd8\xff\xd9')
