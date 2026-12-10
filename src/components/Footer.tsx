import { ShieldCheckIcon } from './Icons';

export function Footer() {
  return (
    <footer className="mt-auto border-t border-zinc-200/80 bg-white/75 py-6 dark:border-zinc-800/80 dark:bg-[#09090b]/85">
      <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-3 px-4 text-center text-xs text-zinc-600 sm:flex-row sm:px-6 sm:text-left dark:text-zinc-400">
        <p className="inline-flex items-center gap-1.5">
          <ShieldCheckIcon className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400" />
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
            className="font-medium text-teal-700 underline decoration-teal-700/40 underline-offset-4 transition-colors hover:text-teal-800 dark:text-teal-400 dark:decoration-teal-400/40 dark:hover:text-teal-300"
          >
            Source code on GitHub
          </a>
        </div>
      </div>
    </footer>
  );
}
