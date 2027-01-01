import { NextResponse } from 'next/server';

function extractYouTubeId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname.includes('youtu.be')) {
      return parsed.pathname.slice(1).split('/')[0] || null;
    }
    if (parsed.hostname.includes('youtube.com')) {
      if (parsed.pathname.startsWith('/shorts/')) {
        return parsed.pathname.split('/')[2] || null;
      }
      return parsed.searchParams.get('v');
    }
  } catch {
    return null;
  }
  return null;
}

function isBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local')
  ) {
    return true;
  }
  if (/^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(host)) {
    return true;
  }
  return false;
}

function extractMetaImage(html: string, baseUrl: string): string | null {
  const patterns = [
    /<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image(?::secure_url)?["']/i,
    /<meta[^>]+name=["']twitter:image(?::src)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image(?::src)?["']/i,
    /<link[^>]+rel=["']image_src["'][^>]+href=["']([^"']+)["']/i,
  ];

  for (const regex of patterns) {
    const match = html.match(regex);
    if (match?.[1]) {
      try {
        return new URL(match[1].trim(), baseUrl).toString();
      } catch {
        return null;
      }
    }
  }
  return null;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const targetUrl = searchParams.get('url');

  if (!targetUrl) {
    return NextResponse.json({ image: null }, { status: 400 });
  }

  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return NextResponse.json({ image: null }, { status: 400 });
  }

  if (
    (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
    isBlockedHost(parsed.hostname)
  ) {
    return NextResponse.json({ image: null }, { status: 400 });
  }

  const ytId = extractYouTubeId(targetUrl);
  if (ytId) {
    return NextResponse.json({
      image: `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`,
    });
  }

  if (
    parsed.hostname.includes('drive.google.com') ||
    parsed.hostname.includes('docs.google.com')
  ) {
    const driveMatch = parsed.pathname.match(/\/(?:file|document|presentation|spreadsheets)\/d\/([^/]+)/);
    const idParam = parsed.searchParams.get('id');
    const fileId = driveMatch?.[1] ?? idParam;
    if (fileId) {
      return NextResponse.json({
        image: `https://drive.google.com/thumbnail?id=${fileId}&sz=w800`,
      });
    }
  }

  try {
    const res = await fetch(parsed.toString(), {
      signal: AbortSignal.timeout(3500),
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'es-AR,es;q=0.9,en;q=0.8',
      },
    });

    if (!res.ok) {
      return NextResponse.json({ image: null });
    }

    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('text/html')) {
      return NextResponse.json({ image: null });
    }

    const html = (await res.text()).slice(0, 120_000);
    const image = extractMetaImage(html, parsed.toString());

    return NextResponse.json({ image });
  } catch {
    return NextResponse.json({ image: null });
  }
}
