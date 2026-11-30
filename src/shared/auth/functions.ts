import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'

import { isOwnerRequest } from './owner.server'

export const getViewer = createServerFn({ method: 'GET' }).handler(async () => ({
  isOwner: await isOwnerRequest(getRequest()),
}))
