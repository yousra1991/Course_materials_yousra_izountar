/* Semi-structured data (SSD) - lab content: statements, starter code and public checks.
   Model answers are NOT in this file. Query checks only hold a hash of the expected result. */
(function () {
var LIB = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!-- Central library of the faculty. Practice data: prices and copies are invented. -->\n<library name=\"Central Library\" city=\"Algiers\">\n  <books>\n    <book id=\"B01\" year=\"2003\" lang=\"en\">\n      <title>Learning XML</title>\n      <author>Erik T. Ray</author>\n      <publisher>O'Reilly</publisher>\n      <category>XML</category>\n      <price currency=\"DZD\">3200</price>\n      <copies>3</copies>\n    </book>\n    <book id=\"B02\" year=\"2008\" lang=\"en\">\n      <title>XSLT</title>\n      <author>Doug Tidwell</author>\n      <publisher>O'Reilly</publisher>\n      <category>XML</category>\n      <price currency=\"DZD\">2900</price>\n      <copies>2</copies>\n    </book>\n    <book id=\"B03\" year=\"2015\" lang=\"en\">\n      <title>XQuery</title>\n      <author>Priscilla Walmsley</author>\n      <publisher>O'Reilly</publisher>\n      <category>XML</category>\n      <price currency=\"DZD\">3500</price>\n      <copies>1</copies>\n    </book>\n    <book id=\"B04\" year=\"2012\" lang=\"en\">\n      <title>Definitive XML Schema</title>\n      <author>Priscilla Walmsley</author>\n      <publisher>Prentice Hall</publisher>\n      <category>XML</category>\n      <price currency=\"DZD\">4200</price>\n      <copies>0</copies>\n    </book>\n    <book id=\"B05\" year=\"1999\" lang=\"en\">\n      <title>Data on the Web</title>\n      <author>Serge Abiteboul</author>\n      <author>Peter Buneman</author>\n      <author>Dan Suciu</author>\n      <publisher>Morgan Kaufmann</publisher>\n      <category>Databases</category>\n      <price currency=\"DZD\">5100</price>\n      <copies>2</copies>\n    </book>\n    <book id=\"B06\" year=\"2019\" lang=\"en\">\n      <title>Database System Concepts</title>\n      <author>Abraham Silberschatz</author>\n      <author>Henry F. Korth</author>\n      <author>S. Sudarshan</author>\n      <publisher>McGraw-Hill</publisher>\n      <category>Databases</category>\n      <price currency=\"DZD\">6800</price>\n      <copies>4</copies>\n    </book>\n    <book id=\"B07\" year=\"2017\" lang=\"en\">\n      <title>Designing Data-Intensive Applications</title>\n      <author>Martin Kleppmann</author>\n      <publisher>O'Reilly</publisher>\n      <category>Databases</category>\n      <price currency=\"DZD\">4500</price>\n      <copies>3</copies>\n    </book>\n    <book id=\"B08\" year=\"2004\" lang=\"en\">\n      <title>XML in a Nutshell</title>\n      <author>Elliotte Rusty Harold</author>\n      <author>W. Scott Means</author>\n      <publisher>O'Reilly</publisher>\n      <category>XML</category>\n      <price currency=\"DZD\">2700</price>\n      <copies>1</copies>\n    </book>\n    <book id=\"B09\" year=\"2012\" lang=\"en\">\n      <title>Beginning XML</title>\n      <author>Joe Fawcett</author>\n      <author>Liam R. E. Quin</author>\n      <author>Danny Ayers</author>\n      <publisher>Wrox</publisher>\n      <category>XML</category>\n      <price currency=\"DZD\">3900</price>\n      <copies>0</copies>\n    </book>\n    <book id=\"B10\" year=\"2020\" lang=\"en\">\n      <title>JavaScript: The Definitive Guide</title>\n      <author>David Flanagan</author>\n      <publisher>O'Reilly</publisher>\n      <category>Web</category>\n      <price currency=\"DZD\">4800</price>\n      <copies>2</copies>\n    </book>\n    <book id=\"B11\" year=\"2003\" lang=\"fr\">\n      <title>Bases de donn\u00e9es</title>\n      <author>Georges Gardarin</author>\n      <publisher>Eyrolles</publisher>\n      <category>Databases</category>\n      <price currency=\"DZD\">2600</price>\n      <copies>5</copies>\n    </book>\n  </books>\n  <members>\n    <member id=\"M01\" type=\"student\">\n      <name>Amine Benali</name>\n      <email>amine.benali@etu.example.dz</email>\n    </member>\n    <member id=\"M02\" type=\"student\">\n      <name>Sara Haddad</name>\n      <email>sara.haddad@etu.example.dz</email>\n    </member>\n    <member id=\"M03\" type=\"student\">\n      <name>Yacine Ouali</name>\n    </member>\n    <member id=\"M04\" type=\"teacher\">\n      <name>Nadia Kaci</name>\n      <email>n.kaci@example.dz</email>\n    </member>\n    <member id=\"M05\" type=\"teacher\">\n      <name>Karim Mansouri</name>\n    </member>\n  </members>\n  <loans>\n    <loan book=\"B03\" member=\"M01\" out=\"2027-02-03\" back=\"2027-02-17\"/>\n    <loan book=\"B07\" member=\"M02\" out=\"2027-02-10\"/>\n    <loan book=\"B01\" member=\"M01\" out=\"2027-02-20\"/>\n    <loan book=\"B06\" member=\"M04\" out=\"2027-01-15\" back=\"2027-02-01\"/>\n    <loan book=\"B05\" member=\"M04\" out=\"2027-03-01\"/>\n    <loan book=\"B02\" member=\"M03\" out=\"2027-03-05\" back=\"2027-03-12\"/>\n  </loans>\n</library>\n";

/* Small catalog used by TP2 exercise 2.1 */
var CAT_OK = '<?xml version="1.0" encoding="UTF-8"?>\n<catalog>\n  <book id="B01" year="2003">\n    <title>Learning XML</title>\n    <author>Erik T. Ray</author>\n    <publisher>O\'Reilly</publisher>\n    <price currency="DZD">3200</price>\n  </book>\n  <book id="B05" year="1999">\n    <title>Data on the Web</title>\n    <author>Serge Abiteboul</author>\n    <author>Peter Buneman</author>\n    <author>Dan Suciu</author>\n    <publisher>Morgan Kaufmann</publisher>\n    <price currency="DZD">5100</price>\n  </book>\n</catalog>';

/* One book used by TP3 exercise 3.1 */
var BOOK_OK = '<?xml version="1.0" encoding="UTF-8"?>\n<book id="B05" year="1999" lang="en">\n  <title>Data on the Web</title>\n  <author>Serge Abiteboul</author>\n  <author>Peter Buneman</author>\n  <author>Dan Suciu</author>\n  <price currency="DZD">5100</price>\n  <copies>2</copies>\n</book>';

/* Members list used by TP3 exercise 3.2 */
var MEM_OK = '<?xml version="1.0" encoding="UTF-8"?>\n<members>\n  <member id="M01" type="student">\n    <name>Amine Benali</name>\n    <email>amine.benali@etu.example.dz</email>\n  </member>\n  <member id="M04" type="teacher">\n    <name>Nadia Kaci</name>\n    <email>n.kaci@example.dz</email>\n    <maxLoans>5</maxLoans>\n  </member>\n  <member id="M05" type="teacher">\n    <name>Karim Mansouri</name>\n  </member>\n</members>';

var SMALL_LIB = '<?xml version="1.0" encoding="UTF-8"?>\n<library name="Small Library">\n  <books>\n    <book id="B01" year="2003">\n      <title>Learning XML</title>\n      <author>Erik T. Ray</author>\n      <publisher>O\'Reilly</publisher>\n      <category>XML</category>\n      <price currency="DZD">3200</price>\n      <copies>3</copies>\n    </book>\n  </books>\n  <members>\n    <member id="M01" type="student">\n      <name>Amine Benali</name>\n    </member>\n  </members>\n  <loans/>\n</library>';

/* Reviews (TP2 challenge) and people (TP3 challenge) */
var REV_OK = '<?xml version="1.0" encoding="UTF-8"?>\n<reviews>\n  <review book="B03" stars="5">\n    <member>M01</member>\n    <text>A <b>clear</b> book on <i>XQuery</i>.</text>\n  </review>\n  <review book="B07" stars="4" format="ebook">\n    <guest>Visitor from Oran</guest>\n    <text>Long but <b>very</b> useful.</text>\n  </review>\n</reviews>';
var PPL_OK = '<?xml version="1.0" encoding="UTF-8"?>\n<people>\n  <student id="M01">\n    <name>Amine Benali</name>\n    <email>amine.benali@etu.example.dz</email>\n    <level>L3</level>\n  </student>\n  <teacher id="M04">\n    <name>Nadia Kaci</name>\n    <phone>+213000000011</phone>\n    <office>B12</office>\n  </teacher>\n  <student id="M02">\n    <name>Sara Haddad</name>\n    <phone>+213000000022</phone>\n    <level>M1</level>\n  </student>\n</people>';

function escH(t) { return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

window.SSD = {
  version: 3,
  docs: { library: LIB },
  base: { catalog: CAT_OK, book: BOOK_OK, members: MEM_OK, small: SMALL_LIB, reviews: REV_OK, people: PPL_OK },
  tps: [

/* ======================================================= TP1 */
{ id: 'tp1', n: 1, title: 'Well-formed XML', minutes: 90,
  goal: 'Write correct XML documents for the library case: tags, attributes, special characters and namespaces.',
  intro: '<p>All along the semester you build the information system of a <b>university library</b>: books, members and loans. In this first lab you write the data itself, in XML.</p><p>Rule of the lab: <b>a document that is not well-formed gets 0</b>. Read the error message: it gives the line and the reason.</p>',
  exercises: [
  { id: '1.1', type: 'xml', pts: 5, title: 'Fix a broken document',
    task: '<p>The document below has <b>6 errors</b>. A parser refuses it. Fix every error and <b>keep all the data</b>: the book <code>B03</code> must stay in the catalog, and the texts must not change.</p><p>Tip: click <b>Check</b> after each fix. The parser stops at the first error, so the message changes each time.</p>',
    starter: '<?xml version="1.0" encoding="UTF-8"?>\n<!-- This document has 6 errors. Fix them all and keep every piece of data. -->\n<catalog>\n  <book id=B01>\n    <title>Learning XML</Title>\n    <author>Erik T. Ray</author>\n    <publisher>O\'Reilly & Associates</publisher>\n  </book>\n  <book id="B02">\n    <title>XSLT<author>Doug Tidwell</title></author>\n    <price>2900</price>\n    <note>price < 3000</note>\n  </book>\n</catalog>\n<book id="B03">\n  <title>XQuery</title>\n</book>\n',
    checks: [
      { t: 'The root element is <catalog>', x: "name(/*) = 'catalog'" },
      { t: 'The catalog holds the 3 books', x: "count(/catalog/book) = 3" },
      { t: 'Book 1 keeps its id B01 and its title', x: "/catalog/book[1]/@id = 'B01' and /catalog/book[1]/title = 'Learning XML'" },
      { t: "The publisher text is exactly O'Reilly & Associates", x: "/catalog/book[1]/publisher = \"O'Reilly & Associates\"" },
      { t: 'Book 2: title and author are two separate elements', x: "/catalog/book[2]/title = 'XSLT' and /catalog/book[2]/author = 'Doug Tidwell'" },
      { t: 'The note text is exactly: price < 3000', x: "/catalog/book[2]/note = 'price < 3000'" },
      { t: 'Book B03 is inside the catalog with its title', x: "/catalog/book[3]/@id = 'B03' and /catalog/book[3]/title = 'XQuery'" }
    ] },

  { id: '1.2', type: 'xml', pts: 7, title: 'The library document',
    task: '<p>Write <code>library.xml</code> with this structure (the order of the three parts matters):</p>' +
      '<pre class="tree">library  (attributes: name, city)\n├── books\n│   └── book  (attributes: id, year, lang)   at least 4\n│       ├── title\n│       ├── author         one or more\n│       ├── publisher\n│       ├── category\n│       ├── price  (attribute: currency)\n│       └── copies\n├── members\n│   └── member  (attributes: id, type)       at least 3\n│       ├── name\n│       └── email          optional\n└── loans\n    └── loan  (attributes: book, member, out, back)   at least 2\n                (back is optional: the book is not returned yet)</pre>' +
      '<p>Rules: every <code>id</code> is unique (books <code>B01</code>, <code>B02</code>…, members <code>M01</code>…). <code>type</code> is <code>student</code> or <code>teacher</code>. A loan points to a book and a member with their ids. At least one book has two authors or more. <code>year</code> has 4 digits.</p>' +
      '<p>Example of one book:</p><pre>&lt;book id="B01" year="2003" lang="en"&gt;\n  &lt;title&gt;Learning XML&lt;/title&gt;\n  &lt;author&gt;Erik T. Ray&lt;/author&gt;\n  &lt;publisher&gt;O\'Reilly&lt;/publisher&gt;\n  &lt;category&gt;XML&lt;/category&gt;\n  &lt;price currency="DZD"&gt;3200&lt;/price&gt;\n  &lt;copies&gt;3&lt;/copies&gt;\n&lt;/book&gt;</pre><p>Keep this document: you will use it again in TP2 and TP3.</p>',
    starter: '<?xml version="1.0" encoding="UTF-8"?>\n<library name="..." city="...">\n  <books>\n    <!-- at least 4 books -->\n  </books>\n  <members>\n    <!-- at least 3 members -->\n  </members>\n  <loans>\n    <!-- at least 2 loans -->\n  </loans>\n</library>\n',
    checks: [
      { t: 'The root <library> has a real name', x: "name(/*) = 'library' and string-length(/library/@name) > 0 and /library/@name != '...'" },
      { t: 'books, members and loans come in this order', x: "count(/library/*) = 3 and /library/*[1][self::books] and /library/*[2][self::members] and /library/*[3][self::loans] and count(//book) >= 1" },
      { t: 'At least 4 books', x: "count(/library/books/book) >= 4" },
      { t: 'Every book has id, year, title, author, publisher, category, price and copies', x: "count(//book) >= 1 and (every $b in //book satisfies ($b/@id and $b/@year and $b/title and $b/author and $b/publisher and $b/category and $b/price and $b/copies))" },
      { t: 'Every price has a currency attribute', x: "count(//price) >= 1 and (every $p in //price satisfies $p/@currency)" },
      { t: 'Every year has 4 digits', x: "count(//book) >= 1 and (every $b in //book satisfies matches($b/@year, '^[0-9]{4}$'))" },
      { t: 'At least one book has two authors or more', x: "some $b in //book satisfies count($b/author) >= 2" },
      { t: 'At least 3 members, each with an id, a name and a type student or teacher', x: "count(//member) >= 3 and (every $m in //member satisfies ($m/@id and $m/name and $m/@type = ('student', 'teacher')))" },
      { t: 'At least 2 loans with book, member and out', x: "count(//loan) >= 2 and (every $l in //loan satisfies ($l/@book and $l/@member and $l/@out))" },
      { t: 'All ids are unique', x: "count(//@id) >= 7 and count(//@id) = count(distinct-values(//@id))" },
      { t: 'Every loan points to an existing book and an existing member', x: "count(//loan) >= 1 and (every $l in //loan satisfies ($l/@book = //book/@id and $l/@member = //member/@id))" }
    ] },

  { id: '1.3', type: 'xml', pts: 3, title: 'Special content',
    task: '<p>Complete the description of a new book. Your document must have:</p><ol><li>the XML declaration, version 1.0, encoding UTF-8, on the first line;</li><li>a comment that says who wrote the file;</li><li>a <code>&lt;publisher&gt;</code> whose text is <code>Smith &amp; Sons</code>;</li><li>a <code>&lt;summary&gt;</code> whose text is <code>Tags like &lt;b&gt; and &lt;i&gt; are HTML.</code> written inside a <b>CDATA section</b>;</li><li>a <code>&lt;rule&gt;</code> whose text is <code>copies &gt;= 0 and price &lt; 10000</code> written with <b>entity references</b> (no CDATA here).</li></ol>',
    starter: '<book id="B12">\n  <title>XML for Beginners</title>\n</book>\n',
    checks: [
      { t: 'Line 1 is the XML declaration (1.0, UTF-8)', re: '^<\\?xml\\s+version=["\']1\\.0["\']\\s+encoding=["\']UTF-8["\']\\s*\\?>' , f: 'i' },
      { t: 'There is a comment', x: "count(//comment()) >= 1" },
      { t: 'publisher = Smith & Sons', x: "/book/publisher = 'Smith & Sons'" },
      { t: 'summary is written in a CDATA section', re: '<summary>\\s*<!\\[CDATA\\[' },
      { t: 'summary text is right', x: "normalize-space(/book/summary) = 'Tags like <b> and <i> are HTML.'" },
      { t: 'rule text is right', x: "normalize-space(/book/rule) = 'copies >= 0 and price < 10000'" },
      { t: 'rule uses the entity &lt;', re: '<rule>[^<]*&lt;' }
    ] },

  { id: '1.4', type: 'xml', pts: 3, title: 'Namespaces',
    task: '<p>A review site sends us reviews. Its vocabulary also has a <code>&lt;title&gt;</code> element: the name clashes with our book title.</p><p>Put the <b>library</b> elements (<code>book</code>, the first <code>title</code>) in the <b>default namespace</b> <code>http://library.example.org/ns</code>, and the <b>review</b> elements (<code>review</code>, its <code>title</code>, <code>stars</code>) in the namespace <code>http://review.example.org/ns</code> with the prefix <code>rev</code>.</p>',
    starter: '<?xml version="1.0" encoding="UTF-8"?>\n<book id="B03">\n  <title>XQuery</title>\n  <review>\n    <title>A clear and complete guide</title>\n    <stars>5</stars>\n  </review>\n</book>\n',
    checks: [
      { t: 'book is in the library namespace', x: "namespace-uri(/*) = 'http://library.example.org/ns'" },
      { t: 'One title in the library namespace', x: "count(//*[local-name() = 'title'][namespace-uri() = 'http://library.example.org/ns']) = 1" },
      { t: 'One title in the review namespace', x: "count(//*[local-name() = 'title'][namespace-uri() = 'http://review.example.org/ns']) = 1" },
      { t: 'review and stars are in the review namespace', x: "count(//*[local-name() = ('review', 'stars')]) = 2 and (every $e in //*[local-name() = ('review', 'stars')] satisfies namespace-uri($e) = 'http://review.example.org/ns')" },
      { t: 'The prefix rev is used', re: '<rev:review[\\s>]' },
      { t: 'The data did not change', x: "/*/@id = 'B03' and normalize-space(/*/*[local-name() = 'review']/*[local-name() = 'stars']) = '5'" }
    ] },

  { id: '1.5', type: 'text', pts: 2, title: 'Short questions',
    task: '<ol><li>What is the difference between a <b>well-formed</b> document and a <b>valid</b> document?</li><li>In your library document, why is <code>id</code> an attribute while <code>title</code> is an element? Give one rule you followed.</li></ol>' },

  { id: '1.6', type: 'xml', pts: 2, challenge: true, title: 'Challenge: a loan notice',
    task: '<p class="chal">⭐ <b>Challenge</b> · bonus points: your mark can reach 20 with it, never more. Do it when the other exercises are finished.</p>' + '<p>Write <code>notice.xml</code>, a letter sent to a member who is late:</p><ol><li>before the root, the processing instruction <code>&lt;?xml-stylesheet type="text/xsl" href="notice.xsl"?&gt;</code>;</li><li>the root <code>&lt;notice&gt;</code> with <code>lang="en"</code> and <code>date="2027-01-15"</code>;</li><li>an empty element <code>&lt;to&gt;</code> with <code>member="M03"</code>;</li><li>a <code>&lt;text&gt;</code> with <b>mixed content</b> (text and elements together):<pre>Dear member, the book &lt;title&gt;XML in a Nutshell&lt;/title&gt; is &lt;b&gt;late&lt;/b&gt;. Please bring it back before &lt;date&gt;2027-01-20&lt;/date&gt;.</pre></li><li>a <code>&lt;code&gt;</code> whose text is <code>if (days &gt; 14 &amp;&amp; !back) fine = days * 10;</code> written in a <b>CDATA section</b>;</li><li>a <code>&lt;footer&gt;</code> whose text is <code>© Central Library</code>, the sign © written with a <b>character reference</b>.</li></ol>',
    starter: '<?xml version="1.0" encoding="UTF-8"?>\n<!-- the processing instruction goes here -->\n<notice>\n\n</notice>\n',
    checks: [
      { t: 'The processing instruction xml-stylesheet comes before the root', x: "count(/notice/preceding-sibling::processing-instruction('xml-stylesheet')) = 1" },
      { t: 'It points to notice.xsl', x: "contains(/processing-instruction('xml-stylesheet'), 'notice.xsl')" },
      { t: 'notice has lang="en" and date="2027-01-15"', x: "/notice/@lang = 'en' and /notice/@date = '2027-01-15'" },
      { t: 'to is empty with member="M03"', x: "/notice/to/@member = 'M03' and not(/notice/to/node())" },
      { t: 'text has mixed content: title, b and date inside the text', x: "/notice/text/title = 'XML in a Nutshell' and /notice/text/b = 'late' and /notice/text/date = '2027-01-20' and count(/notice/text/text()[normalize-space()]) >= 3" },
      { t: 'The whole text is right', x: "normalize-space(/notice/text) = 'Dear member, the book XML in a Nutshell is late. Please bring it back before 2027-01-20.'" },
      { t: 'code is written in a CDATA section', re: '<code>\\s*<!\\[CDATA\\[' },
      { t: 'code text is right', x: "normalize-space(/notice/code) = 'if (days > 14 && !back) fine = days * 10;'" },
      { t: 'footer uses a character reference for ©', re: '<footer>\\s*&#(169|x[aA]9);' },
      { t: 'footer text is right', x: "normalize-space(/notice/footer) = '© Central Library'" }
    ] }
  ] },

/* ======================================================= TP2 */
{ id: 'tp2', n: 2, title: 'DTD: validating the library', minutes: 90,
  goal: 'Describe the structure of the library documents with a DTD, then test it on good and bad documents.',
  intro: '<p>A well-formed document can still be wrong: a book without a title, a loan to a book that does not exist… A <b>DTD</b> describes the structure allowed, and a validating parser checks it.</p><p>For each exercise you write a DTD. The platform tests it on several documents: the <b>valid</b> ones must be accepted and the <b>wrong</b> ones must be rejected. Click a document name to read it.</p>',
  exercises: [
  { id: '2.1', type: 'dtd', pts: 6, title: 'DTD of a book catalog',
    task: '<p>Write the DTD of <code>catalog.xml</code>:</p><ul><li><code>catalog</code> contains one or more <code>book</code>;</li><li>a <code>book</code> contains, <b>in this order</b>: <code>title</code>, one or more <code>author</code>, an optional <code>publisher</code>, and <code>price</code>;</li><li><code>book</code> has a required <code>id</code> (unique) and an optional <code>year</code>;</li><li><code>price</code> has a required <code>currency</code>;</li><li>the other elements contain text only.</li></ul>',
    starter: '<!-- DTD of catalog.xml -->\n<!ELEMENT catalog (book+)>\n',
    tests: [
      { n: 'A', valid: true, why: 'A complete catalog with two books', doc: { from: 'catalog' } },
      { n: 'B', valid: true, why: 'A book without publisher and without year', doc: { from: 'catalog', rep: [['<publisher>O\'Reilly</publisher>\n    ', ''], [' year="2003"', '']] } },
      { n: 'C', valid: false, why: 'A book without author', doc: { from: 'catalog', rep: [['<author>Erik T. Ray</author>\n    ', '']] } },
      { n: 'D', valid: false, why: 'price comes before title', doc: { from: 'catalog', rep: [['<title>Learning XML</title>', '<price currency="DZD">3200</price>'], ['<price currency="DZD">3200</price>\n  </book>', '<title>Learning XML</title>\n  </book>']] } },
      { n: 'E', valid: false, why: 'A book without id', doc: { from: 'catalog', rep: [[' id="B05"', '']] } },
      { n: 'F', valid: false, why: 'Two books with the same id', doc: { from: 'catalog', rep: [['id="B05"', 'id="B01"']] } },
      { n: 'G', valid: false, why: 'A price without currency', doc: { from: 'catalog', rep: [['<price currency="DZD">5100</price>', '<price>5100</price>']] } },
      { n: 'H', valid: false, why: 'An element that the DTD does not declare', doc: { from: 'catalog', rep: [['<title>Data on the Web</title>', '<title>Data on the Web</title>\n    <isbn>155860622X</isbn>']] } }
    ] },

  { id: '2.2', type: 'dtd', pts: 8, title: 'DTD of the whole library',
    task: '<p>Write the DTD of the library document (the structure of TP1, exercise 1.2):</p><ul><li><code>library</code>: <code>books</code>, then <code>members</code>, then <code>loans</code>; required <code>name</code>, optional <code>city</code>;</li><li><code>books</code>: one or more <code>book</code>; <code>members</code>: one or more <code>member</code>; <code>loans</code>: zero or more <code>loan</code>;</li><li><code>book</code>: <code>title, author+, publisher, category, price, copies</code>; <code>id</code> unique and required, <code>year</code> required, <code>lang</code> one of <code>en | fr | ar</code> with default <code>en</code>;</li><li><code>member</code>: <code>name</code> then an optional <code>email</code>; <code>id</code> unique and required, <code>type</code> required: <code>student | teacher</code>;</li><li><code>loan</code> is <b>empty</b>; <code>book</code> and <code>member</code> are required <b>references</b> to existing ids; <code>out</code> required, <code>back</code> optional.</li></ul>',
    starter: '<!-- DTD of library.xml -->\n<!ELEMENT library (books, members, loans)>\n',
    tests: [
      { n: 'A', valid: true, why: 'The reference library (open it: TP4 uses it too)', doc: { from: 'library' } },
      { n: 'B', valid: true, why: 'A small library: no loans, a book without lang', doc: { from: 'small' } },
      { n: 'C', valid: false, why: 'A loan to the book B99, which does not exist', doc: { from: 'library', rep: [['book="B03"', 'book="B99"']] } },
      { n: 'D', valid: false, why: 'A member of type admin', doc: { from: 'library', rep: [['type="teacher"', 'type="admin"']] } },
      { n: 'E', valid: false, why: 'A book in German (lang="de")', doc: { from: 'library', rep: [['lang="fr"', 'lang="de"']] } },
      { n: 'F', valid: false, why: 'A member without name', doc: { from: 'library', rep: [['<name>Yacine Ouali</name>\n    ', '']] } },
      { n: 'G', valid: false, why: 'Two books with the same id', doc: { from: 'library', rep: [['id="B11"', 'id="B10"']] } },
      { n: 'H', valid: false, why: 'A loan with text inside', doc: { from: 'library', rep: [['<loan book="B07" member="M02" out="2027-02-10"/>', '<loan book="B07" member="M02" out="2027-02-10">late</loan>']] } },
      { n: 'I', valid: false, why: 'A book without category', doc: { from: 'library', rep: [['<category>Web</category>\n      ', '']] } },
      { n: 'J', valid: false, why: 'A library without the members part', doc: { from: 'small', rep: [['<members>\n    <member id="M01" type="student">\n      <name>Amine Benali</name>\n    </member>\n  </members>\n  ', '']] } }
    ] },

  { id: '2.3', type: 'xmldtd', pts: 4, title: 'Internal DTD and entities',
    task: '<p>Write a small document <code>notice.xml</code> that carries <b>its own DTD</b> (internal subset, in the <code>&lt;!DOCTYPE … [ … ]&gt;</code>):</p><ul><li>the root <code>notice</code> has a required attribute <code>from</code> and contains a <code>title</code>, then one or more <code>p</code>;</li><li>declare an entity <code>univ</code> whose value is <code>University of Algiers 1</code>;</li><li>use <code>&amp;univ;</code> in the attribute <code>from</code> and in at least one paragraph.</li></ul><p>The document must be <b>valid against its own DTD</b>.</p>',
    starter: '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE notice [\n  <!-- declarations here -->\n]>\n<notice from="...">\n  <title>Library opening hours</title>\n  <p>The library is open from 8:00 to 17:00.</p>\n</notice>\n',
    checks: [
      { t: 'The DOCTYPE names the root notice and has an internal subset', re: '<!DOCTYPE\\s+notice\\s*\\[' },
      { t: 'The entity univ is declared with the right value', re: '<!ENTITY\\s+univ\\s+["\']University of Algiers 1["\']\\s*>' },
      { t: '&univ; is used at least twice', re: '&univ;[\\s\\S]*&univ;' },
      { t: 'from contains the university name', x: "contains(/notice/@from, 'University of Algiers 1')" },
      { t: 'notice starts with a title, then paragraphs', x: "/notice/*[1][self::title] and count(/notice/p) >= 1" }
    ] },

  { id: '2.4', type: 'text', pts: 2, title: 'Limits of DTDs',
    task: '<p>Give <b>three</b> things that a DTD <b>cannot</b> check in our library, with an example of a wrong document that your DTD of 2.2 still accepts. (These limits are the reason for XML Schema, next lab.)</p>' },

  { id: '2.5', type: 'dtd', pts: 2, challenge: true, title: 'Challenge: reviews (choice, mixed content, default)',
    task: '<p class="chal">⭐ <b>Challenge</b> · bonus points: your mark can reach 20 with it, never more. Do it when the other exercises are finished.</p>' + '<p>Write the DTD of <code>reviews.xml</code>:</p><pre>' + escH(REV_OK) + '</pre><p>Rules:</p><ul><li><code>reviews</code> contains <b>zero or more</b> <code>review</code>;</li><li>a <code>review</code> contains <b>either</b> a <code>member</code> <b>or</b> a <code>guest</code> (never both), then a <code>text</code>;</li><li><code>text</code> has <b>mixed content</b>: text with <code>b</code> and <code>i</code> elements, in any order and any number;</li><li><code>member</code>, <code>guest</code>, <code>b</code>, <code>i</code> contain text only;</li><li><code>review</code> has a required <code>book</code>, a required <code>stars</code> from 1 to 5 (a list of values), and <code>format</code> = <code>paper</code> or <code>ebook</code> with the <b>default value</b> <code>paper</code>.</li></ul>',
    starter: '<!-- DTD of reviews.xml: one <!ELEMENT> per element, one <!ATTLIST> for review -->\n',
    checks: [
      { t: 'review uses a choice ( | )', re: '<!ELEMENT\\s+review\\s*\\(\\s*\\(?\\s*(member\\s*\\|\\s*guest|guest\\s*\\|\\s*member)' },
      { t: 'text is declared as mixed content', re: '<!ELEMENT\\s+text\\s*\\(\\s*#PCDATA\\s*\\|' },
      { t: 'format has the default value paper', re: 'format\\s+\\(\\s*(paper\\s*\\|\\s*ebook|ebook\\s*\\|\\s*paper)\\s*\\)\\s+["\']paper["\']' }
    ],
    tests: [
      { n: 'A', valid: true, why: 'Two correct reviews', doc: { from: 'reviews' } },
      { n: 'B', valid: true, why: 'A text without b or i', doc: { from: 'reviews', rep: [['<text>Long but <b>very</b> useful.</text>', '<text>Useful.</text>']] } },
      { n: 'C', valid: true, why: 'A list with no review', doc: { from: 'reviews', rep: [[/<review [\s\S]*<\/review>\n/, '']] } },
      { n: 'D', valid: false, why: 'A review with member AND guest', doc: { from: 'reviews', rep: [['<member>M01</member>', '<member>M01</member>\n    <guest>Ali</guest>']] } },
      { n: 'E', valid: false, why: 'A review with neither member nor guest', doc: { from: 'reviews', rep: [['<guest>Visitor from Oran</guest>\n    ', '']] } },
      { n: 'F', valid: false, why: 'text before member', doc: { from: 'reviews', rep: [['<member>M01</member>\n    <text>A <b>clear</b> book on <i>XQuery</i>.</text>', '<text>A <b>clear</b> book on <i>XQuery</i>.</text>\n    <member>M01</member>']] } },
      { n: 'G', valid: false, why: 'stars="6"', doc: { from: 'reviews', rep: [['stars="5"', 'stars="6"']] } },
      { n: 'H', valid: false, why: 'format="pdf"', doc: { from: 'reviews', rep: [['format="ebook"', 'format="pdf"']] } },
      { n: 'I', valid: false, why: 'An element u inside text', doc: { from: 'reviews', rep: [['<b>clear</b>', '<u>clear</u>']] } },
      { n: 'J', valid: false, why: 'A review without book', doc: { from: 'reviews', rep: [[' book="B07"', '']] } }
    ] }
  ] },

/* ======================================================= TP3 */
{ id: 'tp3', n: 3, title: 'XML Schema (XSD)', minutes: 90,
  goal: 'Use XML Schema to check data types, value ranges, patterns and references.',
  intro: '<p>An XML Schema is itself an XML document. It can say what a DTD cannot: <i>year is a year</i>, <i>copies is a whole number ≥ 0</i>, <i>an id looks like B07</i>…</p><p>As in TP2, each schema is tested on valid documents (must be accepted) and wrong documents (must be rejected).</p>',
  exercises: [
  { id: '3.1', type: 'xsd', pts: 5, title: 'Simple types for a book',
    task: '<p>Write the schema of a document whose root is <code>book</code>:</p><ul><li>attributes: <code>id</code> (type <code>xs:ID</code>, required), <code>year</code> (<code>xs:gYear</code>, required), <code>lang</code> (optional, one of <code>en</code>, <code>fr</code>, <code>ar</code>);</li><li>children, in this order: <code>title</code> (<code>xs:string</code>), <code>author</code> (<code>xs:string</code>, 1 to many), <code>price</code> (<code>xs:decimal</code>, with a required attribute <code>currency</code>), <code>copies</code> (<code>xs:nonNegativeInteger</code>).</li></ul><p>Tip: an element with text <b>and</b> an attribute uses <code>xs:simpleContent</code> with <code>xs:extension</code>.</p>',
    starter: '<?xml version="1.0" encoding="UTF-8"?>\n<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">\n\n  <xs:element name="book">\n    <!-- write the type of book here -->\n  </xs:element>\n\n</xs:schema>\n',
    tests: [
      { n: 'A', valid: true, why: 'A complete book', doc: { from: 'book' } },
      { n: 'B', valid: true, why: 'One author and no lang', doc: { from: 'book', rep: [[' lang="en"', ''], ['  <author>Peter Buneman</author>\n  <author>Dan Suciu</author>\n', '']] } },
      { n: 'C', valid: false, why: 'year = 19x9', doc: { from: 'book', rep: [['year="1999"', 'year="19x9"']] } },
      { n: 'D', valid: false, why: 'copies = -1', doc: { from: 'book', rep: [['<copies>2</copies>', '<copies>-1</copies>']] } },
      { n: 'E', valid: false, why: 'price = cheap', doc: { from: 'book', rep: [['>5100<', '>cheap<']] } },
      { n: 'F', valid: false, why: 'lang = de', doc: { from: 'book', rep: [['lang="en"', 'lang="de"']] } },
      { n: 'G', valid: false, why: 'No author', doc: { from: 'book', rep: [['  <author>Serge Abiteboul</author>\n  <author>Peter Buneman</author>\n  <author>Dan Suciu</author>\n', '']] } },
      { n: 'H', valid: false, why: 'price without currency', doc: { from: 'book', rep: [[' currency="DZD"', '']] } },
      { n: 'I', valid: false, why: 'copies before price', doc: { from: 'book', rep: [['  <price currency="DZD">5100</price>\n  <copies>2</copies>', '  <copies>2</copies>\n  <price currency="DZD">5100</price>']] } }
    ] },

  { id: '3.2', type: 'xsd', pts: 4, title: 'Your own simple types',
    task: '<p>Write the schema of a <code>members</code> list (one or more <code>member</code>). Declare <b>named simple types</b> with <code>xs:restriction</code>:</p><ul><li><code>MemberId</code>: the letter M followed by exactly 2 digits (pattern);</li><li><code>MemberKind</code>: <code>student</code> or <code>teacher</code> (enumeration);</li><li><code>NameType</code>: a string of 2 to 40 characters;</li><li><code>Email</code>: something@something.xx (pattern, use <code>[^@\\s]+@[^@\\s]+\\.[a-z]{2,}</code>).</li></ul><p>A <code>member</code> has the attributes <code>id</code> (<code>MemberId</code>, required) and <code>type</code> (<code>MemberKind</code>, required), and the children <code>name</code> (<code>NameType</code>), an optional <code>email</code> (<code>Email</code>) and an optional <code>maxLoans</code> (whole number from 1 to 10).</p>',
    starter: '<?xml version="1.0" encoding="UTF-8"?>\n<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">\n\n  <xs:simpleType name="MemberId">\n    <!-- restriction here -->\n  </xs:simpleType>\n\n  <xs:element name="members">\n    <!-- ... -->\n  </xs:element>\n\n</xs:schema>\n',
    checks: [
      { t: 'Named type MemberId', re: '<xs:simpleType\\s+name=["\']MemberId["\']' },
      { t: 'Named type MemberKind', re: '<xs:simpleType\\s+name=["\']MemberKind["\']' },
      { t: 'Named type NameType', re: '<xs:simpleType\\s+name=["\']NameType["\']' },
      { t: 'Named type Email', re: '<xs:simpleType\\s+name=["\']Email["\']' }
    ],
    tests: [
      { n: 'A', valid: true, why: 'Three correct members', doc: { from: 'members' } },
      { n: 'B', valid: true, why: 'maxLoans = 10', doc: { from: 'members', rep: [['<maxLoans>5</maxLoans>', '<maxLoans>10</maxLoans>']] } },
      { n: 'C', valid: false, why: 'id = X01', doc: { from: 'members', rep: [['id="M01"', 'id="X01"']] } },
      { n: 'D', valid: false, why: 'id = M1 (one digit)', doc: { from: 'members', rep: [['id="M05"', 'id="M5"']] } },
      { n: 'E', valid: false, why: 'type = admin', doc: { from: 'members', rep: [['type="student"', 'type="admin"']] } },
      { n: 'F', valid: false, why: 'email without @', doc: { from: 'members', rep: [['amine.benali@etu.example.dz', 'amine.benali.etu.example.dz']] } },
      { n: 'G', valid: false, why: 'maxLoans = 0', doc: { from: 'members', rep: [['<maxLoans>5</maxLoans>', '<maxLoans>0</maxLoans>']] } },
      { n: 'H', valid: false, why: 'maxLoans = 11', doc: { from: 'members', rep: [['<maxLoans>5</maxLoans>', '<maxLoans>11</maxLoans>']] } },
      { n: 'I', valid: false, why: 'A name of one letter', doc: { from: 'members', rep: [['<name>Karim Mansouri</name>', '<name>K</name>']] } }
    ] },

  { id: '3.3', type: 'xsd', pts: 6, title: 'Schema of the whole library',
    task: '<p>Write the schema of the library document. Use two <b>named complex types</b>, <code>BookType</code> and <code>LoanType</code>.</p><ul><li><code>library</code>: <code>books</code>, <code>members</code>, <code>loans</code> in this order; <code>name</code> required, <code>city</code> optional;</li><li><code>book</code>: <code>id</code> = B + 2 digits, <code>year</code> = <code>xs:gYear</code>, <code>lang</code> = en/fr/ar (optional, default en); children as in TP2; <code>price</code> = decimal ≥ 0 with <code>currency</code>; <code>copies</code> = <code>xs:nonNegativeInteger</code>;</li><li><code>member</code>: <code>id</code> = M + 2 digits, <code>type</code> = student/teacher, <code>name</code>, optional <code>email</code>;</li><li><code>loan</code>: empty; <code>book</code>, <code>member</code> and <code>out</code> required; <code>back</code> optional; <code>out</code> and <code>back</code> are <code>xs:date</code> (YYYY-MM-DD).</li></ul>',
    starter: '<?xml version="1.0" encoding="UTF-8"?>\n<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">\n\n  <xs:complexType name="BookType">\n    <!-- ... -->\n  </xs:complexType>\n\n  <xs:complexType name="LoanType">\n    <!-- ... -->\n  </xs:complexType>\n\n  <xs:element name="library">\n    <!-- ... -->\n  </xs:element>\n\n</xs:schema>\n',
    checks: [
      { t: 'Named complex type BookType, used for book', re: '<xs:complexType\\s+name=["\']BookType["\'][\\s\\S]*type=["\'](\\w+:)?BookType["\']|type=["\'](\\w+:)?BookType["\'][\\s\\S]*<xs:complexType\\s+name=["\']BookType["\']' },
      { t: 'Named complex type LoanType, used for loan', re: '<xs:complexType\\s+name=["\']LoanType["\'][\\s\\S]*type=["\'](\\w+:)?LoanType["\']|type=["\'](\\w+:)?LoanType["\'][\\s\\S]*<xs:complexType\\s+name=["\']LoanType["\']' }
    ],
    tests: [
      { n: 'A', valid: true, why: 'The reference library', doc: { from: 'library' } },
      { n: 'B', valid: true, why: 'A small library with no loans', doc: { from: 'small' } },
      { n: 'C', valid: false, why: 'A date written 15/01/2027', doc: { from: 'library', rep: [['out="2027-01-15"', 'out="15/01/2027"']] } },
      { n: 'D', valid: false, why: 'copies = two', doc: { from: 'library', rep: [['<copies>5</copies>', '<copies>two</copies>']] } },
      { n: 'E', valid: false, why: 'A book id BK1', doc: { from: 'library', rep: [['id="B11"', 'id="BK1"']] } },
      { n: 'F', valid: false, why: 'A loan without out', doc: { from: 'library', rep: [['<loan book="B07" member="M02" out="2027-02-10"/>', '<loan book="B07" member="M02"/>']] } },
      { n: 'G', valid: false, why: 'A member of type admin', doc: { from: 'library', rep: [['type="teacher"', 'type="admin"']] } },
      { n: 'H', valid: false, why: 'A negative price', doc: { from: 'library', rep: [['>2600<', '>-5<']] } },
      { n: 'I', valid: false, why: 'A member id M7', doc: { from: 'library', rep: [['id="M05"', 'id="M7"']] } },
      { n: 'J', valid: false, why: 'The year 20x3', doc: { from: 'library', rep: [['id="B11" year="2003"', 'id="B11" year="20x3"']] } }
    ] },

  { id: '3.4', type: 'xsd', pts: 3, title: 'Keys and references',
    task: '<p>Start from your schema of 3.3 (button <b>Copy from 3.3</b>). Inside the declaration of <code>library</code>, add:</p><ul><li>an <code>xs:key</code> named <code>bookKey</code> on the <code>id</code> of the books, and an <code>xs:key</code> named <code>memberKey</code> on the <code>id</code> of the members;</li><li>two <code>xs:keyref</code>: the <code>book</code> of a loan refers to <code>bookKey</code>, the <code>member</code> of a loan refers to <code>memberKey</code>.</li></ul>',
    starter: '<!-- Click "Copy from 3.3", then add xs:key and xs:keyref inside the element library -->\n',
    checks: [
      { t: 'Two xs:key', re: '<xs:key\\s[\\s\\S]*<xs:key\\s' },
      { t: 'Two xs:keyref', re: '<xs:keyref\\s[\\s\\S]*<xs:keyref\\s' }
    ],
    tests: [
      { n: 'A', valid: true, why: 'The reference library', doc: { from: 'library' } },
      { n: 'B', valid: false, why: 'Two books with the id B01', doc: { from: 'library', rep: [['id="B02"', 'id="B01"']] } },
      { n: 'C', valid: false, why: 'A loan to the book B99', doc: { from: 'library', rep: [['book="B03"', 'book="B99"']] } },
      { n: 'D', valid: false, why: 'A loan by the member M09', doc: { from: 'library', rep: [['member="M03"', 'member="M09"']] } },
      { n: 'E', valid: false, why: 'Two members with the id M01', doc: { from: 'library', rep: [['id="M02"', 'id="M01"'], ['member="M02"', 'member="M01"']] } }
    ] },

  { id: '3.5', type: 'text', pts: 2, title: 'DTD or XSD?',
    task: '<p>Give <b>three differences</b> between a DTD and an XML Schema. For each one, give an example taken from the library.</p>' },

  { id: '3.6', type: 'xsd', pts: 2, challenge: true, title: 'Challenge: type extension and choice',
    task: '<p class="chal">⭐ <b>Challenge</b> · bonus points: your mark can reach 20 with it, never more. Do it when the other exercises are finished.</p>' + '<p>Write the schema of <code>people.xml</code>:</p><pre>' + escH(PPL_OK) + '</pre><p>Rules:</p><ul><li>a named complex type <code>PersonType</code>: a required attribute <code>id</code> (M + 2 digits), a <code>name</code>, then <b>either</b> an <code>email</code> <b>or</b> a <code>phone</code> (<code>xs:choice</code>); a phone is <code>+213</code> followed by 9 digits;</li><li><code>StudentType</code> <b>extends</b> <code>PersonType</code> (<code>xs:extension</code>) and adds a <code>level</code>: L1, L2, L3, M1 or M2;</li><li><code>TeacherType</code> extends <code>PersonType</code> and adds an <code>office</code> (text);</li><li><code>people</code> contains <code>student</code> and <code>teacher</code> elements, <b>in any order</b>, at least one.</li></ul>',
    starter: '<?xml version="1.0" encoding="UTF-8"?>\n<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">\n\n  <xs:complexType name="PersonType">\n    <!-- ... -->\n  </xs:complexType>\n\n</xs:schema>\n',
    checks: [
      { t: 'Named type PersonType', re: '<xs:complexType\\s+name=["\']PersonType["\']' },
      { t: 'Uses xs:extension with base PersonType', re: '<xs:extension\\s+base=["\']PersonType["\']' },
      { t: 'Uses xs:choice', re: '<xs:choice' }
    ],
    tests: [
      { n: 'A', valid: true, why: 'Two students and a teacher, mixed order', doc: { from: 'people' } },
      { n: 'B', valid: true, why: 'A teacher with an email instead of a phone', doc: { from: 'people', rep: [['<phone>+213000000011</phone>', '<email>n.kaci@example.dz</email>']] } },
      { n: 'C', valid: false, why: 'A student with email AND phone', doc: { from: 'people', rep: [['<email>amine.benali@etu.example.dz</email>', '<email>amine.benali@etu.example.dz</email>\n    <phone>+213000000033</phone>']] } },
      { n: 'D', valid: false, why: 'A teacher with neither email nor phone', doc: { from: 'people', rep: [['<phone>+213000000011</phone>\n    ', '']] } },
      { n: 'E', valid: false, why: 'phone = 0000000022', doc: { from: 'people', rep: [['+213000000022', '0000000022']] } },
      { n: 'F', valid: false, why: 'level = L4', doc: { from: 'people', rep: [['<level>M1</level>', '<level>L4</level>']] } },
      { n: 'G', valid: false, why: 'A teacher with a level instead of an office', doc: { from: 'people', rep: [['<office>B12</office>', '<level>L3</level>']] } },
      { n: 'H', valid: false, why: 'A student without id', doc: { from: 'people', rep: [[' id="M02"', '']] } },
      { n: 'I', valid: false, why: 'level before name', doc: { from: 'people', rep: [['<name>Sara Haddad</name>\n    <phone>+213000000022</phone>\n    <level>M1</level>', '<level>M1</level>\n    <name>Sara Haddad</name>\n    <phone>+213000000022</phone>']] } }
    ] }
  ] },

/* ======================================================= TP4 */
{ id: 'tp4', n: 4, title: 'XPath and XQuery', minutes: 90,
  goal: 'Query the library: paths, predicates, functions, joins, then FLWOR expressions that build new XML.',
  intro: '<p>All the questions use the <b>reference library</b> (button <b>library.xml</b> above the editor). The result of your query is shown under the editor.</p><p>A query is correct when it returns <b>exactly</b> the expected items, in the right order. When you return elements, <code>title</code> elements or their text are both accepted for the XPath part.</p><p>Note: in this engine, <code>order by</code> takes <b>one</b> sort key.</p>',
  exercises: [
  { id: '4.1', type: 'query', lang: 'xpath', pts: 1.5, title: 'All the titles', task: '<p>The titles of all the books.</p>', starter: '', expect: { n: 11, mode: 'both', h: ["4506f44cf82aacc5cad2b4c5", "b506c14a4d49ed0b4bb13f70"] } },
  { id: '4.2', type: 'query', lang: 'xpath', pts: 1.5, title: 'Counting', task: '<p>The number of members who are students (one number).</p>', starter: '', expect: { n: 1, mode: 'both', h: ["4e07408562bedb8b60ce05c1", "4e07408562bedb8b60ce05c1"] } },
  { id: '4.3', type: 'query', lang: 'xpath', pts: 1.5, title: 'Predicate on an attribute', task: '<p>The titles of the books published <b>after</b> 2010 (2010 excluded).</p>', starter: '', expect: { n: 6, mode: 'both', h: ["964087edb2b9d135331ccc2d", "83b43636aef17316581ddb7a"] } },
  { id: '4.4', type: 'query', lang: 'xpath', pts: 1.5, title: 'Two conditions', task: '<p>The titles of the books of the category <code>XML</code> that cost <b>less than</b> 3500 DZD.</p>', starter: '', expect: { n: 3, mode: 'both', h: ["9ee10aec0ee51a1db1125a8b", "f016f33c0f07175930987d63"] } },
  { id: '4.5', type: 'query', lang: 'xpath', pts: 1.5, title: 'Position', task: '<p>The title of the <b>last</b> book of the list.</p>', starter: '', expect: { n: 1, mode: 'both', h: ["209b078c03247ebba0f09a28", "1c940d57068fc214e644fd9c"] } },
  { id: '4.6', type: 'query', lang: 'xpath', pts: 1.5, title: 'Aggregate function', task: '<p>The total number of copies in the library (one number).</p>', starter: '', expect: { n: 1, mode: 'both', h: ["535fa30d7e25dd8a49f15367", "535fa30d7e25dd8a49f15367"] } },
  { id: '4.7', type: 'query', lang: 'xpath', pts: 1.5, title: 'Counting children', task: '<p>The titles of the books written by <b>more than one</b> author.</p>', starter: '', expect: { n: 4, mode: 'both', h: ["89d8c88eca3f5cadf5a8c1ad", "d28612d87c8a57f0284892e1"] } },
  { id: '4.8', type: 'query', lang: 'xpath', pts: 1.5, title: 'A join in XPath', task: '<p>The titles of the books borrowed by the member <code>M01</code> (any order).</p><p>Tip: a loan only holds the <i>id</i> of the book.</p>', starter: '', expect: { n: 2, mode: 'both', unordered: true, h: ["42d159a4dfc43fada38541d2", "e66720c357f527f1d3baf927"] } },
  { id: '4.9', type: 'query', lang: 'xquery', pts: 2, title: 'FLWOR: sort and build', task: '<p>For each book of the category <code>XML</code>, sorted by price (cheapest first), return:</p><pre>&lt;item price="PRICE"&gt;TITLE&lt;/item&gt;</pre><p>Tip: compare prices as numbers with <code>number()</code>.</p>', starter: 'for $b in //book\n', expect: { n: 6, mode: 'canon', h: ["9b95315564a280796cbfb9a5"] } },
  { id: '4.10', type: 'query', lang: 'xquery', pts: 2, title: 'Grouping', task: '<p>For each category, in alphabetical order, return:</p><pre>&lt;category name="NAME" books="NUMBER OF BOOKS"/&gt;</pre><p>Tip: <code>distinct-values()</code>.</p>', starter: '', expect: { n: 3, mode: 'canon', h: ["4ae0a092cefb2b2088891ee8"] } },
  { id: '4.11', type: 'query', lang: 'xquery', pts: 2, title: 'A join in XQuery', task: '<p>For each loan <b>not returned yet</b> (no <code>back</code> attribute), in document order, return:</p><pre>&lt;late book="TITLE OF THE BOOK" member="NAME OF THE MEMBER" since="OUT DATE"/&gt;</pre>', starter: '', expect: { n: 3, mode: 'canon', h: ["d7fee42094d26f175014ea09"] } },
  { id: '4.12', type: 'query', lang: 'xquery', pts: 2, title: 'Build HTML', task: '<p>Return <b>one</b> HTML list <code>&lt;ul&gt;</code> with one <code>&lt;li&gt;</code> per book that has <b>no copies left</b>, giving its title (document order).</p>', starter: '<ul>{\n\n}</ul>\n', expect: { n: 1, mode: 'canon', h: ["8ff1e16d6547e91c08104697"] } },
  { id: '4.13', type: 'query', lang: 'xquery', pts: 2, challenge: true, title: 'Challenge: one line per member', task: '<p class="chal">⭐ <b>Challenge</b> · bonus points: your mark can reach 20 with it, never more. Do it when the other exercises are finished.</p>' + '<p>For each member who has <b>at least one loan</b>, sorted by name, return:</p><pre>&lt;member name="NAME" loans="NUMBER OF LOANS" late="LOANS NOT RETURNED"/&gt;</pre><p>Tip: <code>let</code> keeps the loans of the member in a variable.</p>', starter: '', expect: { n: 4, mode: 'canon', h: ["a215628297b47139daa091b5"] } }
  ] },

/* ======================================================= TP5 */
{ id: 'tp5', n: 5, title: 'XSLT: from XML to a web page', minutes: 90,
  goal: 'Transform the library document into a web page with XSLT 1.0: templates, loops, sorting, conditions.',
  intro: '<p>You write <b>one stylesheet</b> that grows from exercise to exercise. Each exercise starts with the button <b>Copy from the previous exercise</b>. The page produced by your stylesheet is shown in the preview.</p><p>The input is always the reference library (<b>library.xml</b>).</p>',
  exercises: [
  { id: '5.1', type: 'xslt', pts: 3, title: 'The page', task: '<p>Write a stylesheet that produces an HTML page:</p><ul><li>the <code>&lt;title&gt;</code> of the page and an <code>&lt;h1&gt;</code> contain the name of the library;</li><li>a paragraph <code>&lt;p&gt;</code> gives the city: <code>City: Algiers</code>.</li></ul><p>Both values must come from the XML (<code>xsl:value-of</code>), not be typed by hand.</p>',
    starter: '<?xml version="1.0" encoding="UTF-8"?>\n<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform">\n  <xsl:output method="html" indent="yes"/>\n\n  <xsl:template match="/">\n    <html>\n      <head><title></title></head>\n      <body>\n      </body>\n    </html>\n  </xsl:template>\n\n</xsl:stylesheet>\n',
    checks: [
      { t: 'title = the library name', x: "normalize-space(//title) = 'Central Library'" },
      { t: 'h1 = the library name', x: "normalize-space(//h1) = 'Central Library'" },
      { t: 'A paragraph gives the city', x: "count(//p[contains(., 'Algiers')]) >= 1" },
      { t: 'The values come from the XML (xsl:value-of)', re: '<xsl:value-of\\s+select=["\'][^"\']*@name' }
    ] },
  { id: '5.2', type: 'xslt', pts: 4, title: 'The table of books', copyFrom: '5.1', task: '<p>Add a <code>&lt;table&gt;</code> with a header row (<code>&lt;th&gt;</code>: Title, Authors, Year, Price) and <b>one row per book</b>, in document order. The authors are separated by a comma and a space: <code>Serge Abiteboul, Peter Buneman, Dan Suciu</code>.</p><p>Tip: <code>position()</code> and <code>last()</code>.</p>',
    starter: '',
    checks: [
      { t: 'A header row with at least 4 th', x: "count(//table//th) >= 4" },
      { t: 'One row per book (11)', x: "count(//table//tr[td]) = 11" },
      { t: 'Row 1: Learning XML', x: "normalize-space((//table//tr[td])[1]/td[1]) = 'Learning XML'" },
      { t: 'Row 5: the 3 authors separated by ", "', x: "normalize-space((//table//tr[td])[5]/td[2]) = 'Serge Abiteboul, Peter Buneman, Dan Suciu'" },
      { t: 'Year and price are shown', x: "normalize-space((//table//tr[td])[1]/td[3]) = '2003' and contains((//table//tr[td])[1]/td[4], '3200')" }
    ] },
  { id: '5.3', type: 'xslt', pts: 3, title: 'Sorting', copyFrom: '5.2', task: '<p>Sort the rows of the table by year, the <b>newest first</b> (<code>xsl:sort</code>, numbers).</p>',
    starter: '',
    checks: [
      { t: 'Still 11 rows', x: "count(//table//tr[td]) = 11" },
      { t: 'First row: the book of 2020', x: "normalize-space((//table//tr[td])[1]/td[1]) = 'JavaScript: The Definitive Guide'" },
      { t: 'Last row: the book of 1999', x: "normalize-space((//table//tr[td])[last()]/td[1]) = 'Data on the Web'" },
      { t: 'xsl:sort is used', re: '<xsl:sort\\s' }
    ] },
  { id: '5.4', type: 'xslt', pts: 4, title: 'Conditions', copyFrom: '5.3', task: '<p>Add a column <b>Status</b>:</p><ul><li>when <code>copies = 0</code>: the cell says <code>Not available</code> and the row gets <code>class="out"</code>;</li><li>otherwise the cell says <code>Available (N)</code>, N being the number of copies.</li></ul><p>Also give <code>class="high"</code> to the price cell when the price is <b>more than 4000</b>.</p><p>Tip: <code>xsl:choose</code>, <code>xsl:if</code> and <code>xsl:attribute</code>.</p>',
    starter: '',
    checks: [
      { t: 'Two rows with class="out"', x: "count(//tr[@class = 'out']) = 2" },
      { t: 'They say Not available', x: "count(//tr[@class = 'out'][td[contains(., 'Not available')]]) = 2" },
      { t: 'The 9 other books say Available (N)', x: "count(//td[starts-with(normalize-space(.), 'Available (')]) = 9" },
      { t: 'The book of 2020 says Available (2)', x: "count(//tr[td[normalize-space(.) = 'JavaScript: The Definitive Guide']]/td[normalize-space(.) = 'Available (2)']) = 1" },
      { t: 'Five price cells with class="high"', x: "count(//td[@class = 'high']) = 5" }
    ] },
  { id: '5.5', type: 'xslt', pts: 3, title: 'Templates for the members', copyFrom: '5.4', task: '<p>Under the table, add <code>&lt;ul id="members"&gt;</code> with one <code>&lt;li&gt;</code> per member. The <code>&lt;li&gt;</code> must be produced by a <b>separate template</b> <code>match="member"</code>, called with <code>xsl:apply-templates</code>.</p><ul><li>The name of a teacher is in bold (<code>&lt;b&gt;</code>).</li><li>After the name, the number of loans of the member: <code>Amine Benali (2 loans)</code>.</li></ul><p>Tip: <code>count(//loan[@member = current()/@id])</code>.</p>',
    starter: '',
    checks: [
      { t: 'A template match="member"', re: '<xsl:template\\s+match=["\']([^"\']*/)?member["\']' },
      { t: 'xsl:apply-templates is used', re: '<xsl:apply-templates\\s' },
      { t: 'Five li in ul#members', x: "count(//ul[@id = 'members']/li) = 5" },
      { t: 'The two teachers are in bold', x: "count(//ul[@id = 'members']/li/b) = 2 and count(//ul[@id = 'members']/li[b[contains(., 'Nadia Kaci')]]) = 1" },
      { t: 'Amine Benali (2 loans), Karim Mansouri (0 loans)', x: "count(//li[contains(., 'Amine Benali')][contains(., '(2 loans)')]) = 1 and count(//li[contains(., 'Karim Mansouri')][contains(., '(0 loans)')]) = 1" }
    ] },
  { id: '5.6', type: 'xslt', pts: 3, title: 'Statistics', copyFrom: '5.5', task: '<p>At the end of the page, add <code>&lt;p id="stats"&gt;</code> with:</p><pre>Books: 11 - Copies: 23 - Average price: 4018.18 DZD</pre><p>The three numbers must be <b>computed</b> (<code>count</code>, <code>sum</code>, <code>div</code>, <code>format-number</code> with <code>\'0.00\'</code>).</p>',
    starter: '',
    checks: [
      { t: 'p#stats exists', x: "count(//p[@id = 'stats']) = 1" },
      { t: 'Number of books: 11', x: "contains(//p[@id = 'stats'], '11')" },
      { t: 'Total of copies: 23', x: "contains(//p[@id = 'stats'], '23')" },
      { t: 'Average price: 4018.18', x: "contains(//p[@id = 'stats'], '4018.18')" },
      { t: 'The numbers are computed', re: 'count\\([\\s\\S]*sum\\([\\s\\S]*format-number\\(' }
    ] },

  { id: '5.7', type: 'xslt', pts: 2, challenge: true, title: 'Challenge: books per category', copyFrom: '5.6', task: '<p class="chal">⭐ <b>Challenge</b> · bonus points: your mark can reach 20 with it, never more. Do it when the other exercises are finished.</p>' + '<p>Under the statistics, add <code>&lt;table id="cats"&gt;</code> with a header row (Category, Books, Copies) and <b>one row per category</b>, in alphabetical order:</p><pre>Databases | 4 | 14\nWeb       | 1 | 2\nXML       | 6 | 7</pre><p>The category names must <b>not</b> be typed in the stylesheet: take each category once with <code>book[not(category = preceding-sibling::book/category)]</code>.</p>',
    starter: '',
    checks: [
      { t: 'table#cats has 3 rows of data', x: "count(//table[@id = 'cats']//tr[td]) = 3" },
      { t: 'Alphabetical order: Databases, Web, XML', x: "normalize-space(//table[@id = 'cats']//tr[td][1]/td[1]) = 'Databases' and normalize-space(//table[@id = 'cats']//tr[td][2]/td[1]) = 'Web' and normalize-space(//table[@id = 'cats']//tr[td][3]/td[1]) = 'XML'" },
      { t: 'Databases: 4 books, 14 copies', x: "normalize-space(//table[@id = 'cats']//tr[td][1]/td[2]) = '4' and normalize-space(//table[@id = 'cats']//tr[td][1]/td[3]) = '14'" },
      { t: 'Web: 1 book, 2 copies', x: "normalize-space(//table[@id = 'cats']//tr[td][2]/td[2]) = '1' and normalize-space(//table[@id = 'cats']//tr[td][2]/td[3]) = '2'" },
      { t: 'XML: 6 books, 7 copies', x: "normalize-space(//table[@id = 'cats']//tr[td][3]/td[2]) = '6' and normalize-space(//table[@id = 'cats']//tr[td][3]/td[3]) = '7'" },
      { t: 'The category names are not typed by hand', re: '>\\s*(Databases|Web)\\s*<|[\'"](Databases|Web)[\'"]', no: true }
    ] }
  ] }
  ]
};
})();
