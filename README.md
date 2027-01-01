# qrit

Your code is a metro pass. Swap socials before the doors close.

qrit gives you one QR code for all your social profiles, with a scanner right above it. Every code you
scan is saved on your phone, so you can follow people later, even if you scanned with no signal.

**Try it:** [newmood.github.io/qrit](https://newmood.github.io/qrit/)

Screenshots: [home](preview/app-home.png), [history](preview/app-history.png),
[settings](preview/app-settings.png), [landing page](preview/landing-desktop.png).

## Features

- One code for Instagram, Facebook, Threads, Snapchat, TikTok, X, Bluesky, LinkedIn, GitHub, Telegram and WhatsApp.
- Switch any profile on or off and the code updates right away.
- Anyone can scan your code with their normal camera. No app needed on their side.
- Scans are saved to a history you can search, grouped by day.
- Share your pass as an image and link, or save it as a lock-screen wallpaper.
- Print it as a badge for events: two designs, light or dark, as an ID card (54 × 86 mm) or A6 PDF.
- Works offline and installs to the home screen on Android and iPhone.
- No account and no server. Your usernames and scans stay on your phone.

## How it works

Your QR code holds a link like `https://newmood.github.io/qrit/#n=Alice&ig=alice&tt=alice99`.
Opening it shows that person's profiles. Everything after `#` stays in the browser and is never sent
to a server, so qrit doesn't need a backend.

## Run it locally

```sh
npm run serve    # http://localhost:8080
npm test         # unit tests
npm install      # once, for the browser tests below
npm run e2e      # browser tests with a fake camera (needs Google Chrome)
```

The camera only works over HTTPS or on `localhost`.

## License

qrit is released under the [MIT License](LICENSE). Bundled third-party files keep their own licenses:

- `app/vendor/qrcode.js`: QR Code Generator by Kazuhiko Arase, MIT.
- `app/vendor/jsQR.js`: jsQR by Cosmo Wolfe, Apache-2.0 (`app/vendor/jsQR.LICENSE`).
- `app/fonts/`: Barlow, Barlow Condensed and Instrument Serif, SIL Open Font License (`app/fonts/OFL.txt`).
- `app/glyphs.js`: platform logos from Simple Icons, CC0.

Instagram, Facebook, Threads, Snapchat, TikTok, X, Bluesky, LinkedIn, GitHub, Telegram and WhatsApp names and logos are trademarks of their owners.
qrit is not affiliated with or endorsed by any of them.
