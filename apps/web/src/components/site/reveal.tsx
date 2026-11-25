'use client'

import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

export function useInView<T extends Element>(threshold = 0.2) {
  const ref = useRef<T>(null)
  const [inView, setInView] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setInView(true)
          io.disconnect()
        }
      },
      { threshold, rootMargin: '0px 0px -8% 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [threshold])

  return [ref, inView] as const
}

export function Reveal({
  children,
  className,
  delay = 0,
  as: Tag = 'div',
  variant = 'up',
}: {
  children: React.ReactNode
  className?: string
  delay?: number
  as?: 'div' | 'li' | 'section' | 'article'
  variant?: 'up' | 'fade' | 'scale' | 'left' | 'right'
}) {
  const [ref, inView] = useInView<HTMLDivElement>(0.15)
  return (
    <Tag
      ref={ref as React.Ref<never>}
      data-variant={variant}
      data-shown={inView ? '' : undefined}
      style={{ transitionDelay: `${delay}ms` }}
      className={cn('vl-reveal', className)}
    >
      {children}
    </Tag>
  )
}
