# Noto Sans SC subset

Used only at build time to draw Chinese text on social cards (`scripts/seo/card.tsx`); never served.
Latin text uses Takumi's built-in Geist, so these files hold no ASCII.

- Source: `NotoSansSC[wght].ttf` from https://github.com/google/fonts/tree/main/ofl/notosanssc (SIL OFL 1.1, see `OFL.txt`)
- `chars.txt`: the 3,500 level-1 characters of 通用规范汉字表, CJK punctuation (U+3000–303F), full-width forms (U+FF01–FF5E) and “”‘’—…·–
- Built once with fontTools:

```sh
fonttools varLib.instancer 'NotoSansSC[wght].ttf' wght=400 -o NotoSansSC-400.ttf
fonttools subset NotoSansSC-400.ttf --text-file=chars.txt --flavor=woff2 --layout-features='*' --output-file=NotoSansSC-Regular.woff2
# same with wght=700 → NotoSansSC-Bold.woff2
```

The build fails if card text needs a character outside `chars.txt`; extend the list and rebuild the subset.
