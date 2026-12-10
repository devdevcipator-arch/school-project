import { Icon } from "@/components/ui/Icon";

/** Shown on class pages until the principal assigns this teacher a class or grade. */
export function NoClasses() {
  return (
    <main className="mx-auto max-w-[1500px] px-[clamp(16px,3vw,36px)] py-6 lg:py-8">
      <section className="grid justify-items-center gap-3 rounded-[20px] border border-dashed border-ink/15 bg-white px-6 py-14 text-center shadow-[0_10px_30px_rgba(6,30,41,.05)]">
        <span className="grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
          <Icon d="M4 6h16 M4 12h16 M4 18h10" className="size-7" />
        </span>
        <h2 className="text-[1.15rem] font-extrabold tracking-tight">No classes assigned yet</h2>
        <p className="max-w-[420px] text-[.9rem] text-ink/60">Your principal has not assigned you a class or grade. Once they do, your classes appear here.</p>
      </section>
    </main>
  );
}
