import crypto from 'crypto';

const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';
const GMAIL_SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function isGoogleWorkspaceConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL &&
      process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY
  );
}

export function getGoogleAdminEmail(): string {
  return (
    process.env.GOOGLE_ADMIN_EMAIL?.trim() ||
    'coordinador.eidos@cursosceci.com'
  );
}

export async function getGoogleAccessToken(
  impersonateEmail: string,
  scopes: string[]
): Promise<string> {
  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const rawPrivateKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY;

  if (!clientEmail || !rawPrivateKey) {
    throw new Error(
      'Faltan GOOGLE_SERVICE_ACCOUNT_EMAIL o GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY en las variables de entorno.'
    );
  }

  const privateKey = rawPrivateKey.replace(/\\n/g, '\n');
  const now = Math.floor(Date.now() / 1000);

  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: clientEmail,
      sub: impersonateEmail,
      scope: scopes.join(' '),
      aud: GOOGLE_TOKEN_URL,
      iat: now,
      exp: now + 3600,
    })
  );

  const signingInput = `${header}.${payload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = base64UrlEncode(signer.sign(privateKey));
  const assertion = `${signingInput}.${signature}`;

  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Error autenticando con Google (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error('Google no devolvió access_token.');
  }

  return data.access_token;
}

export async function createCalendarMeetEvent({
  roomEmail,
  summary,
  description,
  startIso,
  durationMinutes = 120,
  attendeeEmails = [],
}: {
  roomEmail: string;
  summary: string;
  description?: string | null;
  startIso: string;
  durationMinutes?: number;
  attendeeEmails?: string[];
}): Promise<{ eventId: string; meetingUrl: string }> {
  const token = await getGoogleAccessToken(roomEmail, [CALENDAR_SCOPE]);

  const startDate = new Date(startIso);
  const endDate = new Date(startDate.getTime() + durationMinutes * 60 * 1000);

  const attendees = attendeeEmails
    .filter((e) => Boolean(e?.trim()))
    .map((email) => ({ email: email.trim() }));

  const res = await fetch(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        summary,
        description: description ?? undefined,
        start: {
          dateTime: startDate.toISOString(),
          timeZone: 'America/Argentina/Buenos_Aires',
        },
        end: {
          dateTime: endDate.toISOString(),
          timeZone: 'America/Argentina/Buenos_Aires',
        },
        ...(attendees.length > 0 ? { attendees } : {}),
        conferenceData: {
          createRequest: {
            requestId: crypto.randomUUID(),
            conferenceSolutionKey: { type: 'hangoutsMeet' },
          },
        },
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(
      `Error creando evento en Google Calendar (${res.status}): ${errText}`
    );
  }

  const event = (await res.json()) as {
    id?: string;
    hangoutLink?: string;
    conferenceData?: {
      entryPoints?: Array<{ entryPointType?: string; uri?: string }>;
    };
  };

  const meetingUrl =
    event.hangoutLink ||
    event.conferenceData?.entryPoints?.find(
      (ep) => ep.entryPointType === 'video'
    )?.uri;

  if (!event.id || !meetingUrl) {
    throw new Error(
      'Google Calendar creó el evento pero no devolvió un enlace de Meet.'
    );
  }

  return { eventId: event.id, meetingUrl };
}

function extractMeetCode(meetingUrl: string | null | undefined): string | null {
  if (!meetingUrl) return null;
  const match = meetingUrl.match(/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})/i);
  return match ? match[1].toLowerCase() : null;
}

interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  createdTime?: string;
  webViewLink?: string;
}

export async function findAndArchiveMeetRecording({
  roomEmail,
  adminEmail = getGoogleAdminEmail(),
  targetRootFolderId = process.env.GOOGLE_DRIVE_RECORDINGS_FOLDER_ID?.trim() || null,
  classTitle,
  classDateIso,
  meetingUrl,
  cohortName,
  teacherName,
}: {
  roomEmail: string;
  adminEmail?: string;
  targetRootFolderId?: string | null;
  classTitle: string;
  classDateIso: string;
  meetingUrl?: string | null;
  cohortName?: string | null;
  teacherName?: string | null;
}): Promise<
  | { found: false }
  | { found: true; fileId: string; webViewLink: string; fileName: string }
> {
  const roomToken = await getGoogleAccessToken(roomEmail, [DRIVE_SCOPE]);
  const classStart = new Date(classDateIso);
  const windowStart = new Date(classStart.getTime() - 30 * 60 * 1000);
  const windowEnd = new Date(classStart.getTime() + 48 * 60 * 60 * 1000);

  const q = [
    "mimeType contains 'video/'",
    'trashed = false',
    `createdTime >= '${windowStart.toISOString()}'`,
    `createdTime <= '${windowEnd.toISOString()}'`,
  ].join(' and ');

  const searchParams = new URLSearchParams({
    q,
    orderBy: 'createdTime desc',
    pageSize: '20',
    fields: 'files(id,name,mimeType,createdTime,webViewLink)',
  });

  const listRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?${searchParams.toString()}`,
    {
      headers: { Authorization: `Bearer ${roomToken}` },
    }
  );

  if (!listRes.ok) {
    const errText = await listRes.text();
    throw new Error(
      `Error buscando grabaciones en Drive de ${roomEmail} (${listRes.status}): ${errText}`
    );
  }

  const listData = (await listRes.json()) as { files?: DriveFileItem[] };
  const files = listData.files ?? [];
  if (files.length === 0) {
    return { found: false };
  }

  const meetCode = extractMeetCode(meetingUrl);
  const normalizedTitle = classTitle.toLowerCase();

  const matchedFile =
    (meetCode
      ? files.find((f) => f.name.toLowerCase().includes(meetCode))
      : undefined) ||
    files.find((f) => f.name.toLowerCase().includes(normalizedTitle)) ||
    files[0];

  // If roomEmail is already the adminEmail, share directly without copying
  if (roomEmail.toLowerCase() === adminEmail.toLowerCase()) {
    await fetch(
      `https://www.googleapis.com/drive/v3/files/${matchedFile.id}/permissions`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${roomToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ role: 'reader', type: 'anyone' }),
      }
    );

    return {
      found: true,
      fileId: matchedFile.id,
      webViewLink:
        matchedFile.webViewLink ||
        `https://drive.google.com/file/d/${matchedFile.id}/view`,
      fileName: matchedFile.name,
    };
  }

  // 1. Grant adminEmail read access to the room's recording so Admin can copy it
  const shareRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${matchedFile.id}/permissions`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${roomToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        role: 'reader',
        type: 'user',
        emailAddress: adminEmail,
      }),
    }
  );

  if (!shareRes.ok) {
    const errText = await shareRes.text();
    throw new Error(
      `Error compartiendo grabación hacia ${adminEmail} (${shareRes.status}): ${errText}`
    );
  }

  // 2. Copy the recording into Admin's Drive (so Admin owns it even if the room is cleaned up)
  const adminToken = await getGoogleAccessToken(adminEmail, [DRIVE_SCOPE]);
  const cleanNameParts = [cohortName, teacherName, classTitle].filter(Boolean);
  const archivedName = `${cleanNameParts.join(' - ')}.mp4`;

  const copyRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${matchedFile.id}/copy?fields=id,name,webViewLink`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: archivedName,
        ...(targetRootFolderId ? { parents: [targetRootFolderId] } : {}),
      }),
    }
  );

  if (!copyRes.ok) {
    const errText = await copyRes.text();
    throw new Error(
      `Error copiando grabación al Drive del administrador (${copyRes.status}): ${errText}`
    );
  }

  const copied = (await copyRes.json()) as DriveFileItem;

  // 3. Make the archived copy readable by anyone with the link
  await fetch(
    `https://www.googleapis.com/drive/v3/files/${copied.id}/permissions`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ role: 'reader', type: 'anyone' }),
    }
  );

  return {
    found: true,
    fileId: copied.id,
    webViewLink:
      copied.webViewLink || `https://drive.google.com/file/d/${copied.id}/view`,
    fileName: copied.name || archivedName,
  };
}

