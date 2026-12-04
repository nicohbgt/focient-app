import { NextResponse } from 'next/server';
import { extractTokenFromRequest, verifySession } from '../../../lib/auth-server';

export const dynamic = 'force-dynamic';

const MAX_CONCURRENT_STREAMS_PER_USER = 5;
const activeStreamsByUser = new Map<string, number>();

export async function GET(request: Request) {
  const token = extractTokenFromRequest(request);
  if (!token) {
    return NextResponse.json(
      { success: false, error: 'Unauthorized: Sesi aktif diperlukan untuk koneksi realtime.' },
      { status: 401 }
    );
  }

  const { valid, user } = await verifySession(token);
  if (!valid || !user) {
    return NextResponse.json(
      { success: false, error: 'Unauthorized: Sesi tidak valid atau telah berakhir.' },
      { status: 401 }
    );
  }

  const currentCount = activeStreamsByUser.get(user.id) || 0;
  if (currentCount >= MAX_CONCURRENT_STREAMS_PER_USER) {
    return NextResponse.json(
      {
        success: false,
        error: 'TOO_MANY_STREAMS',
        message: 'Batas koneksi realtime aktif telah tercapai.',
      },
      { status: 429 }
    );
  }

  activeStreamsByUser.set(user.id, currentCount + 1);
  const encoder = new TextEncoder();
  let interval: ReturnType<typeof setInterval> | null = null;
  let cleanedUp = false;

  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    if (interval) {
      clearInterval(interval);
      interval = null;
    }
    const latest = activeStreamsByUser.get(user.id) || 1;
    if (latest <= 1) {
      activeStreamsByUser.delete(user.id);
    } else {
      activeStreamsByUser.set(user.id, latest - 1);
    }
  };

  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(
        encoder.encode(`data: ${JSON.stringify({ type: 'connected', timestamp: Date.now() })}\n\n`)
      );

      interval = setInterval(() => {
        try {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ type: 'heartbeat', timestamp: Date.now() })}\n\n`
            )
          );
        } catch {
          cleanup();
        }
      }, 15000);

      request.signal.addEventListener('abort', () => {
        cleanup();
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
