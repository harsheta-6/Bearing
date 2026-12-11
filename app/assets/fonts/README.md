# Print fonts

Static print instances of Figtree 400/700 and Fraunces 650 are generated from the locked Fontsource Variable 5.3.1 packages used by the frontend. Fraunces retains SOFT 100 and WONK 1. The adjacent SIL Open Font License files accompany the bundled fonts.

Normal application setup uses these TTF files directly. Maintainers can regenerate them with `python -m scripts.bundle_pdf_fonts` after installing the optional fonttools/brotli tools documented in that script. PDF fonts are embedded; PDF generation makes no external font requests. These Latin print subsets do not cover every writing system. A nickname containing unavailable glyphs is omitted with an explicit note, while the app retains its original value.
