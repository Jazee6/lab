import { notFound } from '@tanstack/react-router'

import { getViewer } from './functions'

/**
 * `beforeLoad` guard for every route under /p. Non-owners get a 404.
 * This only protects the page; each server function still needs `ownerOnly`.
 */
export async function requireOwner() {
  const viewer = await getViewer()
  if (!viewer.isOwner) throw notFound()
}
