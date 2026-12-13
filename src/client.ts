export const candlesURL = 'https://api.bitget.com/api/v2/mix/market/candles?symbol=BTCUSDT&productType=USDT-FUTURES&granularity=1Dutc&kLineType=MARKET&limit=15'

export class HttpError extends Error {
  retryAfter: string | null
  constructor(response: Response) {
    super('Bitget HTTP ' + response.status)
    this.retryAfter = response.headers.get('Retry-After')
  }
}

export async function download(signal = AbortSignal.timeout(12_000)): Promise<unknown> {
  const response = await fetch(candlesURL, {
    method:'GET', credentials:'omit', redirect:'error', referrerPolicy:'no-referrer', cache:'no-store', signal
  })
  if (!response.ok) throw new HttpError(response)
  return response.json()
}
