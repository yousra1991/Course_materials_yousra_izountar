# Libraries used by the SSD labs

Copied unchanged from npm (only the source-map comment removed from the MIT bundles), so the pages work without an outside CDN.

| Folder / file | Package | Version | Licence | Use |
| --- | --- | --- | --- | --- |
| `libxml2/` | libxml2-wasm | 0.7.2 | MIT (libxml2: MIT, see `LICENSE.libxml2`) | parsing, well-formedness, DTD and XSD validation |
| `fontoxpath.js` | fontoxpath | 3.34.0 | MIT | XPath 3.1 and XQuery 3.1 |
| `prsc.js`, `xspattern.js`, `whynot.js` | prsc 4.0.0, xspattern 3.1.0, whynot 5.0.0 | | MIT | dependencies of fontoxpath |
| `xslt/xslt-processor.mjs` | xslt-processor | 5.1.3 | LGPL-3.0 (see `xslt/LICENSE`) | XSLT 1.0 (Chrome is removing its own XSLT engine) |
| `codemirror/` | codemirror | 5.65.16 | MIT | code editor |
| `qrcode.js` | qrcode-generator | 1.4.4 | MIT (Kazuhiko Arase, licence in the file header) | QR code on the attendance screen |
