import { createElement, useLayoutEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { HeartSolidIcon, HouseSolidIcon } from './icons'
import type { Category } from '../lib/categories'
import { iconOf } from '../lib/category-options'
import { flight, spread } from '../lib/festa'
import { inkOn, personTone } from '../lib/theme'
import { useUsers } from '../lib/users-context'

/** Do começo ao fim, em ms. O tempo de cada parte está no CSS (seção Festa). */
export const FESTA_MS = 3800

/** corações que a casinha solta no voo: `t` é o momento, e `d` onde ela está (acelera e freia, como no CSS) */
const TRAIL = Array.from({ length: 24 }, (_, i) => {
  const t = (i + 1) / 25
  return { t, d: t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2 }
})
const STARS = spread(16, 50)

const css = (vars: Record<string, string | number>) => vars as CSSProperties
const pick = <T,>(list: T[], i: number) => list[i % list.length]

type Props = {
  /** a barra do dia, de onde a casinha sai */
  bar: RefObject<HTMLElement | null>
  /** a cor de quem é o dia */
  color: string
  /** as categorias do que foi feito no dia */
  categories: Category[]
}

/**
 * O efeito de quando uma Feita fecha o dia. É só para o olho: fica por cima da
 * tela sem segurar nenhum toque, embaixo do aviso e das folhas.
 */
export default function Festa({ bar, color, categories }: Props) {
  // as cores dos dois são as do tema escuro nos dois temas: o efeito escurece a tela
  const both = useUsers().users.map((u) => personTone(u, true).fg)
  const root = useRef<HTMLDivElement>(null)
  // o voo sai de onde a barra está na tela: mede antes da primeira pintura
  useLayoutEffect(() => {
    if (!bar.current || !root.current) return
    const { path, to } = flight(bar.current.getBoundingClientRect(), window.innerHeight)
    const { style } = root.current
    style.setProperty('--path', `path("${path}")`)
    style.setProperty('--to-x', `${to.x}px`)
    style.setProperty('--to-y', `${to.y}px`)
  }, [bar])

  return (
    <div ref={root} className="festa" aria-hidden="true">
      <span className="festa-night" />
      {STARS.map((p, i) => (
        <span key={i} className="festa-star" style={css({ left: `${50 + p.x}%`, top: `${32 + p.y * 0.6}%`, '--t': (i % 7) / 7 })} />
      ))}
      {TRAIL.map(({ t, d }, i) => (
        <span key={i} className="festa-trail" style={css({ '--t': t, offsetDistance: `${d * 100}%`, color: pick(both, i) })}>
          <HeartSolidIcon size={i % 3 ? 16 : 24} />
        </span>
      ))}
      <span className="festa-rocket" style={{ color }}>
        <HouseSolidIcon size={64} />
      </span>
      <Burst colors={categories.length ? categories.map((c) => c.color) : both} radius={165} rays={20} pieces={16}>
        {(i) => (categories.length > 0 && i % 4 !== 3 ? <Medal category={pick(categories, i)} /> : <Heart color={pick(both, i >> 2)} size={30} />)}
      </Burst>
      {both.map((c, side) => (
        <Burst key={side} dx={side ? 95 : -95} dy={side ? -130 : -60} delay={220 * (side + 1)} colors={[c]} radius={100} rays={16} pieces={9}>
          {(i) => <Heart color={c} size={i % 2 ? 14 : 20} />}
        </Burst>
      ))}
    </div>
  )
}

type BurstProps = {
  /** a distância, em px, de onde a casinha termina o voo */
  dx?: number
  dy?: number
  delay?: number
  colors: string[]
  radius: number
  rays: number
  pieces: number
  children: (i: number) => ReactNode
}

/** Um estouro: o anel e os riscos abrem de uma vez; as peças se espalham e caem. */
function Burst({ dx = 0, dy = 0, delay = 0, colors, radius, rays, pieces, children }: BurstProps) {
  return (
    <span className="festa-burst" style={css({ '--dx': `${dx}px`, '--dy': `${dy}px`, '--delay': `${delay}ms` })}>
      <span className="festa-ring" style={{ width: radius * 2, height: radius * 2, borderColor: colors[0] }} />
      {Array.from({ length: rays }, (_, i) => (
        <span key={i} className="festa-ray" style={css({ '--turn': `${(360 / rays) * i}deg`, '--x': `${radius * (i % 2 ? 0.8 : 1.15)}px`, background: pick(colors, i) })} />
      ))}
      {spread(pieces, radius).map((p, i) => (
        <span key={i} className="festa-piece" style={css({ '--x': `${p.x}px`, '--y': `${p.y}px`, '--turn': `${(i % 2 ? 1 : -1) * (15 + i * 3)}deg` })}>
          {children(i)}
        </span>
      ))}
    </span>
  )
}

const Heart = ({ color, size }: { color: string; size: number }) => (
  <span style={{ color }}>
    <HeartSolidIcon size={size} />
  </span>
)

const Medal = ({ category: c }: { category: Category }) => (
  <span className="festa-medal" style={{ background: c.color, color: inkOn(c.color) }}>
    {createElement(iconOf(c.icon), { size: 23, strokeWidth: 2 })}
  </span>
)
