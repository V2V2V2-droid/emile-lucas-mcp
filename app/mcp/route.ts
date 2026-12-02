
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'

import {
  WebStandardStreamableHTTPServerTransport,
} from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'

import { z } from 'zod'

import { getConfig } from '../../lib/config'

import {
  verifyAccessToken,
  unauthorized,
} from '../../lib/auth'

import {
  photoSchema,
  preparePhoto,
} from '../../lib/photo'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

function createServer() {
  const config = getConfig()

  const server = new McpServer({
    name: 'emile-lucas',
    version: '1.1.0',
  })

  server.registerTool(
    'add_contribution',
    {
      title: 'Add a wedding message',

      description:
        'Insert a new message into Emilie and Lucas wedding ' +
        'calendar for 2027, with an optional attached photo. ' +
        'Multiple messages can be submitted for the same date. ' +
        'Only submit when explicitly requested by the user. ' +
        'Never invent a date, signature or message. ' +
        'If the user requests an attached photo, include it ' +
        'using the photo file parameter. ' +
        'Never invent a file ID or download URL. ' +
        'Do not submit without the photo if the user requested one.',

      inputSchema: {
        date: z.string()
          .regex(/^2027-\d{2}-\d{2}$/)
          .describe('Calendar date in YYYY-MM-DD format'),

        name: z.string()
          .trim()
          .min(1)
          .max(100)
          .describe('Guest name or signature'),

        message: z.string()
          .trim()
          .min(1)
          .refine(
            value => Array.from(value).length <= 1000,
            'Maximum 1000 characters'
          )
          .describe('Wedding message'),

        photo: photoSchema
          .optional()
          .describe(
            'Optional photo attached by the user in ChatGPT. ' +
            'JPEG, PNG, WebP or GIF. Maximum 10 MB.'
          ),
      },

      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },

      _meta: {
        securitySchemes: [
          {
            type: 'oauth2',
            scopes: ['contributions:write'],
          },
        ],

        'openai/fileParams': ['photo'],
      },
    },

    async ({ date, name, message, photo }) => {
      const parsedDate = new Date(
        `${date}T00:00:00Z`
      )

      if (
        Number.isNaN(parsedDate.getTime()) ||
        parsedDate.toISOString().slice(0, 10) !== date
      ) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: 'Invalid calendar date.',
            },
          ],
        }
      }

      let preparedPhoto:
        Awaited<ReturnType<typeof preparePhoto>> | undefined

      if (photo) {
        try {
          preparedPhoto = await preparePhoto(photo)
        } catch (error) {
          const reason =
            error instanceof Error
              ? error.message
              : 'Unknown photo processing error.'

          // Do not log temporary download URLs or tokens.
          console.warn(
            'Wedding photo preparation failed.'
          )

          const safeMessages = [
            'Unsupported photo download host.',
            'Could not retrieve the attached photo.',
            'Photo exceeds the 10 MB limit.',
            'The attached photo is empty.',
            'Unsupported photo format. Use JPEG, PNG, WebP or GIF.',
            'Photo storage is not configured.',
            'Invalid photo authorization response.',
            'Photo upload to storage failed.',
          ]

          const safeReason =
            safeMessages.includes(reason) ||
            /^Photo authorization failed \(HTTP \d{3}\)\.$/.test(reason)
              ? reason
              : 'Photo processing failed.'

          return {
            isError: true,
            content: [
              {
                type: 'text',
                text:
                  `${safeReason} ` +
                  'No wedding message was submitted.',
              },
            ],
          }
        }
      }

      try {
        const response = await fetch(
          `${config.weddingSiteUrl}/api/contributions`,
          {
            method: 'POST',

            headers: {
              Authorization:
                `Bearer ${config.contributionApiKey}`,

              'Content-Type': 'application/json',
            },

            body: JSON.stringify({
              date,
              name,
              message,

              ...(preparedPhoto
                ? { photo: preparedPhoto }
                : {}),
            }),

            cache: 'no-store',
            redirect: 'error',
            signal: AbortSignal.timeout(15000),
          }
        )

        const result = await response.json()
          .catch(() => null)

        if (!response.ok || result?.success !== true) {
          return {
            isError: true,
            content: [
              {
                type: 'text',
                text:
                  'The wedding API did not confirm insertion ' +
                  `(HTTP ${response.status}). ` +
                  'Do not retry automatically.',
              },
            ],
          }
        }

        return {
          content: [
            {
              type: 'text',
              text:
                `Message successfully added for ${date}, ` +
                `signed ${name}. ` +
                (preparedPhoto
                  ? 'Photo successfully uploaded and submitted.'
                  : 'No photo included.'),
            },
          ],

          structuredContent: {
            success: true,
            date,
            name,
            photoIncluded: Boolean(preparedPhoto),
          },
        }
      } catch {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text:
                'The request could not be confirmed. ' +
                'Check the administration page before retrying.',
            },
          ],
        }
      }
    }
  )

  return server
}

export async function POST(request: Request) {
  const user = await verifyAccessToken(request)

  if (!user) {
    return unauthorized()
  }

  const server = createServer()

  const transport =
    new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    })

  await server.connect(transport)

  try {
    return await transport.handleRequest(request)
  } finally {
    await server.close()
  }
}

export async function GET(request: Request) {
  if (!await verifyAccessToken(request)) {
    return unauthorized()
  }

  return new Response(null, {
    status: 405,
    headers: { Allow: 'POST' },
  })
}

export async function DELETE(request: Request) {
  if (!await verifyAccessToken(request)) {
    return unauthorized()
  }

  return new Response(null, {
    status: 405,
    headers: { Allow: 'POST' },
  })
}
