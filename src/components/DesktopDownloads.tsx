const RELEASE_DOWNLOAD_URL =
  "https://github.com/AlwinMathew2003/do_it_now_promodoro_timer/releases/latest/download/v0.1.0";

const platforms = [
  {
    name: "Linux",
    asset: ".AppImage · 64-bit",
    downloads: [
      {
        label: "Download for Linux",
        fileName: "Pomodoro-Timer-linux-x64.AppImage",
      },
    ],
    instructions: [
      "Allow the AppImage to run in the file's Properties, or run chmod +x <downloaded-file>.AppImage, then open it.",
      "On Wayland, XWayland is required for the multi-monitor break overlay.",
    ],
  },
  {
    name: "Windows",
    asset: "Installer · 64-bit",
    downloads: [
      {
        label: "Download for Windows",
        fileName: "Pomodoro-Timer-win-x64.exe",
      },
    ],
    instructions: [
      "Run the installer and follow the setup prompts; launch Pomodoro Timer from the Start menu.",
      "Windows may show a SmartScreen prompt because the installer is not code-signed.",
    ],
  },
  {
    name: "macOS",
    asset: "Disk image · Intel and Apple silicon",
    downloads: [
      {
        label: "Download for Apple silicon",
        fileName: "Pomodoro-Timer-mac-arm64.dmg",
      },
      {
        label: "Download for Intel Mac",
        fileName: "Pomodoro-Timer-mac-x64.dmg",
      },
    ],
    instructions: [
      "Open the disk image and drag Pomodoro Timer into Applications.",
      "The app is not notarized yet; if blocked, Control-click it and choose Open.",
    ],
  },
];

export function DesktopDownloads() {
  return (
    <section
      id="desktop-downloads"
      aria-labelledby="desktop-downloads-title"
      className="mt-8 border-t border-white/10 py-8 sm:mt-10 sm:py-10"
    >
      <div>
        <p className="text-[10px] font-medium uppercase tracking-[0.3em] text-rose-300">
          Optional desktop app
        </p>
        <h2
          id="desktop-downloads-title"
          className="mt-2 text-xl font-semibold tracking-tight text-white sm:text-2xl"
        >
          Download for your computer
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-400">
          The web timer works in your browser. The desktop app adds break
          reminders that can appear above other windows on every screen.
        </p>
      </div>

      <div className="mt-6 grid gap-3 md:grid-cols-3">
        {platforms.map((platform) => (
          <article
            key={platform.name}
            className="rounded-2xl border border-white/10 bg-white/[0.03] p-5"
          >
            <h3 className="font-semibold text-zinc-100">{platform.name}</h3>
            <p className="mt-1 text-xs text-zinc-500">{platform.asset}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {platform.downloads.map((download) => (
                <a
                  key={download.fileName}
                  href={`${RELEASE_DOWNLOAD_URL}/${download.fileName}`}
                  download
                  className="inline-flex min-h-9 items-center justify-center rounded-full bg-white px-4 text-xs font-semibold text-zinc-900 transition hover:bg-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
                >
                  {download.label}
                </a>
              ))}
            </div>
            <ol className="mt-4 list-decimal space-y-2 pl-4 text-xs leading-5 text-zinc-400">
              {platform.instructions.map((instruction) => (
                <li key={instruction}>{instruction}</li>
              ))}
            </ol>
          </article>
        ))}
      </div>
      <p className="mt-4 text-xs leading-5 text-zinc-500">
        Each button downloads the installer for that system directly. If a
        download is not available yet, check back after the next desktop release.
      </p>
    </section>
  );
}
