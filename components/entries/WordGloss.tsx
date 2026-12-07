/** "Dzongkha · English", or just the Dzongkha when there's no English. */
export function WordGloss({ dz, en, className }: { dz: string; en: string | null; className?: string }) {
  return (
    <span className={className}>
      <span lang="dz">{dz}</span>
      {en && <span className="text-label-2"> · {en}</span>}
    </span>
  );
}