function encodeMimeHeader(value: string): string {
  return `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;
}

export interface EmailAttachment {
  filename: string;
  mimeType: string;
  contentBase64: string;
}

export async function sendWorkspaceEmail({
  fromEmail = getGoogleAdminEmail(),
  fromName = 'Coordinación SIGECU',
  toEmail,
  subject,
  textBody,
  htmlBody,
  attachments = [],
}: {
  fromEmail?: string;
  fromName?: string;
  toEmail: string;
  subject: string;
  textBody: string;
  htmlBody: string;
  attachments?: EmailAttachment[];
}): Promise<{ messageId: string }> {
  const token = await getGoogleAccessToken(fromEmail, [GMAIL_SEND_SCOPE]);
  const altBoundary = `sigecu_alt_${crypto.randomBytes(10).toString('hex')}`;
  const mixedBoundary = `sigecu_mix_${crypto.randomBytes(10).toString('hex')}`;

  const altPart = [
    `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
    '',
    `--${altBoundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(textBody, 'utf8').toString('base64'),
    '',
    `--${altBoundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(htmlBody, 'utf8').toString('base64'),
    '',
    `--${altBoundary}--`,
  ];

  const mimeLines =
    attachments.length === 0
      ? [
          `From: ${encodeMimeHeader(fromName)} <${fromEmail}>`,
          `To: ${toEmail}`,
          `Reply-To: ${fromEmail}`,
          `Subject: ${encodeMimeHeader(subject)}`,
          'MIME-Version: 1.0',
          ...altPart,
        ]
      : [
          `From: ${encodeMimeHeader(fromName)} <${fromEmail}>`,
          `To: ${toEmail}`,
          `Reply-To: ${fromEmail}`,
          `Subject: ${encodeMimeHeader(subject)}`,
          'MIME-Version: 1.0',
          `Content-Type: multipart/mixed; boundary="${mixedBoundary}"`,
          '',
          `--${mixedBoundary}`,
          ...altPart,
          ...attachments.flatMap((att) => [
            '',
            `--${mixedBoundary}`,
            `Content-Type: ${att.mimeType}; name="${encodeMimeHeader(att.filename)}"`,
            'Content-Transfer-Encoding: base64',
            `Content-Disposition: attachment; filename="${encodeMimeHeader(att.filename)}"`,
            '',
            att.contentBase64.replace(/(.{76})/g, '$1\r\n'),
          ]),
          '',
          `--${mixedBoundary}--`,
        ];

  const raw = base64UrlEncode(mimeLines.join('\r\n'));

  const res = await fetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Error enviando email vía Gmail API (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as { id?: string };
  return { messageId: data.id ?? '' };
}

export async function ensureDriveFolder({
  folderName,
  fromEmail = getGoogleAdminEmail(),
}: {
  folderName: string;
  fromEmail?: string;
}): Promise<{ id: string; webViewLink?: string }> {
  const token = await getGoogleAccessToken(fromEmail, [DRIVE_SCOPE]);
  const escapedName = folderName.replace(/'/g, "\\'");
  const query = encodeURIComponent(
    `name = '${escapedName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );

  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,webViewLink)&pageSize=1`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );

  if (searchRes.ok) {
    const searchData = (await searchRes.json()) as {
      files?: Array<{ id: string; webViewLink?: string }>;
    };
    if (searchData.files?.[0]?.id) {
      return searchData.files[0];
    }
  }

  const createRes = await fetch(
    'https://www.googleapis.com/drive/v3/files?fields=id,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: folderName,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    }
  );

  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Error creando carpeta en Drive (${createRes.status}): ${errText}`);
  }

  return (await createRes.json()) as { id: string; webViewLink?: string };
}

export async function uploadPdfToDrive({
  folderId,
  fileName,
  pdfBuffer,
  fromEmail = getGoogleAdminEmail(),
}: {
  folderId: string;
  fileName: string;
  pdfBuffer: Buffer;
  fromEmail?: string;
}): Promise<{ id: string; webViewLink?: string }> {
  const token = await getGoogleAccessToken(fromEmail, [DRIVE_SCOPE]);
  const boundary = `sigecu_drive_${crypto.randomBytes(10).toString('hex')}`;

  const metadataPart = JSON.stringify({
    name: fileName,
    parents: [folderId],
    mimeType: 'application/pdf',
  });

  const pre = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadataPart}\r\n--${boundary}\r\nContent-Type: application/pdf\r\n\r\n`,
    'utf8'
  );
  const post = Buffer.from(`\r\n--${boundary}--`, 'utf8');
  const multipartBody = Buffer.concat([pre, pdfBuffer, post]);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Error subiendo PDF a Drive (${res.status}): ${errText}`);
  }

  return (await res.json()) as { id: string; webViewLink?: string };
}
