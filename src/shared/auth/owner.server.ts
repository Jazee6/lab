import { env } from 'cloudflare:workers'
import { createRemoteJWKSet, type JWTVerifyGetKey } from 'jose'

import { readAccessToken, verifyAccessToken } from './access-jwt'

let jwks: { teamDomain: string; keys: JWTVerifyGetKey } | undefined

function keysFor(teamDomain: string): JWTVerifyGetKey {
  if (jwks?.teamDomain !== teamDomain) {
    const url = new URL(`https://${teamDomain}/cdn-cgi/access/certs`)
    jwks = { teamDomain, keys: createRemoteJWKSet(url) }
  }
  return jwks.keys
}

/** Fails closed: missing configuration, a missing token or any verification error means false. */
export async function isOwnerRequest(request: Request): Promise<boolean> {
  const teamDomain = env.ACCESS_TEAM_DOMAIN
  const audience = env.ACCESS_AUD
  if (!teamDomain || !audience) return false
  const token = readAccessToken(request.headers)
  if (!token) return false
  return verifyAccessToken(token, { teamDomain, audience }, keysFor(teamDomain))
}
