import { describe, expect, it } from 'vitest';
import { requestZhipuQuickEntry } from './zhipuProvider';

describe('zhipu provider', () => {
  it('sends a structured quick-entry request and returns message content', async () => {
    let requestInit: RequestInit | undefined;
    const content = await requestZhipuQuickEntry(
      {
        rawText: '昨天打车 50 元',
        currentDate: '2026-05-31T10:00:00',
        timezone: 'Asia/Shanghai',
        model: 'glm-4-flash',
        apiKey: 'test-key',
      },
      async (_url, init) => {
        requestInit = init;
        return new Response(JSON.stringify({ choices: [{ message: { content: '{"type":"taxi"}' } }] }), { status: 200 });
      },
    );

    const body = JSON.parse(String(requestInit?.body));
    expect(content).toBe('{"type":"taxi"}');
    expect(requestInit?.method).toBe('POST');
    expect((requestInit?.headers as Record<string, string>).Authorization).toBe('Bearer test-key');
    expect(body.model).toBe('glm-4-flash');
    expect(body.response_format).toEqual({ type: 'json_object' });
  });

  it('throws readable errors for failed responses', async () => {
    await expect(
      requestZhipuQuickEntry(
        {
          rawText: '昨天打车 50 元',
          currentDate: '2026-05-31T10:00:00',
          timezone: 'Asia/Shanghai',
          model: 'glm-4-flash',
          apiKey: 'test-key',
        },
        async () => new Response(JSON.stringify({ error: { message: 'bad key' } }), { status: 401 }),
      ),
    ).rejects.toThrow('bad key');
  });
});
