import { HandIcon } from 'lucide-react'
import { useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { Button } from '@/shared/ui/button'

export function HelloPage() {
  const [waves, setWaves] = useState(0)
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col items-start gap-4 px-4 py-8">
      <h1 className="font-heading text-2xl font-semibold">{m.hello__greeting()}</h1>
      <p className="text-muted-foreground">{m.hello__description()}</p>
      <Button variant="outline" onClick={() => setWaves((n) => n + 1)}>
        <HandIcon data-icon="inline-start" />
        {waves}
      </Button>
    </div>
  )
}
