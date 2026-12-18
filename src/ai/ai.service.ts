import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Priority } from '@prisma/client';

export interface ParsedTaskDraft {
  title: string;
  description: string | null;
  dueDate: string | null;
  priority: Priority;
}

@Injectable()
export class AiService {
  constructor(private readonly config: ConfigService) {}

  async parseTask(text: string): Promise<ParsedTaskDraft> {
    const apiKey = this.config.get<string>('GROQ_API_KEY');
    const model =
      this.config.get<string>('GROQ_MODEL') ?? 'openai/gpt-oss-120b';

    if (!apiKey) {
      throw new ServiceUnavailableException(
        'GROQ_API_KEY belum dikonfigurasi pada server',
      );
    }

    const today = new Date().toISOString().slice(0, 10);
    const systemPrompt = [
      `Hari ini adalah ${today}.`,
      'Ubah teks tugas pengguna menjadi JSON valid dengan key:',
      '{"title": string, "description": string | null, "dueDate": "YYYY-MM-DD" | null, "priority": "low" | "medium" | "high"}.',
      'Jangan tambahkan penjelasan di luar JSON.',
    ].join(' ');

    const response = await fetch(
      'https://api.groq.com/openai/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: text.trim() },
          ],
        }),
      },
    );

    if (!response.ok) {
      throw new ServiceUnavailableException(
        `Gagal menghubungi layanan AI (HTTP ${response.status})`,
      );
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = data.choices?.[0]?.message?.content ?? '{}';

    return this.normalize(rawContent, text);
  }

  private normalize(rawContent: string, fallbackText: string): ParsedTaskDraft {
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(rawContent) as Record<string, unknown>;
    } catch {
      parsed = {};
    }

    const title =
      typeof parsed.title === 'string' && parsed.title.trim().length > 0
        ? parsed.title.trim()
        : fallbackText.trim().slice(0, 120);

    const description =
      typeof parsed.description === 'string' &&
      parsed.description.trim().length > 0
        ? parsed.description.trim()
        : null;

    let dueDate: string | null = null;
    if (typeof parsed.dueDate === 'string' && parsed.dueDate.trim()) {
      const candidate = parsed.dueDate.trim().slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(candidate)) {
        const dt = new Date(`${candidate}T00:00:00.000Z`);
        if (!Number.isNaN(dt.getTime())) {
          dueDate = candidate;
        }
      }
    }

    const allowedPriorities: Priority[] = ['low', 'medium', 'high'];
    const rawPriority =
      typeof parsed.priority === 'string'
        ? (parsed.priority.toLowerCase().trim() as Priority)
        : 'medium';
    const priority = allowedPriorities.includes(rawPriority)
      ? rawPriority
      : 'medium';

    return { title, description, dueDate, priority };
  }
}
