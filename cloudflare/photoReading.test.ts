import { describe, expect, it, vi } from 'vitest';
import { handlePhotoReading } from './photoReading';

const URL_ = 'https://tool.test/api/photo-contents';
const photo = { jpeg: '/9j/abc', width: 520, depth: 470, height: 90, measured: true };
const post = (body: unknown) => new Request(URL_, { method: 'POST', body: JSON.stringify(body) });
const answer = { items: [{ label: 'Forks', length_mm: 210, width_mm: 80 }], corners: null };

const claude = (body: unknown, status = 200) =>
  vi.fn<typeof fetch>(() => Promise.resolve(Response.json(body, { status })));
const message = (stop_reason: string) => ({
  type: 'message',
  role: 'assistant',
  stop_reason,
  content: [{ type: 'text', text: JSON.stringify(answer) }],
});
const failure = (type: string, text: string) => ({
  type: 'error',
  error: { type, message: text },
});

describe('photo reading', () => {
  it('says whether a key is set, and never calls out without one', async () => {
    const send = claude({});
    expect(await (await handlePhotoReading(new Request(URL_), undefined)).json()).toEqual({
      ready: false,
    });
    expect(await (await handlePhotoReading(new Request(URL_), 'k')).json()).toEqual({
      ready: true,
    });
    expect((await handlePhotoReading(post(photo), undefined, send)).status).toBe(503);
    expect(send).not.toHaveBeenCalled();
  });

  it('sends the photo with its sizes and passes the list on', async () => {
    const send = claude(message('end_turn'));
    const response = await handlePhotoReading(post(photo), 'k', send);
    expect(await response.json()).toEqual(answer);
    const sent = String(send.mock.calls[0]?.[1]?.body);
    expect(sent).toContain('/9j/abc');
    expect(sent).toContain('520 mm wide, 470 mm deep');
  });

  it('refuses anything that is not a JPEG with sizes, before it costs money', async () => {
    const send = claude(message('end_turn'));
    for (const bad of [null, {}, { ...photo, jpeg: 'x' }, { ...photo, width: '520' }]) {
      expect((await handlePhotoReading(post(bad), 'k', send)).status).toBe(400);
    }
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    [401, failure('authentication_error', 'invalid x-api-key'), 'key'],
    [400, failure('invalid_request_error', 'Your credit balance is too low'), 'credit'],
    [400, failure('invalid_request_error', 'other'), 'failed'],
    [200, message('max_tokens'), 'failed'],
    [200, message('refusal'), 'failed'],
  ])('explains a %i answer', async (status, body, reason) => {
    const response = await handlePhotoReading(post(photo), 'k', claude(body, status));
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: reason });
  });
});
