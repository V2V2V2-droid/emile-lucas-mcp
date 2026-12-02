
function required(name: string): string {
  const value = process.env[name]?.trim()

  if (!value) {
    throw new Error(`Missing environment variable: ${name}`)
  }

  return value
}

export function getConfig() {
  return {
    weddingSiteUrl: required('WEDDING_SITE_URL')
      .replace(/\/+$/, ''),

    contributionApiKey: required('CONTRIBUTION_API_KEY'),

    mcpServerUrl: required('MCP_SERVER_URL')
      .replace(/\/+$/, ''),

    auth0Issuer: required('AUTH0_ISSUER'),

    auth0Audience: required('AUTH0_AUDIENCE'),

    allowedUserSub: required('ALLOWED_USER_SUB'),

    scope: 'contributions:write',
  }
}
