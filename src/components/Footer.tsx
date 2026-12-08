import { ShieldCheckIcon } from './Icons';

export function Footer() {
  return (
    <footer className="mt-auto border-t border-slate-200/80 bg-white/70 py-6 dark:border-slate-800/80 dark:bg-slate-900/70">
      <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-3 px-4 text-center text-xs text-slate-600 sm:flex-row sm:px-6 sm:text-left dark:text-slate-400">
        <p className="inline-flex items-center gap-1.5">
          <ShieldCheckIcon className="h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" />
          <span>
            100% private — all processing runs locally in your browser. Images never leave your
            device.
          </span>
        </p>

        <div className="flex items-center gap-4">
          <span>AGPL-3.0 License</span>
          <a
            href="https://github.com/Samkimiri/ONDOA"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-teal-700 underline decoration-teal-500/40 underline-offset-4 transition-colors hover:text-teal-800 dark:text-teal-400 dark:hover:text-teal-300"
          >
            Source code on GitHub
          </a>
        </div>
      </div>
    </footer>
  );
}
