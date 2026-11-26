import type { ReactNode } from 'react'

export function WorkspaceFrame({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`relative h-full min-h-0 overflow-hidden ${className}`}>{children}</section>
}
