import { Injectable, Logger } from '@nestjs/common';
import { Database } from './database.js';
import { embed } from './embeddings.js';

export interface Passage {
  content: string;
  url: string;
  title: string;
  organism: string;
  date: string;
}

// Seuil large : il écarte le bruit ; le modèle indique ensuite les passages qu'il utilise vraiment.
const MIN_SCORE = 0.6;

@Injectable()
export class RagService {
  private readonly logger = new Logger(RagService.name);

  constructor(private readonly db: Database) {}

  // Sans base ou en cas d'erreur, le chat continue sans source (et le dit).
  async search(query: string, topic?: string, limit = 6): Promise<Passage[]> {
    if (!process.env.DATABASE_URL) return [];
    try {
      // Une panne passagère suffirait à répondre sans source : on essaie deux fois.
      return await this.find(query, topic, limit).catch(async (error: Error) => {
        this.logger.warn(`Recherche à refaire : ${error.message}`);
        await new Promise((resolve) => setTimeout(resolve, 300));
        return this.find(query, topic, limit);
      });
    } catch (error) {
      this.logger.warn(`Recherche indisponible : ${(error as Error).message}`);
      return [];
    }
  }

  private async find(query: string, topic: string | undefined, limit: number): Promise<Passage[]> {
    const [vector] = await embed([query], 'RETRIEVAL_QUERY', 4_000);
    return this.db.query<Passage>(
      `SELECT c.content, d.url, d.title, d.organism, to_char(d.collected_at, 'YYYY-MM-DD') AS date
         FROM chunks c JOIN documents d ON d.id = c.document_id
        WHERE 1 - (c.embedding <=> $1) >= $2 AND ($3::text IS NULL OR d.topic = $3)
        ORDER BY c.embedding <=> $1
        LIMIT $4`,
      [JSON.stringify(vector), MIN_SCORE, topic ?? null, limit],
    );
  }
}
