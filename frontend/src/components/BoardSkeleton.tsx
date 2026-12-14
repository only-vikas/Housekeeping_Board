import { motion } from 'framer-motion'

export function BoardSkeleton() {
  return (
    <div
      className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-5"
      aria-label="Loading housekeeping board"
      role="status"
    >
      {[0, 1, 2].map((col) => (
        <div
          key={col}
          className="rounded-2xl border border-stoneborder bg-white/70 p-4 shadow-sm"
        >
          <div className="mb-4 flex items-center justify-between">
            <div className="h-5 w-24 animate-pulse rounded-full bg-stone-200/80" />
            <div className="h-5 w-8 animate-pulse rounded-full bg-stone-200/70" />
          </div>
          <div className="space-y-3">
            {[0, 1, 2].map((card) => (
              <motion.div
                key={card}
                initial={{ opacity: 0.4 }}
                animate={{ opacity: [0.45, 0.85, 0.45] }}
                transition={{ duration: 1.5, repeat: Infinity, delay: (col + card) * 0.12 }}
                className="rounded-xl border border-stone-200/80 bg-white p-4"
              >
                <div className="flex items-center justify-between">
                  <div className="h-6 w-16 rounded bg-stone-200/80" />
                  <div className="h-5 w-16 rounded-full bg-stone-100" />
                </div>
                <div className="mt-3 h-4 w-3/4 rounded bg-stone-100" />
                <div className="mt-4 h-9 w-full rounded-lg bg-stone-100" />
              </motion.div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
