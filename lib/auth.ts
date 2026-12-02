
import { createRemoteJWKSet, jwtVerify } from 'jose'
import { getConfig } from './config'

let jwks: ReturnType<typeof createRemoteJWKSet> | undefined

export async function verifyAccessToken(request: Request) {
  const config = getConfig()

  const authorization = request.headers.get('authorization')

  if (!authorization?.startsWith('Bearer ')) {
    return null
  }

  const token = authorization.slice(7)

  try {
    jwks ??= createRemoteJWKSet(
      new URL('.well-known/jwks.json', config.auth0Issuer)
    )

    const { payload } = await jwtVerify(token, jwks, {
      issuer: config.auth0Issuer,
      audience: config.auth0Audience,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'sub'],
    })

    const scopes =
      typeof payload.scope === 'string'
        ? payload.scope.split(' ')
        : []

    if (!scopes.includes(config.scope)) {
      return null
    }

    // Only the explicitly authorized account can submit.
    if (payload.sub !== config.allowedUserSub) {
      return null
    }

    return payload

  } catch {
    return null
  }
}

export function unauthorized() {
  const config = getConfig()

  const metadataUrl =
    `${new URL(config.mcpServerUrl).origin}` +
    '/.well-known/oauth-protected-resource'

  return Response.json(
    { error: 'Authentication required' },
    {
      status: 401,
      headers: {
        'WWW-Authenticate':
          `Bearer resource_metadata="${metadataUrl}", ` +
          `scope="${config.scope}"`,
        'Cache-Control': 'no-store',
      },
    }
  )
}
