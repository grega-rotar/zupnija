import Link from "next/link";
import { ParishLogo } from "@/components/ui/ParishLogo";

/** 404 in the editor (admin.<domain>): a calm card with the way back to Domov. */
export default function AdminNotFound() {
  return (
    <main className="grid min-h-dvh place-items-center bg-paper px-4">
      <div className="flex max-w-sm flex-col items-center text-center">
        <ParishLogo size={56} className="text-gold" />
        <p className="mt-6 text-small font-semibold uppercase tracking-[0.18em] text-gold-ink">Napaka 404</p>
        <h1 className="mt-2 text-2xl font-bold text-ink">Te strani v urejanju ni</h1>
        <p className="mt-3 text-ink-2">Morda je bila povezava stara ali pa je bil zapis medtem izbrisan.</p>
        <Link href="/" className="mt-8 rounded-full bg-moss px-6 py-3 font-semibold text-white transition-colors hover:bg-moss-deep">
          Nazaj na Domov
        </Link>
      </div>
    </main>
  );
}
