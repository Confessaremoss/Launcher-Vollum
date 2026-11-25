import { PublicFrame } from '@/components/site/PublicFrame'
import { FinalCta, Flow, Hero, PlansSection, Product, Tools } from '@/components/site/home-sections'

export default function Home() {
  return (
    <PublicFrame>
      <Hero />
      <Product />
      <Tools />
      <Flow />
      <PlansSection />
      <FinalCta />
    </PublicFrame>
  )
}
