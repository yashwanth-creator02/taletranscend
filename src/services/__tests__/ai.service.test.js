import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import {
  suggestTitle,
  refineMythicText,
  generateTaleContinuation,
  suggestPenName,
  cleanUserText,
} from '../ai.service.js';

const GEMINI_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent';

const server = setupServer(
  http.post(GEMINI_ENDPOINT, async ({ request }) => {
    const apiKey = request.headers.get('x-goog-api-key');

    if (!apiKey) {
      return new HttpResponse(null, { status: 400 });
    }

    const body = await request.clone().json();
    const prompt = body.contents[0].parts[0].text;

    if (prompt.includes('Suggest ONE epic, mythic, or fantasy title')) {
      return HttpResponse.json({
        candidates: [{ content: { parts: [{ text: 'The Eternal Myth' }] } }],
      });
    }

    if (prompt.includes('Rewrite the following paragraph')) {
      return HttpResponse.json({
        candidates: [
          {
            content: {
              parts: [{ text: 'In the age of legends, the sun rose over the silver peaks.' }],
            },
          },
        ],
      });
    }

    if (prompt.includes('You are a master chronicler')) {
      return HttpResponse.json({
        candidates: [
          {
            content: {
              parts: [{ text: 'The saga unfolds beyond the veil of ancient stars.' }],
            },
          },
        ],
      });
    }

    return HttpResponse.json({
      candidates: [{ content: { parts: [{ text: 'Default Response' }] } }],
    });
  })
);

beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('ai.service', () => {
  const apiKey = 'test-api-key';

  describe('suggestTitle', () => {
    it('returns null if prompt is too short', async () => {
      expect(await suggestTitle('short', apiKey)).toBeNull();
    });

    it('returns suggested title from Gemini', async () => {
      const result = await suggestTitle(
        'This is a long synopsis about a hero in a fantasy world.',
        apiKey
      );
      expect(result).toBe('The Eternal Myth');
    });

    it('sanitizes input before sending to Gemini', async () => {
      let capturedPrompt = '';
      server.use(
        http.post(GEMINI_ENDPOINT, async ({ request }) => {
          const body = await request.clone().json();
          capturedPrompt = body.contents[0].parts[0].text;
          return HttpResponse.json({
            candidates: [{ content: { parts: [{ text: 'Clean Title' }] } }],
          });
        })
      );

      const dirtyPrompt = 'Long synopsis with control characters \x00\x1F and more text...'.padEnd(
        2100,
        '.'
      );
      await suggestTitle(dirtyPrompt, apiKey);

      expect(capturedPrompt).not.toContain('\x00');
      expect(capturedPrompt).not.toContain('\x1F');
      // Only the user's text is capped (2000 chars); the instruction wrapper is not counted.
      const userPart = capturedPrompt.split('synopsis: "')[1].split('". Return ONLY')[0];
      expect(userPart.length).toBe(2000);
      expect(capturedPrompt).toContain('Long synopsis with control characters');
    });

    it('sends the key in a header, never in the URL', async () => {
      let seenUrl = '';
      let seenHeader = null;
      server.use(
        http.post(GEMINI_ENDPOINT, async ({ request }) => {
          seenUrl = request.url;
          seenHeader = request.headers.get('x-goog-api-key');
          return HttpResponse.json({ candidates: [{ content: { parts: [{ text: 'T' }] } }] });
        })
      );
      await suggestTitle('A synopsis that is long enough to be sent.', apiKey);
      expect(seenHeader).toBe(apiKey);
      expect(seenUrl).not.toContain('key=');
      expect(seenUrl).not.toContain(apiKey);
    });

    it('keeps paragraph breaks in what it sends', async () => {
      let captured = '';
      server.use(
        http.post(GEMINI_ENDPOINT, async ({ request }) => {
          captured = (await request.clone().json()).contents[0].parts[0].text;
          return HttpResponse.json({ candidates: [{ content: { parts: [{ text: 'T' }] } }] });
        })
      );
      await refineMythicText(
        'First paragraph of the tale.\n\nSecond paragraph of the tale.',
        apiKey
      );
      expect(captured).toContain('First paragraph of the tale.\n\nSecond paragraph of the tale.');
    });

    it('returns null if Gemini fails', async () => {
      server.use(
        http.post(GEMINI_ENDPOINT, () => {
          return new HttpResponse(null, { status: 500 });
        })
      );
      const result = await suggestTitle(
        'This is a long synopsis about a hero in a fantasy world.',
        apiKey,
        { maxRetries: 0 }
      );
      expect(result).toBeNull();
    });
  });

  describe('refineMythicText', () => {
    it('returns null if text is too short', async () => {
      expect(await refineMythicText('too short', apiKey)).toBeNull();
    });

    it('returns refined text from Gemini', async () => {
      const result = await refineMythicText(
        'The sun rose over the mountains. It was very beautiful and everyone was happy.',
        apiKey
      );
      expect(result).toBe('In the age of legends, the sun rose over the silver peaks.');
    });

    it('returns null if Gemini response is empty', async () => {
      server.use(
        http.post(GEMINI_ENDPOINT, () => {
          return HttpResponse.json({ candidates: [] });
        })
      );
      const result = await refineMythicText(
        'The sun rose over the mountains. It was very beautiful and everyone was happy.',
        apiKey
      );
      expect(result).toBeNull();
    });
  });

  describe('generateTaleContinuation', () => {
    it('returns null if text is too short', async () => {
      expect(await generateTaleContinuation('too short', apiKey)).toBeNull();
    });

    it('returns continuation text from Gemini', async () => {
      const result = await generateTaleContinuation(
        'The lone chronicler walked through the forgotten gate into the valley of winds.',
        apiKey
      );
      expect(result).toBe('The saga unfolds beyond the veil of ancient stars.');
    });

    it('returns null if Gemini response is empty', async () => {
      server.use(
        http.post(GEMINI_ENDPOINT, () => {
          return HttpResponse.json({ candidates: [] });
        })
      );
      const result = await generateTaleContinuation(
        'The lone chronicler walked through the forgotten gate into the valley of winds.',
        apiKey
      );
      expect(result).toBeNull();
    });
  });

  describe('continuation keeps the END of a long draft', () => {
    it('sends the final paragraph, which is what the model must continue from', async () => {
      let captured = '';
      server.use(
        http.post(GEMINI_ENDPOINT, async ({ request }) => {
          captured = (await request.clone().json()).contents[0].parts[0].text;
          return HttpResponse.json({ candidates: [{ content: { parts: [{ text: 'More.' }] } }] });
        })
      );
      const body = Array.from(
        { length: 300 },
        (_, i) => `Paragraph ${i + 1} of the chapter, in prose.`
      ).join('\n\n');
      await generateTaleContinuation(`${body}\n\nTHE-FINAL-PARAGRAPH.`, apiKey);
      expect(captured).toContain('THE-FINAL-PARAGRAPH.');
      expect(captured).not.toContain('Paragraph 1 of the chapter');
    });
  });

  describe('suggestPenName', () => {
    it('returns null without a bio or a key', async () => {
      expect(await suggestPenName('', apiKey)).toBeNull();
      expect(await suggestPenName('A bio about a wanderer.', '')).toBeNull();
    });
  });

  describe('cleanUserText', () => {
    it('strips control characters but keeps newlines and tabs', () => {
      expect(cleanUserText('a\x00b\n\tc\x1F')).toBe('ab\n\tc');
    });
    it('normalises CRLF and collapses runs of blank lines', () => {
      expect(cleanUserText('a\r\n\r\n\r\n\r\nb')).toBe('a\n\nb');
    });
    it('can keep the end instead of the start', () => {
      expect(cleanUserText('abcdef', { max: 3, keep: 'end' })).toBe('def');
      expect(cleanUserText('abcdef', { max: 3 })).toBe('abc');
    });
  });
});
