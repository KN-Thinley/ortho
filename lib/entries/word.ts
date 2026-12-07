/** How to name a word in labels: its English meaning, or the Dzongkha when there is none. */
export const wordName = (w: { dz: string; en: string | null }) => w.en ?? w.dz;
