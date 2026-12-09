import { CheckCircle2, GitCompareArrows, ShieldCheck } from "lucide-react";
import { Outlet } from "react-router-dom";
import { Logo } from "./Logo";

/** Split auth layout from the mockup: form on the left, brand visual on the right. */
export function AuthLayout() {
  return (
    <main className="grid min-h-screen bg-white lg:grid-cols-2">
      <section className="flex flex-col justify-center px-6 py-10 sm:px-12 lg:px-20">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-8">
            <Logo size="lg" />
            <p className="ml-14 -mt-1 text-sm text-ink-muted">Office Lost &amp; Found</p>
          </div>
          <Outlet />
        </div>
      </section>
      <section className="relative hidden overflow-hidden bg-gradient-to-br from-navy via-navy-800 to-primary-700 lg:block" aria-hidden>
        <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-primary/30 blur-3xl" />
        <div className="absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-sky-400/20 blur-3xl" />
        <div className="relative flex h-full flex-col justify-center px-16 text-white">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-sky-300">Find · Match · Claim · Verify · Recover</p>
          <h2 className="mt-4 text-5xl font-bold leading-tight text-white">Your lost items are<br />just a search away.</h2>
          <p className="mt-5 max-w-md text-lg text-slate-300">One secure place for everyone in the office to report, match and recover belongings.</p>
          <ul className="mt-10 space-y-4 text-slate-200">
            <li className="flex items-center gap-3"><GitCompareArrows className="h-5 w-5 text-sky-300" /> Explainable matching between lost &amp; found reports</li>
            <li className="flex items-center gap-3"><ShieldCheck className="h-5 w-5 text-sky-300" /> Private claim evidence, verified by administrators</li>
            <li className="flex items-center gap-3"><CheckCircle2 className="h-5 w-5 text-sky-300" /> Every handover recorded and auditable</li>
          </ul>
        </div>
      </section>
    </main>
  );
}
