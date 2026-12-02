import { FolderGit2Icon } from 'lucide-react'

import { m } from '@/paraglide/messages.js'
import { buttonVariants } from '@/shared/ui/button'

export const REPO_URL = 'https://github.com/Jazee6/lab'

export function GithubLink() {
  return (
    <a
      href={REPO_URL}
      target="_blank"
      rel="noreferrer"
      aria-label={m.github_label()}
      className={buttonVariants({ variant: 'ghost', size: 'icon' })}
    >
      <FolderGit2Icon />
    </a>
  )
}
