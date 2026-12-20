export default function Loading() {
  return (
    <main className="min-h-screen md:pl-[220px]">
      <div className="mx-auto max-w-[1280px] space-y-5 px-5 py-6 lg:px-8">
        <div className="h-14 animate-pulse rounded-lg border border-hairline bg-surface" />
        <div className="h-24 animate-pulse rounded-lg border border-hairline bg-surface" />
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="h-80 animate-pulse rounded-lg border border-hairline bg-surface lg:col-span-7" />
          <div className="h-80 animate-pulse rounded-lg border border-hairline bg-surface lg:col-span-5" />
        </div>
      </div>
    </main>
  );
}
