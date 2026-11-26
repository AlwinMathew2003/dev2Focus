This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## Desktop break buddy

When a focus session ends, a small dog sits at the side of every connected
screen, wags its tail, tells you to take a break in a speech bubble, and then
runs away. This runs outside the browser:

```bash
npm run desktop
```

That command starts the Next.js dev server and the Electron overlay together.
Use `npm run overlay` if the web app is already running. The overlay listens on
`127.0.0.1:43219` and can be previewed from the app's Settings panel.

The dog's wagging and running animations are sprite sheets in
`electron/assets/`. They are generated from the source artwork by
`electron/scripts/build-dog-sprites.py`; rerun that script after changing the
source images.

On Linux with Wayland the overlay runs through XWayland so it can cover every
monitor and stay above other windows; make sure XWayland is installed.

## Desktop downloads and releases

The home page includes installation notes for Linux, Windows, and macOS. To
build installers locally on the matching operating system, run one of:

```bash
npm run dist:linux # Linux AppImage
npm run dist:win   # Windows installer (.exe)
npm run dist:mac   # macOS disk images (.dmg), Intel and Apple silicon
```

Desktop installers are built and attached to GitHub Releases when a `v*` tag is
pushed. To publish a version, update the version in `package.json`, commit the
change, then push a matching tag (for example `v0.1.1`). The builds run on native
Linux, Windows, and macOS GitHub Actions runners. The Windows and macOS builds
are currently unsigned; Windows SmartScreen or macOS Gatekeeper may show a
first-run warning.

The Linux AppImage selects X11 automatically. XWayland must be installed and
available in the session; it is required for the always-on-top, multi-monitor
break overlay under Wayland. You should not need to pass
`--ozone-platform=x11` manually.

## Local data

All user details and timing chart data are stored in a dedicated folder for the
desktop app.

- **Web build:** uses IndexedDB (with a one-time migration from `localStorage`).
- **Desktop app (Electron):** uses a **dedicated `data/` folder** inside
  Electron's writable per-user application data directory. The folder is
  separate from the installed app, so upgrades do not replace it. Settings
  shows the folder path and has an **Open data folder** button. It contains:

  ```
  data/
    settings.json
    completed_sessions.json
    focus_sessions.json
    tasks.json
    task_tags.json
  ```

  Existing desktop data in `localStorage` is migrated into these files the
  first time the updated app runs. Browser builds continue to use IndexedDB.

In both cases data stays in the local app profile and is not synced to an
account or server.

## Linux rendering

The desktop app uses software rendering by default on Linux. Chromium's GPU
process can fail to start on Linux/XWayland (especially without a usable GPU)
and Chromium then aborts the whole app with `GPU process isn't usable.
Goodbye.` The timer and the sprite-sheet overlay are light enough that software
rendering is smoother and more reliable.

If your machine has a working GPU and you want hardware acceleration back:

```bash
POMODORO_HARDWARE_ACCELERATION=1 npm run overlay
# or, for the packaged app:
POMODORO_HARDWARE_ACCELERATION=1 ./Pomodoro\ Timer-0.1.0.AppImage
```

You can also force software rendering explicitly:

```bash
POMODORO_SOFTWARE_RENDERING=1 npm run overlay
# or, for the packaged app:
./Pomodoro\ Timer-0.1.0.AppImage --software-rendering
```

You can start editing the page by modifying `src/app/page.tsx`. The page
auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
