function unavailable() {
  return Response.json('게임 서버가 아직 준비되지 않았습니다. 잠시 후 다시 접속해 주세요.', {
    status: 503,
    headers: { 'Cache-Control': 'no-store' },
  })
}

export const GET = unavailable
export const POST = unavailable

export const DELETE = unavailable
