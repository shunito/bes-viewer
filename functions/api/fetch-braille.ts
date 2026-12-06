import { handleBrailleProxyRequest } from '../../src/modules/brailleProxy'

interface PagesContext {
  request: Request
}

/**
 * Cloudflare Pages Function endpoint for safely fetching external CORS-restricted braille files.
 */
export async function onRequest(context: PagesContext): Promise<Response> {
  return handleBrailleProxyRequest(context.request)
}
