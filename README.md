# qrit

One QR code for all your socials, plus a scanner that keeps every code you scan.
A static site and installable web app (PWA). No backend.

| App | History | Settings | Landing page |
| --- | --- | --- | --- |
| ![App home](preview/app-home.png) | ![History](preview/app-history.png) | ![Settings](preview/app-settings.png) | ![Landing page](preview/landing-phone.png) |

More screenshots are in [`preview/`](preview/).

## Layout

| URL | What it is | Files |
| --- | --- | --- |
| `newmood.github.io/qrit/` | Landing page. When opened from a qrit code (`#ig=…`), it shows that person's profiles instead. | `index.html`, `landing.css`, `landing.js` |
| `newmood.github.io/qrit/app/` | The app: scanner on top, your pass below, menu with History and Settings. | `app/` |

Inside `app/`: `core.js` (platforms, QR link, decoding scans), `store.js` (localStorage),
`scanner.js` (camera; BarcodeDetector with a jsQR fallback for iPhone), `app.js` (UI),
`theme.css` (Transit colours, fonts, ticket shape; also used by the landing page), `sw.js` (offline cache),
`logo.svg` (the logo used everywhere: favicon, app, landing page).

## How it works

- Your QR encodes a link like `https://newmood.github.io/qrit/#n=Alice&ig=alice&tt=alice99`.
  Only platforms with a username that are switched on are included.
- Anyone scanning it with a normal camera lands on the profile view of the landing page.
  The part after `#` is never sent to a server.
- Scanning inside the app saves the result on the phone, even with no signal.

## Adding the teaser video

Create a `media/` folder and put the video at `media/teaser.mp4` (H.264 MP4 plays everywhere) and, optionally, a still frame at
`media/teaser-poster.jpg`. Until the file exists, the page shows a "Teaser coming soon" panel.
GitHub Pages serves files up to 100 MB, but keep it small (under ~10 MB) so it loads quickly on phones.

## Deploy to newmood.github.io/qrit

1. Create a GitHub repo named `qrit` under the `newmood` account and push this folder.
2. Repo Settings → Pages → Deploy from branch → `main`, folder `/ (root)`.
3. Open `https://newmood.github.io/qrit/` on a phone.

When you change anything in `app/`, bump `VERSION` in `app/sw.js`, or installed apps keep the old copy.

## Develop

```sh
npm install      # only needed for the browser tests
npm run serve    # http://localhost:8080 (camera works on localhost)
npm test         # unit tests for app/core.js
npm run e2e      # browser tests with a fake camera (needs Google Chrome)
npm run icons    # regenerate app/logo.svg and app/icons/ from tools/logo.mjs (needs Chrome)
```

To try it on a phone you need HTTPS for camera access, so use the GitHub Pages URL or a tunnel.
`preview/` holds screenshots of the real app. The landing page also uses `preview/app-home.png` and
`preview/app-history.png` in its hero.

The logo is drawn as block letters on a grid, like QR code modules. To change it, edit the letter
shapes in `tools/logo.mjs` and run `npm run icons`.

## License

qrit's own code is under the [MIT License](LICENSE). The bundled third-party files keep their own licenses:

- `app/vendor/qrcode.js`: QR Code Generator by Kazuhiko Arase, MIT.
- `app/vendor/jsQR.js`: jsQR by Cosmo Wolfe, Apache-2.0 (`app/vendor/jsQR.LICENSE`).
- `app/fonts/`: Barlow, Barlow Condensed and Instrument Serif, SIL Open Font License (`app/fonts/OFL.txt`).
- `app/glyphs.js`: platform logos from Simple Icons, CC0. LinkedIn drawn by hand.

Instagram, Snapchat, TikTok, X, LinkedIn, Telegram and WhatsApp names and logos are trademarks of their owners.
qrit is not affiliated with or endorsed by any of them.
