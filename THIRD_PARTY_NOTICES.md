# Third-party notices

## o200k_base tokenizer (`src/vendor/o200k_base.js`)

A bundled JavaScript implementation of the OpenAI `o200k_base` byte-pair-encoding tokenizer
(the `gpt-tokenizer` project, MIT licensed). It is used only to *estimate* token counts locally;
no text is sent anywhere.

MIT License — Copyright (c) the gpt-tokenizer authors. Permission is hereby granted, free of
charge, to any person obtaining a copy of this software and associated documentation files, to deal
in the Software without restriction, including without limitation the rights to use, copy, modify,
merge, publish, distribute, sublicense, and/or sell copies of the Software, subject to the
following conditions: the above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT
WARRANTY OF ANY KIND.

## Fonts: Mona Sans and Geist Mono (`src/fonts/`, embedded in `src/content/fonts.js`)

Zen bundles two typefaces so it never loads fonts from the network. They are used under the names
"Zen Sans" and "Zen Mono" so they never collide with a website's own fonts. `src/content/fonts.js` is
generated from the `.woff2` files by `scripts/embed-fonts.mjs` and registers them on the page with the
FontFace API, for Zen's in-page interface only.

- **Mona Sans** — Copyright (c) 2023 GitHub, Inc. (https://github.com/github/mona-sans)
- **Geist Mono** — Copyright (c) 2023 Vercel, in collaboration with basement.studio (https://github.com/vercel/geist-font)

Both are licensed under the SIL Open Font License, Version 1.1 (https://openfontlicense.org).
The fonts may be used, studied, modified and redistributed freely, including bundled with software,
provided they are not sold by themselves, the copyright notice and licence travel with them, and
modified versions do not use the Reserved Font Names. The full licence text is at the address above.
