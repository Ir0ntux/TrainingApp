import { MARK, NAME } from '../../shared/brand.ts'

/** Logo and name, as a bar across the top or large on its own. */
export function Brand({ large }: { large?: boolean }) {
  return (
    <div class={large ? 'brand large' : 'brand'}>
      <p>
        <svg viewBox="0 0 100 100" aria-hidden="true"><path d={MARK.top} /><path class="steps" d={MARK.steps} /></svg>
        <span>{NAME.toLowerCase()}<i aria-hidden="true">_</i></span>
      </p>
    </div>
  )
}
