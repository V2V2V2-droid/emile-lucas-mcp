
import { createClient } from '@supabase/supabase-js'
import { fileTypeFromBuffer } from 'file-type'
import { z } from 'zod'
import { getConfig } from './config'

const MAX_PHOTO_SIZE = 10 * 1024 * 1024

const ALLOWED_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
])

export const photoSchema = z.object({
  download_url: z.string().url(),
  file_id: z.string().min(1),
  mime_type: z.string().optional(),
  file_name: z.string().optional(),
})

type ChatGPTPhoto = z.infer<typeof photoSchema>

const uploadAuthorizationSchema = z.object({
  path: z.string().min(1),
  token: z.string().min(1),
  expires: z.union([z.number(), z.string()]),
  authorization: z.string().min(1),
})

function validateDownloadUrl(value: string): URL {
  const url = new URL(value)
  const host = url.hostname.toLowerCase()

  const allowedHost =
    host === 'oaiusercontent.com' ||
    host.endsWith('.oaiusercontent.com')

  if (
    url.protocol !== 'https:' ||
    !allowedHost ||
    url.username ||
    url.password ||
    url.port
  ) {
    throw new Error('Unsupported photo download host.')
  }

  return url
}

async function downloadPhoto(photo: ChatGPTPhoto) {
  const url = validateDownloadUrl(photo.download_url)

  const response = await fetch(url, {
    method: 'GET',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(20000),
  })

  if (!response.ok || !response.body) {
    throw new Error('Could not retrieve the attached photo.')
  }

  const contentLength = Number(
    response.headers.get('content-length') || 0
  )

  if (contentLength > MAX_PHOTO_SIZE) {
    await response.body.cancel()
    throw new Error('Photo exceeds the 10 MB limit.')
  }

  const reader = response.body.getReader()
  const chunks: Buffer[] = []
  let size = 0
  let completed = false

  try {
    while (true) {
      const { done, value } = await reader.read()

      if (done) {
        completed = true
        break
      }

      size += value.byteLength

      if (size > MAX_PHOTO_SIZE) {
        throw new Error('Photo exceeds the 10 MB limit.')
      }

      chunks.push(Buffer.from(value))
    }
  } finally {
    if (!completed) {
      await reader.cancel().catch(() => {})
    }

    reader.releaseLock()
  }

  if (size === 0) {
    throw new Error('The attached photo is empty.')
  }

  const buffer = Buffer.concat(chunks)
  const detected = await fileTypeFromBuffer(buffer)

  if (!detected || !ALLOWED_TYPES.has(detected.mime)) {
    throw new Error(
      'Unsupported photo format. Use JPEG, PNG, WebP or GIF.'
    )
  }

  return {
    buffer,
    size,
    type: detected.mime,
  }
}

export async function preparePhoto(photo: ChatGPTPhoto) {
  const config = getConfig()

  const supabaseUrl = process.env.SUPABASE_URL?.trim()
  const supabaseKey =
    process.env.SUPABASE_PUBLISHABLE_KEY?.trim()

  if (!supabaseUrl || !supabaseKey) {
    throw new Error('Photo storage is not configured.')
  }

  const { buffer, size, type } = await downloadPhoto(photo)

  const response = await fetch(
    `${config.weddingSiteUrl}/api/contributions/photo`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.contributionApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ type, size }),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    }
  )

  if (!response.ok) {
    throw new Error(
      `Photo authorization failed (HTTP ${response.status}).`
    )
  }

  const result = uploadAuthorizationSchema.safeParse(
    await response.json()
  )

  if (!result.success) {
    throw new Error('Invalid photo authorization response.')
  }

  const { path, token, expires, authorization } = result.data

  const supabase = createClient(
    supabaseUrl,
    supabaseKey,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    }
  )

  const { error } = await supabase.storage
    .from('wedding-photos')
    .uploadToSignedUrl(
      path,
      token,
      buffer,
      {
        contentType: type,
        upsert: false,
      }
    )

  if (error) {
    throw new Error('Photo upload to storage failed.')
  }

  return {
    path,
    type,
    size,
    expires,
    authorization,
  }
}
