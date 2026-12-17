/** "Passo N de 2" com as barrinhas do guia de primeira vez; a cor é a de quem entrou. */
export default function StepIndicator({ step, total = 2, color }: { step: number; total?: number; color: string }) {
  return (
    <div className="onb-steps">
      <span className="onb-steps-label">
        Passo {step} de {total}
      </span>
      <div className="onb-steps-bars" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className="onb-steps-bar" style={i < step ? { background: color } : undefined} />
        ))}
      </div>
    </div>
  )
}
