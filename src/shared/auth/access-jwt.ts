import { jwtVerify, type JWTVerifyGetKey } from 'jose'

export const ACCESS_HEADER = 'cf-access-jwt-assertion'
export const ACCESS_COOKIE = 'CF_Authorization'

/** Access injects the header on protected paths; elsewhere only the cookie is available. */
export function readAccessToken(headers: Headers): string | null {
  const header = headers.get(ACCESS_HEADER)
  if (header) return header
  const cookie = headers.get('cookie')
  if (!cookie) return null
  for (const part of cookie.split(';')) {
    const [name, ...rest] = part.trim().split('=')
    if (name === ACCESS_COOKIE) return rest.join('=') || null
  }
  return null
}

export type AccessConfig = {
  /** e.g. `myteam.cloudflareaccess.com` */
  teamDomain: string
  /** Application Audience (AUD) tag of the Access application. */
  audience: string
}

/** Verifies signature, issuer, audience and expiry. Any failure means "not the Owner". */
export async function verifyAccessToken(
  token: string,
  config: AccessConfig,
  keys: JWTVerifyGetKey,
): Promise<boolean> {
  try {
    await jwtVerify(token, keys, {
      issuer: `https://${config.teamDomain}`,
      audience: config.audience,
      algorithms: ['RS256'],
    })
    return true
  } catch {
    return false
  }
}
