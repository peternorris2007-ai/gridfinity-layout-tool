/**
 * Reads what is in a drawer from its photo, with Claude. Every reading costs
 * the owner of the key money, so it only runs behind the site password and
 * only when someone presses the button.
 */
import Anthropic, { APIConnectionError, APIError } from '@anthropic-ai/sdk';

export const PHOTO_READING_PATH = '/api/photo-contents';

/** Long edge 1500 px at good quality stays far below this. */
const MAX_BODY_CHARS = 2_000_000;
/** Room for its thinking as well as the list. */
const MAX_TOKENS = 8000;

interface DrawerPhoto {
  /** JPEG, base64. */
  readonly jpeg: string;
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  /** The sizes were measured by hand, not estimated from the photo. */
  readonly measured: boolean;
}

const POINT = { type: 'array', items: { type: 'number' } } as const;
const ANSWER = {
  type: 'object',
  additionalProperties: false,
  required: ['items', 'corners'],
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['label', 'length_mm', 'width_mm'],
        properties: {
          label: { type: 'string' },
          length_mm: { type: 'number' },
          width_mm: { type: 'number' },
        },
      },
    },
    corners: { anyOf: [{ type: 'array', items: POINT }, { type: 'null' }] },
  },
} as const;

const promptFor = ({ width, depth, height, measured }: DrawerPhoto): string =>
  `This photo shows an open drawer and what it holds. The drawer is ${width} mm wide, ${depth} mm deep (front to back) and ${height} mm high inside. ${measured ? 'These sizes were measured by hand' : 'These sizes are estimates'}: use them as the scale to judge how big the things in it are.

Find:
1. "items": the storage bins that would hold everything you can see in the drawer. Each item is one bin: "label" is a short name of at most 24 characters, "length_mm" the inside length the bin needs for its longest item, "width_mm" the inside width needed to hold that many side by side or stacked sensibly. Group identical things in one bin and order the bins by how often they are used. Judge lengths against the drawer itself, not only from typical sizes. Typical sizes: a dinner fork is about 200 mm, a table knife 235, a teaspoon 140, and a row of 6 to 8 nested forks needs about 75 mm of width. Name things as the person would, and leave out the tape measure and any existing tray. Use an empty list if the drawer is empty. All bins together must fit the drawer floor.
2. "corners": the four inside corners of the drawer at the top edge of its walls, as [x, y] in thousandths of the image width and height from the top left, in the order front-left, front-right, back-right, back-left. The front is the side with the drawer's front panel and handle. It is often nearest the bottom of the photo, but at the left, right or top when the photo was taken from another side: check it against the width and depth. Use null if the drawer's corners cannot be made out.`;

const isSize = (v: unknown): v is number => typeof v === 'number' && v > 0 && v < 5000;

function readRequest(text: string): DrawerPhoto | null {
  let body: Partial<Record<keyof DrawerPhoto, unknown>> | null;
  try {
    body = JSON.parse(text) as typeof body;
  } catch {
    return null;
  }
  const { jpeg, width, depth, height, measured } = body ?? {};
  // A JPEG in base64 always starts like this.
  if (typeof jpeg !== 'string' || !jpeg.startsWith('/9j/')) return null;
  if (!isSize(width) || !isSize(depth) || !isSize(height)) return null;
  return { jpeg, width, depth, height, measured: measured === true };
}

const json = (body: unknown, status = 200): Response =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

/** What the planner tells the person: `key`, `credit`, `busy` or `failed`. */
function reasonOf(error: unknown): string {
  if (error instanceof APIConnectionError || !(error instanceof APIError)) return 'failed';
  if (error.status === 401 || error.status === 403) return 'key';
  if (error.status === 402 || /credit balance/i.test(error.message)) return 'credit';
  return error.status === 429 || error.status === 529 ? 'busy' : 'failed';
}

async function read(client: Anthropic, photo: DrawerPhoto): Promise<Response> {
  const message = await client.beta.messages.create({
    model: 'claude-opus-5-6',
    max_tokens: MAX_TOKENS,
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: ANSWER } },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'image',
            source: { type: 'base64', media_type: 'image/jpeg', data: photo.jpeg },
          },
          { type: 'text', text: promptFor(photo) },
        ],
      },
    ],
  });
  if (message.stop_reason !== 'end_turn') return json({ error: 'failed' }, 502);
  const text = message.content.map((block) => (block.type === 'text' ? block.text : '')).join('');
  return json(JSON.parse(text));
}

/** GET tells whether a key is set. POST reads one photo. */
export async function handlePhotoReading(
  request: Request,
  apiKey: string | undefined,
  fetchImpl?: typeof fetch
): Promise<Response> {
  if (request.method === 'GET') return json({ ready: Boolean(apiKey) });
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  if (!apiKey) return json({ error: 'key' }, 503);
  const text = await request.text();
  if (text.length > MAX_BODY_CHARS) return json({ error: 'size' }, 413);
  const photo = readRequest(text);
  if (!photo) return json({ error: 'request' }, 400);
  try {
    const client = new Anthropic({ apiKey, maxRetries: 1, ...(fetchImpl && { fetch: fetchImpl }) });
    return await read(client, photo);
  } catch (error) {
    return json({ error: reasonOf(error) }, 502);
  }
}
