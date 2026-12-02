
import { getConfig } from '../../../lib/config'

export const dynamic = 'force-dynamic'

export async function GET() {
  const config = getConfig()

  return Response.json({
    resource: config.mcpServerUrl,

    authorization_servers: [
      config.auth0Issuer,
    ],

    scopes_supported: [
      config.scope,
    ],

    bearer_methods_supported: [
      'header',
    ],
  })
}
