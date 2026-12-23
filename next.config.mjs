export default {
  reactStrictMode: false,
  devIndicators: false,
  env: {
    GAME_SERVER_ORIGIN: process.env.GAME_SERVER_ORIGIN || '',
  },
  async rewrites() {
    const backend = process.env.GAME_SERVER_ORIGIN
    if (!backend) return []
    const url = new URL(backend)
    if (url.protocol !== 'https:' || url.origin !== backend)
      throw new Error('GAME_SERVER_ORIGIN must be an HTTPS origin without a path or trailing slash')

    return {
      beforeFiles: ['/session', '/live', '/live/poll', '/game-archive/:game'].map(source => ({
        source,
        destination: backend + source,
      })),
      afterFiles: [],
      fallback: [],
    }
  },
}
