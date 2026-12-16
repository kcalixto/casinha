import type { CSSProperties } from 'react'

/** Bloco cinza com brilho, no lugar de conteúdo que está carregando. */
export function Skeleton({ width = '100%', height = 14, radius = 8, style }: { width?: number | string; height?: number; radius?: number; style?: CSSProperties }) {
  return <span className="skeleton" aria-hidden="true" style={{ width, height, borderRadius: radius, ...style }} />
}

/** Linhas de cartão (como as da Home e do histórico) carregando. */
export function SkeletonRows({ count = 3, label = 'Carregando' }: { count?: number; label?: string }) {
  return (
    <div className="skeleton-rows" role="status" aria-label={label}>
      {Array.from({ length: count }, (_, i) => (
        <div className="skeleton-row" key={i} style={{ animationDelay: `${i * 60}ms` }}>
          <Skeleton width={44} height={44} radius={22} />
          <div className="skeleton-lines">
            <Skeleton width={`${70 - i * 12}%`} height={15} />
            <Skeleton width="40%" height={11} />
          </div>
        </div>
      ))}
    </div>
  )
}
