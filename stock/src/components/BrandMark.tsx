interface BrandMarkProps {
  className?: string
}

export function BrandMark({ className }: BrandMarkProps) {
  return <img src="/murumba-mark.svg" className={className} alt="" aria-hidden="true" />
}