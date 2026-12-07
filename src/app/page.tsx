import { PomodoroTimer } from "@/components/PomodoroTimer";
import { AppErrorBoundary } from "@/components/AppErrorBoundary";
import { DesktopDownloads } from "@/components/DesktopDownloads";
import { WebBanner } from "@/components/WebBanner";

export default function Home() {
  return (
    <main className="relative flex min-h-dvh flex-col items-center px-4 py-5 short:py-4 sm:px-6 sm:py-7 lg:px-8">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_15%_0%,rgba(244,63,94,0.14),transparent_45%),radial-gradient(circle_at_85%_100%,rgba(56,189,248,0.12),transparent_45%)]"
      />
      <div className="pointer-events-auto relative z-10 flex w-full max-w-6xl flex-1 flex-col">
        <WebBanner />
        <AppErrorBoundary>
          <PomodoroTimer />
        </AppErrorBoundary>
        <DesktopDownloads />
      </div>
    </main>
  );
}
